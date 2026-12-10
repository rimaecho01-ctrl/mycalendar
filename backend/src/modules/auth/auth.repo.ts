import type { Queryable } from '../../db.ts';
import type { ClientType } from './tokens.ts';

export type UserSummary = { id: number; email: string; displayName: string };
export type UserAuth = UserSummary & { passwordHash: string; loginLockedUntil: Date | null };
export type RefreshTokenRecord = {
  id: number;
  userId: number;
  familyId: string;
  clientType: ClientType;
  expiresAt: Date;
  revokedAt: Date | null;
  user: UserSummary;
};

export async function insertUser(
  db: Queryable,
  u: { email: string; passwordHash: string; displayName: string; lastLoginAt: Date },
): Promise<UserSummary> {
  const { rows } = await db.query<{ id: number; email: string; display_name: string }>(
    `INSERT INTO users (email, password_hash, display_name, last_login_at)
     VALUES ($1, $2, $3, $4) RETURNING id, email, display_name`,
    [u.email, u.passwordHash, u.displayName, u.lastLoginAt],
  );
  const r = rows[0]!;
  return { id: r.id, email: r.email, displayName: r.display_name };
}

export async function insertDefaultCategory(db: Queryable, ownerId: number): Promise<void> {
  await db.query(`INSERT INTO categories (owner_id, name, is_default) VALUES ($1, '기본', true)`, [
    ownerId,
  ]);
}

export async function findUserByEmail(db: Queryable, email: string): Promise<UserAuth | null> {
  const { rows } = await db.query<{
    id: number;
    email: string;
    display_name: string;
    password_hash: string;
    login_locked_until: Date | null;
  }>(
    `SELECT id, email, display_name, password_hash, login_locked_until FROM users WHERE email = $1`,
    [email],
  );
  const r = rows[0];
  if (!r) return null;
  return {
    id: r.id,
    email: r.email,
    displayName: r.display_name,
    passwordHash: r.password_hash,
    loginLockedUntil: r.login_locked_until,
  };
}

// 원자적 1문장: 5번째 실패에서 차단 설정과 카운트 초기화를 함께 한다(A-05).
export async function recordLoginFailure(
  db: Queryable,
  userId: number,
  now: Date,
): Promise<{ failedLoginCount: number; loginLockedUntil: Date | null }> {
  const { rows } = await db.query<{ failed_login_count: number; login_locked_until: Date | null }>(
    `UPDATE users SET
       login_locked_until = CASE WHEN failed_login_count + 1 >= 5
         THEN $2::timestamptz + interval '5 minutes' ELSE login_locked_until END,
       failed_login_count = CASE WHEN failed_login_count + 1 >= 5 THEN 0 ELSE failed_login_count + 1 END
     WHERE id = $1
     RETURNING failed_login_count, login_locked_until`,
    [userId, now],
  );
  const r = rows[0]!;
  return { failedLoginCount: r.failed_login_count, loginLockedUntil: r.login_locked_until };
}

export async function recordLoginSuccess(db: Queryable, userId: number, now: Date): Promise<void> {
  await db.query(
    `UPDATE users SET failed_login_count = 0, login_locked_until = NULL, last_login_at = $2
     WHERE id = $1`,
    [userId, now],
  );
}

export async function insertRefreshToken(
  db: Queryable,
  t: {
    userId: number;
    familyId: string;
    tokenHash: string;
    clientType: ClientType;
    expiresAt: Date;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO refresh_tokens (user_id, family_id, token_hash, client_type, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [t.userId, t.familyId, t.tokenHash, t.clientType, t.expiresAt],
  );
}

export async function findRefreshTokenByHash(
  db: Queryable,
  tokenHash: string,
): Promise<RefreshTokenRecord | null> {
  const { rows } = await db.query<{
    id: number;
    user_id: number;
    family_id: string;
    client_type: ClientType;
    expires_at: Date;
    revoked_at: Date | null;
    email: string;
    display_name: string;
  }>(
    `SELECT r.id, r.user_id, r.family_id, r.client_type, r.expires_at, r.revoked_at,
            u.email, u.display_name
       FROM refresh_tokens r JOIN users u ON u.id = r.user_id
      WHERE r.token_hash = $1`,
    [tokenHash],
  );
  const r = rows[0];
  if (!r) return null;
  return {
    id: r.id,
    userId: r.user_id,
    familyId: r.family_id,
    clientType: r.client_type,
    expiresAt: r.expires_at,
    revokedAt: r.revoked_at,
    user: { id: r.user_id, email: r.email, displayName: r.display_name },
  };
}

export async function revokeRefreshToken(db: Queryable, id: number, now: Date): Promise<boolean> {
  const res = await db.query(
    `UPDATE refresh_tokens SET revoked_at = $2 WHERE id = $1 AND revoked_at IS NULL`,
    [id, now],
  );
  return res.rowCount === 1;
}

export async function revokeFamily(db: Queryable, familyId: string, now: Date): Promise<number> {
  const res = await db.query(
    `UPDATE refresh_tokens SET revoked_at = $2 WHERE family_id = $1 AND revoked_at IS NULL`,
    [familyId, now],
  );
  return res.rowCount ?? 0;
}

export async function revokeRefreshTokenByHash(
  db: Queryable,
  tokenHash: string,
  now: Date,
): Promise<boolean> {
  const res = await db.query(
    `UPDATE refresh_tokens SET revoked_at = $2 WHERE token_hash = $1 AND revoked_at IS NULL`,
    [tokenHash, now],
  );
  return res.rowCount === 1;
}
