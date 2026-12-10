import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { config } from '../../src/config.ts';
import { closePool, query } from '../../src/db.ts';
import { hashRefreshToken } from '../../src/modules/auth/tokens.ts';
import { createTestApp } from '../helpers/app.ts';
import { truncateAll } from '../helpers/db.ts';
import { createUser, refreshCookieLine, refreshCookieValue } from '../helpers/users.ts';

const app = createTestApp();

const login = (email: string, password: string, clientType: 'WEB' | 'MOBILE') =>
  request(app).post('/api/v1/auth/login').send({ email, password, clientType });
const logoutWithCookie = (token: string) =>
  request(app)
    .post('/api/v1/auth/logout')
    .set('Origin', config.appOrigin)
    .set('Cookie', `refresh_token=${token}`);

async function webSession() {
  const u = await createUser();
  const res = await login(u.email, u.password, 'WEB');
  return { user: u, token: refreshCookieValue(res)! };
}

function expectCookieCleared(res: request.Response) {
  const line = refreshCookieLine(res)!;
  expect(line).toMatch(/^refresh_token=;/);
  for (const attr of ['Max-Age=0', 'Path=/api/v1/auth', 'HttpOnly', 'Secure', 'SameSite=Strict']) {
    expect(line).toContain(attr);
  }
}

describe('auth logout', () => {
  beforeEach(truncateAll);
  afterAll(closePool);

  it('FR-02 로그아웃 응답은 204이고 쿠키를 지운다(Max-Age=0)', async () => {
    const { token } = await webSession();
    const res = await logoutWithCookie(token);
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expectCookieCleared(res);
    const { rows } = await query(
      'SELECT 1 FROM refresh_tokens WHERE token_hash = $1 AND revoked_at IS NOT NULL',
      [hashRefreshToken(token)],
    );
    expect(rows).toHaveLength(1);
  });

  it('FR-02 로그아웃 뒤 같은 리프레시 토큰으로 refresh는 401', async () => {
    const { token } = await webSession();
    await logoutWithCookie(token);
    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', config.appOrigin)
      .set('Cookie', `refresh_token=${token}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('REFRESH_TOKEN_INVALID');
  });

  it('S-06 Origin이 APP_ORIGIN이 아닌 logout은 403', async () => {
    const { token } = await webSession();
    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', 'http://evil.example')
      .set('Cookie', `refresh_token=${token}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
    const { rows } = await query('SELECT 1 FROM refresh_tokens WHERE revoked_at IS NOT NULL');
    expect(rows).toHaveLength(0);
  });

  it('APQ-25 토큰 없이 logout은 204', async () => {
    const res = await request(app).post('/api/v1/auth/logout').set('Origin', config.appOrigin);
    expect(res.status).toBe(204);
    expectCookieCleared(res);
  });

  it('APQ-25 이미 폐기된 토큰 logout도 204', async () => {
    const { token } = await webSession();
    expect((await logoutWithCookie(token)).status).toBe(204);
    const again = await logoutWithCookie(token);
    expect(again.status).toBe(204);
    expectCookieCleared(again);
    expect((await logoutWithCookie('Z'.repeat(43))).status).toBe(204);
  });

  it('RK-09 logout은 그 토큰 1행만 폐기하고 같은 사용자의 다른 로그인(다른 family)은 refresh된다', async () => {
    const u = await createUser();
    const t1 = refreshCookieValue(await login(u.email, u.password, 'WEB'))!;
    const t2 = (await login(u.email, u.password, 'MOBILE')).body.refreshToken as string;
    expect((await logoutWithCookie(t1)).status).toBe(204);
    const res = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: t2 });
    expect(res.status).toBe(200);
  });

  it('APQ-25 MOBILE 본문 토큰 logout(Origin 없음)은 204', async () => {
    const u = await createUser();
    const t = (await login(u.email, u.password, 'MOBILE')).body.refreshToken as string;
    const res = await request(app).post('/api/v1/auth/logout').send({ refreshToken: t });
    expect(res.status).toBe(204);
    expectCookieCleared(res);
    const refresh = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: t });
    expect(refresh.status).toBe(401);
  });

  it('S-08 logout 모르는 키는 400', async () => {
    const res = await request(app).post('/api/v1/auth/logout').send({ foo: 1 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });
});
