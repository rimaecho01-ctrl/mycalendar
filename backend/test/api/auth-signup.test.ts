import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { config } from '../../src/config.ts';
import { closePool, query } from '../../src/db.ts';
import { createTestApp } from '../helpers/app.ts';
import { truncateAll } from '../helpers/db.ts';
import { refreshCookieLine, setCookies } from '../helpers/users.ts';

const app = createTestApp();
const body = { email: 'kim@example.com', password: 'password1234', displayName: 'Kim' };

const signup = (b: object) => request(app).post('/api/v1/auth/signup').send(b);

function expectValidation(res: request.Response, field: string, reason: string) {
  expect(res.status).toBe(400);
  expect(res.body.error.code).toBe('VALIDATION_FAILED');
  expect(res.body.error.details).toContainEqual(expect.objectContaining({ field, reason }));
}

describe('auth signup', () => {
  beforeEach(truncateAll);
  afterAll(closePool);

  it("FR-01 BR-05 가입하면 '기본' 카테고리(is_default)가 정확히 1개 생긴다", async () => {
    const res = await signup(body);
    expect(res.status).toBe(201);
    const { rows } = await query('SELECT name, is_default, owner_id FROM categories');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: '기본', is_default: true, owner_id: res.body.user.id });
  });

  it("FR-01 AQ-06 ' Kim@Example.com '로 가입 뒤 'kim@example.com' 가입은 409 EMAIL_ALREADY_EXISTS", async () => {
    expect((await signup({ ...body, email: ' Kim@Example.com ' })).status).toBe(201);
    const res = await signup(body);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
    const { rows } = await query('SELECT email FROM users');
    expect(rows).toEqual([{ email: 'kim@example.com' }]);
  });

  it('FR-01 PQ-05 비밀번호 7자는 400 TOO_SHORT', async () => {
    expectValidation(await signup({ ...body, password: 'a'.repeat(7) }), 'password', 'TOO_SHORT');
  });

  it('FR-01 PQ-05 비밀번호 65자는 400 TOO_LONG', async () => {
    expectValidation(await signup({ ...body, password: 'a'.repeat(65) }), 'password', 'TOO_LONG');
  });

  it('FR-01 BR-47 표시 이름 공백만은 400 BLANK', async () => {
    expectValidation(await signup({ ...body, displayName: '   ' }), 'displayName', 'BLANK');
  });

  it('FR-01 BR-47 표시 이름 31자는 400 TOO_LONG', async () => {
    expectValidation(
      await signup({ ...body, displayName: 'a'.repeat(31) }),
      'displayName',
      'TOO_LONG',
    );
  });

  it('S-07 password_hash는 평문과 다르고 $argon2id$ 형식이다', async () => {
    await signup(body);
    const { rows } = await query<{ password_hash: string }>('SELECT password_hash FROM users');
    expect(rows[0]!.password_hash).not.toBe(body.password);
    expect(rows[0]!.password_hash).not.toContain(body.password);
    expect(rows[0]!.password_hash).toMatch(/^\$argon2id\$/);
  });

  it('APQ-07 가입 응답은 201 AuthResult(user 포함, WEB이면 본문 refreshToken 없음·쿠키 있음)', async () => {
    const res = await signup(body);
    expect(res.status).toBe(201);
    expect(res.body.tokenType).toBe('Bearer');
    expect(res.body.expiresIn).toBe(900);
    expect(typeof res.body.accessToken).toBe('string');
    expect(res.body.user).toEqual({
      id: expect.any(Number),
      email: 'kim@example.com',
      displayName: 'Kim',
    });
    expect('refreshToken' in res.body).toBe(false);
    expect(refreshCookieLine(res)).toMatch(/^refresh_token=[A-Za-z0-9_-]{43};/);
    expect(JSON.stringify(res.body)).not.toContain('password');
  });

  it('APQ-06 MOBILE 가입은 본문 refreshToken, Set-Cookie 없음', async () => {
    const res = await signup({ ...body, clientType: 'MOBILE' });
    expect(res.status).toBe(201);
    expect(res.body.refreshToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(setCookies(res)).toEqual([]);
    const { rows } = await query('SELECT client_type FROM refresh_tokens');
    expect(rows).toEqual([{ client_type: 'MOBILE' }]);
  });

  it('F-05 가입 직후 last_login_at이 기록된다', async () => {
    await signup(body);
    const { rows } = await query<{ last_login_at: Date | null }>('SELECT last_login_at FROM users');
    expect(rows[0]!.last_login_at).not.toBeNull();
  });

  it('S-08 모르는 필드는 400 UNKNOWN_FIELD', async () => {
    expectValidation(await signup({ ...body, role: 'admin' }), 'role', 'UNKNOWN_FIELD');
    const { rows } = await query('SELECT 1 FROM users');
    expect(rows).toHaveLength(0);
  });

  it('S-08 필수 필드 누락·형식 틀린 이메일은 400', async () => {
    expectValidation(
      await signup({ password: body.password, displayName: 'K' }),
      'email',
      'REQUIRED',
    );
    expectValidation(await signup({ ...body, email: 'nope' }), 'email', 'INVALID_FORMAT');
  });

  it('S-06 가입은 Origin 검사를 요구하지 않고 Origin이 있어도 통과한다', async () => {
    const res = await signup(body).set('Origin', config.appOrigin);
    expect(res.status).toBe(201);
  });
});
