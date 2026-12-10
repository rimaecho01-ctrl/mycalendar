import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { config } from '../../src/config.ts';
import { closePool, query } from '../../src/db.ts';
import { hashRefreshToken, verifyAccessToken } from '../../src/modules/auth/tokens.ts';
import { createTestApp } from '../helpers/app.ts';
import { truncateAll } from '../helpers/db.ts';
import { createUser, refreshCookieLine, refreshCookieValue, setCookies } from '../helpers/users.ts';

const app = createTestApp();

async function loginAs(clientType: 'WEB' | 'MOBILE', email?: string) {
  const u = await createUser(email ? { email } : {});
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: u.email, password: u.password, clientType });
  const refreshToken: string =
    clientType === 'WEB' ? refreshCookieValue(res)! : res.body.refreshToken;
  return { user: u, refreshToken };
}

const refreshWithCookie = (token: string) =>
  request(app)
    .post('/api/v1/auth/refresh')
    .set('Origin', config.appOrigin)
    .set('Cookie', `refresh_token=${token}`);
const refreshWithBody = (token: string) =>
  request(app).post('/api/v1/auth/refresh').send({ refreshToken: token });

async function familyOf(token: string) {
  const { rows } = await query<{ family_id: string }>(
    'SELECT family_id FROM refresh_tokens WHERE token_hash = $1',
    [hashRefreshToken(token)],
  );
  return rows[0]!.family_id;
}

async function activeCount(familyId: string) {
  const { rows } = await query<{ n: number }>(
    'SELECT count(*)::int AS n FROM refresh_tokens WHERE family_id = $1 AND revoked_at IS NULL',
    [familyId],
  );
  return rows[0]!.n;
}

function expectInvalid(res: request.Response) {
  expect(res.status).toBe(401);
  expect(res.body.error.code).toBe('REFRESH_TOKEN_INVALID');
  expect(setCookies(res)).toEqual([]);
}

