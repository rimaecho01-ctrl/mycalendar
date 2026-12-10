import { randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import { withTransaction, pool, type Queryable } from '../../db.ts';
import { AppError } from '../../lib/errors.ts';
import { logger } from '../../lib/logger.ts';
import { toKstIso } from '../../lib/time.ts';
import type { LogInInput, SignUpInput } from './auth.schema.ts';
import * as repo from './auth.repo.ts';
import type { UserSummary } from './auth.repo.ts';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  generateRefreshToken,
  hashRefreshToken,
  isWithinReuseGrace,
  issueAccessToken,
  refreshExpiresAt,
  type ClientType,
} from './tokens.ts';

export type AuthSession = {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  clientType: ClientType;
  user: UserSummary;
};
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_LOCK_MS = 5 * 60_000;

let dummyHash: Promise<string> | undefined;
// 없는 이메일도 같은 시간이 걸리도록 더미 검증을 한다(A-15).
const getDummyHash = () => (dummyHash ??= argon2.hash('dummy-password'));

async function startFamilyToken(
  db: Queryable,
  userId: number,
  familyId: string,
  clientType: ClientType,
  now: Date,
): Promise<string> {
  const refreshToken = generateRefreshToken();
  await repo.insertRefreshToken(db, {
    userId,
    familyId,
    tokenHash: hashRefreshToken(refreshToken),
    clientType,
    expiresAt: refreshExpiresAt(clientType, now),
  });
  return refreshToken;
}

async function session(
  user: UserSummary,
  refreshToken: string,
  clientType: ClientType,
  now: Date,
): Promise<AuthSession> {
  return {
    accessToken: await issueAccessToken(user.id, now),
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    refreshToken,
    clientType,
    user,
  };
}

export async function signUp(
  input: SignUpInput,
  now: Date = new Date(),
): Promise<{ user: UserSummary; accessToken: string }> {
  const passwordHash = await argon2.hash(input.password);
  try {
    const user = await withTransaction(async (client) => {
      const user = await repo.insertUser(client, {
        email: input.email,
        passwordHash,
        displayName: input.displayName,
        lastLoginAt: now,
      });
      await repo.insertDefaultCategory(client, user.id);
      return user;
    });
    logger.info({ userId: user.id }, 'signup');
    return { user, accessToken: await issueAccessToken(user.id, now) };
  } catch (err) {
    const e = err as { code?: string; constraint?: string };
    if (e.code === '23505' && e.constraint === 'users_email_uk') {
      throw new AppError('EMAIL_ALREADY_EXISTS');
    }
    throw err;
  }
}

// 로그인과 같은 리프레시 세션 발급(F-05: 가입 직후 자동 로그인).
export async function startSession(
  user: UserSummary,
  clientType: ClientType,
  now: Date = new Date(),
  db: Queryable = pool,
): Promise<AuthSession> {
  const refreshToken = await startFamilyToken(db, user.id, randomUUID(), clientType, now);
  return session(user, refreshToken, clientType, now);
}

export async function logIn(input: LogInInput, now: Date = new Date()): Promise<AuthSession> {
  const user = await repo.findUserByEmail(pool, input.email);
  if (!user) {
    await argon2.verify(await getDummyHash(), input.password);
    logger.warn({ reason: 'UNKNOWN_EMAIL' }, 'login failed');
    throw new AppError('INVALID_CREDENTIALS');
  }
  if (user.loginLockedUntil && user.loginLockedUntil > now) {
    const lockedUntil = toKstIso(user.loginLockedUntil);
    logger.warn({ userId: user.id, lockedUntil }, 'login blocked');
    throw new AppError('LOGIN_LOCKED', { details: [{ reason: 'LOGIN_LOCKED', lockedUntil }] });
  }
  if (!(await argon2.verify(user.passwordHash, input.password))) {
    const r = await repo.recordLoginFailure(pool, user.id, now);
    logger.warn(
      { reason: 'WRONG_PASSWORD', userId: user.id, failedLoginCount: r.failedLoginCount },
      'login failed',
    );
    if (r.failedLoginCount === 0 && r.loginLockedUntil) {
      logger.warn({ userId: user.id, lockedUntil: toKstIso(r.loginLockedUntil) }, 'login locked');
    }
    throw new AppError('INVALID_CREDENTIALS');
  }
  const { id, email, displayName } = user;
  const result = await withTransaction(async (client) => {
    await repo.recordLoginSuccess(client, user.id, now);
    return startSession({ id, email, displayName }, input.clientType, now, client);
  });
  logger.info({ userId: user.id, clientType: input.clientType }, 'login succeeded');
  return result;
}

export async function refresh(
  token: string | undefined,
  now: Date = new Date(),
): Promise<AuthSession> {
  const reject = (reason: string, row?: { userId: number; familyId: string }): never => {
    logger.info({ reason, userId: row?.userId, familyId: row?.familyId }, 'refresh rejected');
    throw new AppError('REFRESH_TOKEN_INVALID');
  };
  if (!token) return reject('MISSING');
  const row = await repo.findRefreshTokenByHash(pool, hashRefreshToken(token));
  if (!row) return reject('NOT_FOUND');
  if (row.expiresAt <= now) return reject('EXPIRED', row);
  if (row.revokedAt) {
    if (!isWithinReuseGrace(row.revokedAt, now)) {
      const revokedCount = await repo.revokeFamily(pool, row.familyId, now);
      logger.warn(
        { userId: row.userId, familyId: row.familyId, revokedCount },
        'refresh token reuse detected',
      );
    }
    return reject('REVOKED_GRACE', row);
  }
  const next = await withTransaction(async (client) => {
    if (!(await repo.revokeRefreshToken(client, row.id, now))) return null;
    return startFamilyToken(client, row.userId, row.familyId, row.clientType, now);
  });
  if (next === null) return reject('RACE_LOST', row);
  logger.debug({ userId: row.userId, familyId: row.familyId }, 'refresh rotated');
  return session(row.user, next, row.clientType, now);
}

export async function logOut(token: string | undefined, now: Date = new Date()): Promise<void> {
  const revoked = token
    ? await repo.revokeRefreshTokenByHash(pool, hashRefreshToken(token), now)
    : false;
  logger.info({ revoked }, 'logout');
}
