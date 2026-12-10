import { describe, expect, it } from 'vitest';
import { runServerExpectExit, startServer } from '../helpers/server.ts';

const T = 15_000;

describe('server', () => {
  it('BE-01 서버가 127.0.0.1에만 바인딩해 시작한다', { timeout: T }, async () => {
    const s = await startServer();
    try {
      expect(s.host).toBe('127.0.0.1');
      expect(s.port).toBeGreaterThan(0);
      const res = await fetch(`http://127.0.0.1:${s.port}/api/v1/health`);
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ status: 'ok' });
    } finally {
      await s.stop();
    }
  });

  it('S-14 요청 로그 한 줄에 Authorization·쿠키·본문·쿼리가 없다', { timeout: T }, async () => {
    const s = await startServer();
    try {
      const res = await fetch(`http://127.0.0.1:${s.port}/api/v1/nowhere?q=qs-secret`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer auth-secret',
          Cookie: 'refresh_token=cookie-secret',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ title: 'body-secret' }),
      });
      expect(res.status).toBe(404);
      await new Promise((r) => setTimeout(r, 500)); // finish 로그가 stdout에 닿길 기다림
      const matched = s.lines.filter((l) => {
        try {
          const j = JSON.parse(l);
          return j.msg === 'request' && j.path === '/api/v1/nowhere';
        } catch {
          return false;
        }
      });
      expect(matched).toHaveLength(1);
      const j = JSON.parse(matched[0]);
      for (const k of ['reqId', 'method', 'path', 'status', 'ms', 'userId'])
        expect(j).toHaveProperty(k);
      expect(j.status).toBe(404);
      expect(j.method).toBe('POST');
      expect(j.userId).toBeNull();
      const lower = matched[0].toLowerCase();
      for (const bad of [
        'auth-secret',
        'cookie-secret',
        'body-secret',
        'qs-secret',
        'authorization',
        'cookie',
      ]) {
        expect(lower).not.toContain(bad);
      }
    } finally {
      await s.stop();
    }
  });

  it(
    'S-01 JWT_SECRET·APP_ORIGIN이 없으면 서버가 시작하지 않고 키 이름을 출력한다',
    { timeout: T },
    () => {
      const r = runServerExpectExit({ JWT_SECRET: undefined, APP_ORIGIN: undefined });
      expect(r.status).toBe(1);
      expect(r.stderr).toContain('JWT_SECRET');
      expect(r.stderr).toContain('APP_ORIGIN');
      expect(r.stdout).not.toContain('server started');
    },
  );

  it('S-14 DB에 연결할 수 없으면 health가 503 SERVICE_UNAVAILABLE', { timeout: T }, async () => {
    const s = await startServer({
      DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:1/none',
    });
    try {
      const res = await fetch(`http://127.0.0.1:${s.port}/api/v1/health`);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: '데이터베이스에 연결할 수 없습니다.',
          details: [],
        },
        status: 'down',
        checks: { database: { status: 'down' } },
      });
    } finally {
      await s.stop();
    }
  });
});