describe('auth refresh', () => {
  beforeEach(truncateAll);
  afterAll(closePool);

  it('FR-02 refresh 성공 시 새 액세스 토큰과 새 쿠키, 이전 행 revoked_at이 채워진다', async () => {
    const { user, refreshToken } = await loginAs('WEB');
    const res = await refreshWithCookie(refreshToken);
    expect(res.status).toBe(200);
    expect(await verifyAccessToken(res.body.accessToken)).toBe(user.id);
    const next = refreshCookieValue(res)!;
    expect(next).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(next).not.toBe(refreshToken);
    expect(refreshCookieLine(res)).toEqual(expect.stringContaining('Max-Age=604800'));
    expect('refreshToken' in res.body).toBe(false);
    const { rows } = await query<{
      token_hash: string;
      revoked_at: Date | null;
      family_id: string;
    }>('SELECT token_hash, revoked_at, family_id FROM refresh_tokens ORDER BY id');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.revoked_at).not.toBeNull();
    expect(rows[1]!.revoked_at).toBeNull();
    expect(rows[1]!.token_hash).toBe(hashRefreshToken(next));
    expect(rows[1]!.family_id).toBe(rows[0]!.family_id);
  });

  it('AQ-01 회전된 직전 토큰을 10초 안에 다시 보내면 401이지만 새 토큰은 계속 갱신된다', async () => {
    const { refreshToken } = await loginAs('WEB');
    const first = await refreshWithCookie(refreshToken);
    const next = refreshCookieValue(first)!;
    expectInvalid(await refreshWithCookie(refreshToken));
    const again = await refreshWithCookie(next);
    expect(again.status).toBe(200);
  });

  it('PRD 5.1 DQ-09 회전된 직전 토큰을 10초 뒤 보내면 401이고 계열 전체가 폐기된다', async () => {
    const { refreshToken } = await loginAs('WEB');
    const first = await refreshWithCookie(refreshToken);
    const next = refreshCookieValue(first)!;
    const family = await familyOf(refreshToken);
    await query(
      "UPDATE refresh_tokens SET revoked_at = now() - interval '11 seconds' WHERE token_hash = $1",
      [hashRefreshToken(refreshToken)],
    );
    expectInvalid(await refreshWithCookie(refreshToken));
    expect(await activeCount(family)).toBe(0);
    expectInvalid(await refreshWithCookie(next));
  });

  it('T-06 같은 토큰 refresh 2건 동시 요청은 1건만 회전에 성공한다', async () => {
    for (let i = 0; i < 10; i++) {
      await truncateAll();
      const { refreshToken } = await loginAs('MOBILE');
      const family = await familyOf(refreshToken);
      const rs = await Promise.all([1, 2].map(() => refreshWithBody(refreshToken)));
      expect(rs.map((r) => r.status).sort()).toEqual([200, 401]);
      const total = await query<{ n: number }>(
        'SELECT count(*)::int AS n FROM refresh_tokens WHERE family_id = $1',
        [family],
      );
      expect(total.rows[0]!.n).toBe(2);
      expect(await activeCount(family)).toBe(1);
    }
  }, 60_000);

  it('S-06 Origin이 APP_ORIGIN이 아닌 refresh는 403 ORIGIN_NOT_ALLOWED', async () => {
    const { refreshToken } = await loginAs('WEB');
    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'http://evil.example')
      .set('Cookie', `refresh_token=${refreshToken}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
    const { rows } = await query('SELECT 1 FROM refresh_tokens WHERE revoked_at IS NOT NULL');
    expect(rows).toHaveLength(0);
  });

  it('NFR-10 MOBILE 본문 갱신 시 새 토큰 만료가 30일이고 Set-Cookie가 없다', async () => {
    const { refreshToken } = await loginAs('MOBILE');
    const res = await refreshWithBody(refreshToken);
    expect(res.status).toBe(200);
    expect(setCookies(res)).toEqual([]);
    expect(res.body.refreshToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(res.body.refreshToken).not.toBe(refreshToken);
    const { rows } = await query<{ secs: number; client_type: string }>(
      `SELECT extract(epoch FROM expires_at - now())::float8 AS secs, client_type
         FROM refresh_tokens WHERE token_hash = $1`,
      [hashRefreshToken(res.body.refreshToken)],
    );
    expect(rows[0]!.client_type).toBe('MOBILE');
    expect(rows[0]!.secs).toBeGreaterThan(30 * 86_400 - 60);
    expect(rows[0]!.secs).toBeLessThanOrEqual(30 * 86_400);
  });

  it('S-05 DB에는 리프레시 토큰 원문이 없고 SHA-256 hex 64자 해시만 있다', async () => {
    const { refreshToken } = await loginAs('WEB');
    const { rows } = await query<{ token_hash: string }>('SELECT token_hash FROM refresh_tokens');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]!.token_hash).toBe(hashRefreshToken(refreshToken));
    expect(rows[0]!.token_hash).not.toContain(refreshToken);
  });

  it('FR-02 토큰 없이(본문·쿠키 없음, Origin 정상) 401 REFRESH_TOKEN_INVALID', async () => {
    const res = await request(app).post('/api/v1/auth/refresh').set('Origin', config.appOrigin);
    expectInvalid(res);
  });

  it('FR-02 만료된 리프레시(expires_at 과거)는 401', async () => {
    const { refreshToken } = await loginAs('MOBILE');
    await query("UPDATE refresh_tokens SET expires_at = now() - interval '1 second'");
    expectInvalid(await refreshWithBody(refreshToken));
  });

  it('FR-02 존재하지 않는 토큰은 401', async () => {
    expectInvalid(await refreshWithBody('A'.repeat(43)));
  });

  it('FR-02 본문 refreshToken이 쿠키보다 우선한다', async () => {
    const m = await loginAs('MOBILE', 'm@example.com');
    const w = await loginAs('WEB', 'w@example.com');
    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', config.appOrigin)
      .set('Cookie', `refresh_token=${w.refreshToken}`)
      .send({ refreshToken: m.refreshToken });
    expect(res.status).toBe(200);
    expect(await verifyAccessToken(res.body.accessToken)).toBe(m.user.id);
  });

  it('APQ-08 refresh 응답에 user 포함', async () => {
    const { user, refreshToken } = await loginAs('MOBILE');
    const res = await refreshWithBody(refreshToken);
    expect(res.body).toMatchObject({ tokenType: 'Bearer', expiresIn: 900 });
    expect(res.body.user).toEqual({
      id: user.id,
      email: user.email,
      displayName: user.displayName,
    });
  });

  it('APQ-05 유예 안·밖 401 본문이 같다', async () => {
    const { refreshToken } = await loginAs('MOBILE');
    expect((await refreshWithBody(refreshToken)).status).toBe(200);
    const within = await refreshWithBody(refreshToken);
    await query(
      "UPDATE refresh_tokens SET revoked_at = now() - interval '11 seconds' WHERE token_hash = $1",
      [hashRefreshToken(refreshToken)],
    );
    const outside = await refreshWithBody(refreshToken);
    expect(within.status).toBe(401);
    expect(outside.status).toBe(401);
    expect(outside.text).toBe(within.text);
  });

  it('FR-02 refresh 401 응답에는 Set-Cookie가 없다', async () => {
    const res = await refreshWithCookie('B'.repeat(43));
    expectInvalid(res);
  });

  it('S-08 refresh 모르는 키·빈 문자열 refreshToken은 400', async () => {
    const unknown = await request(app).post('/api/v1/auth/refresh').send({ foo: 1 });
    expect(unknown.status).toBe(400);
    expect(unknown.body.error.details).toContainEqual(
      expect.objectContaining({ field: 'foo', reason: 'UNKNOWN_FIELD' }),
    );
    const empty = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: '' });
    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('VALIDATION_FAILED');
  });
});
