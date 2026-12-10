import { createServer, type Server } from 'node:http';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../../src/config.ts';
import { closePool } from '../../src/db.ts';
import { runHealthChecks } from '../../src/modules/health/health.service.ts';
import { createTestApp } from '../helpers/app.ts';

const app = createTestApp();
let ext: Server;
let base: string;
const original = { urls: config.healthCheckUrls, timeout: config.healthCheckTimeoutMs };

beforeAll(async () => {
  ext = createServer((req, res) => {
    if (req.url === '/slow') return void setTimeout(() => res.end('late'), 2000).unref();
    if (req.url === '/redirect') return void res.writeHead(302, { Location: '/ok' }).end();
    res.statusCode = req.url === '/fail' ? 500 : 200;
    res.end('secret-body');
  });
  await new Promise<void>((r) => ext.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(ext.address() as { port: number }).port}`;
});
afterEach(() => {
  config.healthCheckUrls = original.urls;
  config.healthCheckTimeoutMs = original.timeout;
});
afterAll(async () => {
  ext.closeAllConnections();
  await new Promise((r) => ext.close(r));
  await closePool();
});

describe('health checks (API)', () => {
  it('S-14 외부 API가 정상이면 200 ok이고 이름별 up·latencyMs 숫자만 담는다', async () => {
    config.healthCheckUrls = [{ name: 'ext-1', url: `${base}/ok?token=abc` }];
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'ok',
      checks: {
        database: { status: 'up', latencyMs: expect.any(Number) },
        'ext-1': { status: 'up', latencyMs: expect.any(Number) },
      },
    });
    const text = res.text;
    for (const leak of ['127.0.0.1', 'token=abc', 'secret-body', 'postgres', config.jwtSecret]) {
      expect(text).not.toContain(leak);
    }
  });

  it('S-14 외부 API가 500·리다이렉트·타임아웃·연결 실패면 200 degraded, 해당 항목만 down', async () => {
    config.healthCheckTimeoutMs = 200;
    config.healthCheckUrls = [
      { name: 'ok', url: `${base}/ok` },
      { name: 'fail', url: `${base}/fail` },
      { name: 'redirect', url: `${base}/redirect` },
      { name: 'slow', url: `${base}/slow` },
      { name: 'closed', url: 'http://127.0.0.1:1/' },
    ];
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('degraded');
    expect(res.body.checks.database.status).toBe('up');
    expect(res.body.checks.ok.status).toBe('up');
    for (const n of ['fail', 'redirect', 'slow', 'closed']) {
      expect(res.body.checks[n]).toEqual({ status: 'down' });
    }
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.text).not.toContain('127.0.0.1');
  });
});

describe('runHealthChecks (단위, 주입)', () => {
  const ok = () => Promise.resolve({});
  const fakeFetch = (status: number) =>
    (() => Promise.resolve(new Response(null, { status }))) as typeof fetch;

  it('S-14 DB가 실패하면 status down이고 오류 내용은 결과에 없다', async () => {
    const r = await runHealthChecks({
      pingDb: () => Promise.reject(new Error('password=hunter2 host=db.internal')),
      targets: [],
      timeoutMs: 100,
    });
    expect(r).toEqual({ status: 'down', checks: { database: { status: 'down' } } });
  });

  it('S-14 DB와 외부 API가 모두 실패해도 down(503 판정)이다', async () => {
    const r = await runHealthChecks({
      pingDb: () => Promise.reject(new Error('x')),
      targets: [{ name: 'a', url: 'http://a.example' }],
      timeoutMs: 100,
      fetchFn: fakeFetch(503),
    });
    expect(r.status).toBe('down');
    expect(r.checks.a).toEqual({ status: 'down' });
  });

  it('S-14 외부 API 2xx 경계: 200·204는 up, 199·300·404는 down, latencyMs는 주입한 시계로 계산', async () => {
    let t = 0;
    const nowMs = () => (t += 5);
    for (const [status, up] of [
      [200, true],
      [204, true],
      [199, false],
      [300, false],
      [404, false],
    ] as const) {
      const r = await runHealthChecks({
        pingDb: ok,
        targets: [{ name: 'a', url: 'http://a.example' }],
        timeoutMs: 100,
        fetchFn: fakeFetch(status),
        nowMs,
      });
      expect(r.checks.a.status).toBe(up ? 'up' : 'down');
      expect(r.status).toBe(up ? 'ok' : 'degraded');
      if (up) expect(r.checks.a.latencyMs).toBeGreaterThan(0);
    }
  });

  it('S-14 외부 점검은 병렬로 실행하고 요청마다 timeout signal과 redirect:manual을 쓴다', async () => {
    const calls: RequestInit[] = [];
    const fetchFn = ((_u: string, init: RequestInit) => {
      calls.push(init);
      return new Promise<Response>((r) => setTimeout(() => r(new Response(null)), 50));
    }) as unknown as typeof fetch;
    const started = Date.now();
    await runHealthChecks({
      pingDb: ok,
      targets: [
        { name: 'a', url: 'http://a.example' },
        { name: 'b', url: 'http://b.example' },
        { name: 'c', url: 'http://c.example' },
      ],
      timeoutMs: 100,
      fetchFn,
    });
    expect(calls).toHaveLength(3);
    expect(Date.now() - started).toBeLessThan(140);
    for (const c of calls) {
      expect(c.redirect).toBe('manual');
      expect(c.signal).toBeInstanceOf(AbortSignal);
    }
  });
});
