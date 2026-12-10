import { createHash, randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { config } from '../../config.ts';

export type ClientType = 'WEB' | 'MOBILE';
export const ACCESS_TOKEN_TTL_SECONDS = config.accessTokenTtlSeconds;
export const REFRESH_TOKEN_TTL_MS: Record<ClientType, number> = {
  WEB: config.refreshTokenTtlWebDays * 86_400_000,
  MOBILE: config.refreshTokenTtlMobileDays * 86_400_000,
};
// 문서 결정(AQ-01 10초)이라 환경 변수로 열지 않는다
export const REUSE_GRACE_MS = 10_000;

const key = new TextEncoder().encode(config.jwtSecret);

export function issueAccessToken(userId: number, now: Date = new Date()): Promise<string> {
  const iat = Math.floor(now.getTime() / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(userId))
    .setIssuedAt(iat)
    .setExpirationTime(iat + ACCESS_TOKEN_TTL_SECONDS)
    .sign(key);
}

export async function verifyAccessToken(
  token: string,
  now: Date = new Date(),
): Promise<number | null> {
  try {
    // 비정규 base64url(버려지는 패딩 비트만 다른 서명)은 같은 토큰으로 통과하므로 거부한다.
    const sig = token.split('.')[2] ?? '';
    if (Buffer.from(sig, 'base64url').toString('base64url') !== sig) return null;
    const { payload } = await jwtVerify(token, key, {
      algorithms: ['HS256'],
      requiredClaims: ['sub', 'iat', 'exp'],
      currentDate: now,
    });
    const sub = payload.sub;
    if (typeof sub !== 'string' || !/^[1-9]\d*$/.test(sub)) return null;
    const id = Number(sub);
    return Number.isSafeInteger(id) ? id : null;
  } catch {
    return null;
  }
}

export function generateRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function refreshExpiresAt(clientType: ClientType, now: Date): Date {
  return new Date(now.getTime() + REFRESH_TOKEN_TTL_MS[clientType]);
}

export function isWithinReuseGrace(revokedAt: Date, now: Date): boolean {
  return now.getTime() - revokedAt.getTime() <= REUSE_GRACE_MS;
}
