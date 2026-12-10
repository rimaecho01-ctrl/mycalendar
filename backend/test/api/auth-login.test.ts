import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closePool, query } from '../../src/db.ts';
import { logger } from '../../src/lib/logger.ts';
import { createTestApp } from '../helpers/app.ts';
import { truncateAll } from '../helpers/db.ts';
import { createUser, refreshCookieLine, setCookies, TEST_PASSWORD } from '../helpers/users.ts';

const app = createTestApp();
const login = (b: object) => request(app).post('/api/v1/auth/login').send(b);

describe('auth login', () => {
  beforeEach(truncateAll);
  afterEach(() => vi.restoreAllMocks());
  afterAll(closePool);

  it('FR-02 AQ-05 틀린 비밀번호와 없는 이메일의 상태·본문이 같다', async () => {
    const u = await createUser();
    const wrong = await login({ email: u.email, password: 'wrong-password' });
    const unknown = await login({ email: 'nobody@example.com', password: 'wrong-password' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(wrong.body.error.details).toEqual([]);
    expect(wrong.text).toBe(unknown.text);
  });

  it('NFR-03 (3) 5회 연속 실패 뒤 올바른 비밀번호도 429 LOGIN_LOCKED(Retry-After, lockedUntil)', async () => {
    const u = await createUser();
    for (let i = 0; i < 5; i++) {
      // 5번째 실패 응답도 401, 차단은 다음 시도부터
      expect((await login({ email: u.email, password: 'wrong-password' })).status).toBe(401);
    }
    const res = await login({ email: u.email, password: u.password });
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('LOGIN_LOCKED');
    const retryAfter = Number(res.headers['retry-after']);
    expect(Number.isInteger(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(300);
    const d = res.body.error.details[0];
    expect(d.reason).toBe('LOGIN_LOCKED');
    expect(d.lockedUntil).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/);
    expect(Date.parse(d.lockedUntil)).toBeGreaterThan(Date.now());
  });

  it('NFR-03 (3) login_locked_until을 과거로 돌리면 로그인된다', async () => {
    const u = await createUser();
    for (let i = 0; i < 5; i++) await login({ email: u.email, password: 'wrong-password' });
    expect((await login({ email: u.email, password: u.password })).status).toBe(429);
    await query(
      "UPDATE users SET login_locked_until = now() - interval '1 second' WHERE email = $1",
      [u.email],
    );
    const res = await login({ email: u.email, password: u.password });
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(u.email);
  });

  it('NFR-08 로그인 성공 시 failed_login_count=0, last_login_at이 채워진다', async () => {
    const u = await createUser();
    await login({ email: u.email, password: 'wrong-password' });
    await login({ email: u.email, password: 'wrong-password' });
    await query('UPDATE users SET last_login_at = NULL');
    const before = await query<{ failed_login_count: number }>(
      'SELECT failed_login_count FROM users',
    );
    expect(before.rows[0]!.failed_login_count).toBe(2);
    expect((await login({ email: u.email, password: u.password })).status).toBe(200);
    const { rows } = await query<{ failed_login_count: number; last_login_at: Date | null }>(
      'SELECT failed_login_count, last_login_at FROM users',
    );
    expect(rows[0]!.failed_login_count).toBe(0);
    expect(rows[0]!.last_login_at).not.toBeNull();
  });

  it('PRD 5.1 S-05 WEB 쿠키 속성이 HttpOnly·Secure·SameSite=Strict·Path=/api/v1/auth·Max-Age=604800', async () => {
    const u = await createUser();
    const res = await login({ email: u.email, password: u.password });
    expect(res.status).toBe(200);
    const line = refreshCookieLine(res)!;
    expect(line).toMatch(/^refresh_token=[A-Za-z0-9_-]{43};/);
    for (const attr of [
      'HttpOnly',
      'Secure',
      'SameSite=Strict',
      'Path=/api/v1/auth',
      'Max-Age=604800',
    ]) {
      expect(line).toContain(attr);
    }
    expect('refreshToken' in res.body).toBe(false);
    expect(res.body).toMatchObject({ tokenType: 'Bearer', expiresIn: 900 });
  });

  it('DQ-02 없는 이메일 실패는 DB에 기록되지 않는다', async () => {
    await createUser();
    const before = await query('SELECT * FROM users');
    await login({ email: 'nobody@example.com', password: 'wrong-password' });
    const after = await query('SELECT * FROM users');
    expect(after.rows).toEqual(before.rows);
    expect(after.rows).toHaveLength(1);
  });

  it('AQ-05 차단 중 시도는 비밀번호가 틀려도 429', async () => {
    const u = await createUser();
    for (let i = 0; i < 5; i++) await login({ email: u.email, password: 'wrong-password' });
    const wrong = await login({ email: u.email, password: 'another-wrong' });
    const right = await login({ email: u.email, password: u.password });
    expect(wrong.status).toBe(429);
    expect(right.status).toBe(429);
    expect(wrong.body.error.code).toBe('LOGIN_LOCKED');
  });

  it('AQ-05 차단 해제 후 1회 실패로 즉시 재차단되지 않는다', async () => {
    const u = await createUser();
    for (let i = 0; i < 5; i++) await login({ email: u.email, password: 'wrong-password' });
    await query("UPDATE users SET login_locked_until = now() - interval '1 second'");
    expect((await login({ email: u.email, password: 'wrong-password' })).status).toBe(401);
    expect((await login({ email: u.email, password: u.password })).status).toBe(200);
  });

  it('PQ-05 65자 비밀번호 로그인은 400이 아니라 401', async () => {
    const u = await createUser();
    const res = await login({ email: u.email, password: 'a'.repeat(65) });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('S-14 로그인 실패 로그에 이메일·비밀번호가 없다', async () => {
    const u = await createUser();
    const spies = (['warn', 'info', 'error', 'debug'] as const).map((l) => vi.spyOn(logger, l));
    await login({ email: u.email, password: 'secret-wrong-pw' });
    await login({ email: 'ghost@example.com', password: 'secret-wrong-pw' });
    const logged = JSON.stringify(spies.flatMap((s) => s.mock.calls));
    expect(spies[0]!.mock.calls.length).toBeGreaterThan(0);
    for (const secret of [u.email, 'ghost@example.com', 'secret-wrong-pw', u.password]) {
      expect(logged).not.toContain(secret);
    }
  });

  it('APQ-06 MOBILE 로그인은 본문 refreshToken, Set-Cookie 없음', async () => {
    const u = await createUser();
    const res = await login({ email: u.email, password: u.password, clientType: 'MOBILE' });
    expect(res.status).toBe(200);
    expect(res.body.refreshToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(setCookies(res)).toEqual([]);
  });

  it('FR-02 로그인 이메일은 대소문자·공백을 정규화하고, 형식 오류·누락·모르는 키는 400', async () => {
    const u = await createUser({ email: 'kim@example.com' });
    expect((await login({ email: ' KIM@example.com ', password: TEST_PASSWORD })).status).toBe(200);
    for (const bad of [
      { email: 'nope', password: 'x' },
      { password: 'x' },
      { email: u.email },
      { email: u.email, password: 'x', extra: 1 },
    ]) {
      const res = await login(bad);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
  });
});
