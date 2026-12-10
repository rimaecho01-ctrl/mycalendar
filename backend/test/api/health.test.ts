import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { closePool } from '../../src/db.ts';
import { createTestApp } from '../helpers/app.ts';

const app = createTestApp();
afterAll(closePool);

describe('health', () => {
  it('S-14 GET /api/v1/health는 DB 정상 시 200 {status:"ok", checks.database}를 반환한다', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'ok',
      checks: { database: { status: 'up', latencyMs: expect.any(Number) } },
    });
  });

  it('S-06 응답에 helmet 기본 보안 헤더(x-content-type-options: nosniff)가 붙는다', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('swagger 모든 응답에 Cache-Control: no-store', async () => {
    const ok = await request(app).get('/api/v1/health');
    const nf = await request(app).get('/api/v1/nowhere');
    expect(ok.headers['cache-control']).toBe('no-store');
    expect(nf.headers['cache-control']).toBe('no-store');
  });
});
