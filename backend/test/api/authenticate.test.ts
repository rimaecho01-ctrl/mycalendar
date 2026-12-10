import express from 'express';
import { SignJWT } from 'jose';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool } from '../../src/db.ts';
import { authenticate } from '../../src/middleware/authenticate.ts';
import { errorHandler, notFoundHandler } from '../../src/middleware/error-handler.ts';
import { issueAccessToken } from '../../src/modules/auth/tokens.ts';
import { createTestApp } from '../helpers/app.ts';
import { truncateAll } from '../helpers/db.ts';
import { accessTokenFor, createUsersABC } from '../helpers/users.ts';

const mini = express();
mini.get('/x', authenticate, (req, res) => {
  res.json({ userId: req.userId });
});
mini.use(notFoundHandler);
mini.use(errorHandler);

const app = createTestApp();

function expectUnauthenticated(res: request.Response) {
  expect(res.status).toBe(401);
  expect(res.body.error.code).toBe('UNAUTHENTICATED');
  expect(res.headers['www-authenticate']).toBe('Bearer');
}

describe('authenticate', () => {
  beforeEach(truncateAll);
  afterAll(closePool);

  it('FR-03 토큰 없음은 401 UNAUTHENTICATED + WWW-Authenticate: Bearer', async () => {
    expectUnauthenticated(await request(mini).get('/x'));
  });

  it('FR-03 서명 위조 토큰은 401', async () => {
    const forged = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('1')
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(new TextEncoder().encode('wrong-secret-wrong-secret-wrong-secret!'));
    expectUnauthenticated(await request(mini).get('/x').set('Authorization', `Bearer ${forged}`));

    const valid = await issueAccessToken(1);
    const last = valid.slice(-1);
    const tampered = valid.slice(0, -1) + (last === 'A' ? 'B' : 'A');
    expectUnauthenticated(await request(mini).get('/x').set('Authorization', `Bearer ${tampered}`));
  });

  it('FR-03 만료된 액세스 토큰은 401', async () => {
    const expired = await issueAccessToken(1, new Date(Date.now() - 16 * 60_000));
    expectUnauthenticated(await request(mini).get('/x').set('Authorization', `Bearer ${expired}`));
  });

  it('S-03 유효 토큰이면 통과하고 req.userId가 채워진다', async () => {
    const token = await issueAccessToken(123);
    const res = await request(mini).get('/x').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ userId: 123 });
    const lower = await request(mini).get('/x').set('Authorization', `bearer ${token}`);
    expect(lower.status).toBe(200);
  });

  it('S-03 앱: 토큰 없는 GET /api/v1/categories는 401, 유효 토큰이면 통과(200)', async () => {
    expectUnauthenticated(await request(app).get('/api/v1/categories'));
    const token = await issueAccessToken(1);
    const res = await request(app)
      .get('/api/v1/categories')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
  });

  it('S-03 공개 경로(health·signup·login·refresh·logout)는 Bearer 없이 401 UNAUTHENTICATED가 아니다', async () => {
    const health = await request(app).get('/api/v1/health');
    expect(health.status).toBe(200);
    for (const path of ['signup', 'login', 'refresh', 'logout']) {
      const res = await request(app).post(`/api/v1/auth/${path}`).send({});
      expect(res.body?.error?.code, path).not.toBe('UNAUTHENTICATED');
      expect(res.status, path).not.toBe(404);
    }
  });

  it("S-03 Basic 스킴·'Bearer'만 있는 헤더·빈 토큰은 401", async () => {
    const token = await issueAccessToken(1);
    for (const h of [
      `Basic ${token}`,
      'Bearer',
      'Bearer ',
      `Bearer ${token} extra`,
      'Bearer garbage',
    ]) {
      expectUnauthenticated(await request(mini).get('/x').set('Authorization', h));
    }
  });

  it('T-03 createUsersABC가 서로 다른 A·B·C와 유효 토큰을 만든다', async () => {
    const { A, B, C } = await createUsersABC();
    expect(new Set([A.id, B.id, C.id]).size).toBe(3);
    expect([A.email, B.email, C.email]).toEqual([
      'a@example.com',
      'b@example.com',
      'c@example.com',
    ]);
    for (const u of [A, B, C]) {
      const res = await request(mini).get('/x').set('Authorization', `Bearer ${u.accessToken}`);
      expect(res.body.userId).toBe(u.id);
      expect(await accessTokenFor(u.id)).toEqual(expect.any(String));
    }
  });
});
