import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../helpers/app.ts';

vi.mock('../../src/db.ts', () => ({
  query: () => Promise.reject(new Error('connect ECONNREFUSED postgresql://u:pw@db:5432/x')),
}));

describe('health DB down', () => {
  it('S-14 DB가 내려가면 503, L-11 오류 본문에 status down·checks가 추가되고 오류 내용은 없다', async () => {
    const res = await request(createTestApp()).get('/api/v1/health');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: '데이터베이스에 연결할 수 없습니다.',
        details: [],
      },
      status: 'down',
      checks: { database: { status: 'down' } },
    });
    expect(res.text).not.toContain('ECONNREFUSED');
    expect(res.text).not.toContain('pw@');
    expect(res.headers['cache-control']).toBe('no-store');
  });
});
