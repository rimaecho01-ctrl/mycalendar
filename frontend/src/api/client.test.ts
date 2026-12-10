import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { getAccessToken, getSession, resetSession, setSession } from '../auth/token-store';
import { ApiError, isApiError } from './api-error';
import { request } from './client';

type Handler = () => Response | Promise<Response>;

const user = { id: 1, email: 'a@example.com', displayName: 'A' };
const auth = (accessToken: string) => ({
  accessToken,
  tokenType: 'Bearer' as const,
  expiresIn: 900,
  user,
});

function json(status: number, body: unknown): Handler {
  return () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
}
const unauthorized = json(401, { error: { code: 'UNAUTHORIZED', message: 'm', details: [] } });
const refreshInvalid = json(401, {
  error: { code: 'REFRESH_TOKEN_INVALID', message: 'm', details: [] },
});
const refreshOk = (token: string) => json(200, auth(token));

interface Recorded {
  key: string;
  authorization: string | null;
  init: RequestInit;
}

// 키(`METHOD /경로`)마다 응답 큐를 두고, 마지막 항목은 반복한다.
function stubRoutes(routes: Record<string, Handler[]>) {
  const calls: Recorded[] = [];
  const counters: Record<string, number> = {};
  const fn = vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const key = `${init?.method ?? 'GET'} ${url.pathname.replace('/api/v1', '')}`;
    calls.push({
      key,
      authorization: new Headers(init?.headers).get('Authorization'),
      init: init ?? {},
    });
    const queue = routes[key];
    if (!queue) throw new Error(`예상하지 못한 요청: ${key}`);
    const index = Math.min(counters[key] ?? 0, queue.length - 1);
    counters[key] = (counters[key] ?? 0) + 1;
    return queue[index]();
  });
  vi.stubGlobal('fetch', fn);
  return {
    fn,
    calls,
    keys: () => calls.map((c) => c.key),
    count: (key: string) => calls.filter((c) => c.key === key).length,
  };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

beforeEach(() => {
  resetSession();
  setSession(auth('tok-1'));
});
afterEach(() => {
  resetSession();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('FE-02 요청에 현재 토큰을 Bearer로 보낸다', async () => {
  const s = stubRoutes({ 'GET /schedules': [json(200, { items: [] })] });
  await request('/schedules');
  expect(s.calls[0].authorization).toBe('Bearer tok-1');
});

test('T-08 401을 받으면 갱신 후 원 요청을 1회 재시도한다', async () => {
  const s = stubRoutes({
    'GET /schedules/1': [unauthorized, json(200, { id: 1 })],
    'POST /auth/refresh': [refreshOk('tok-2')],
  });
  await expect(request('/schedules/1')).resolves.toEqual({ id: 1 });
  expect(s.keys()).toEqual(['GET /schedules/1', 'POST /auth/refresh', 'GET /schedules/1']);
  expect(s.calls[0].authorization).toBe('Bearer tok-1');
  expect(s.calls[2].authorization).toBe('Bearer tok-2');
  expect(getAccessToken()).toBe('tok-2');
});

test('T-08 동시에 401을 받은 요청 3건은 갱신을 1회만 호출한다', async () => {
  const gate = deferred<void>();
  const s = stubRoutes({
    'GET /a': [unauthorized, json(200, 'a')],
    'GET /b': [unauthorized, json(200, 'b')],
    'GET /c': [unauthorized, json(200, 'c')],
    'POST /auth/refresh': [
      async () => {
        await gate.promise;
        return refreshOk('tok-2')();
      },
    ],
  });
  const all = Promise.all([request('/a'), request('/b'), request('/c')]);
  await vi.waitFor(() =>
    expect(s.calls.filter((c) => c.authorization === 'Bearer tok-1')).toHaveLength(3),
  );
  gate.resolve();
  await expect(all).resolves.toEqual(['a', 'b', 'c']);
  expect(s.count('POST /auth/refresh')).toBe(1);
});

test('T-08 갱신이 401이면 재시도하지 않고 로그아웃 상태로 바뀐다', async () => {
  const s = stubRoutes({
    'GET /schedules': [unauthorized],
    'POST /auth/refresh': [refreshInvalid],
  });
  const error = await request('/schedules').catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect(s.count('GET /schedules')).toBe(1);
  expect(getSession().status).toBe('unauthenticated');
  expect(getAccessToken()).toBeNull();
});

test('T-08 갱신 후에도 401이면 더 재시도하지 않고 세션은 유지한다', async () => {
  const s = stubRoutes({
    'GET /schedules': [unauthorized, unauthorized],
    'POST /auth/refresh': [refreshOk('tok-2')],
  });
  await expect(request('/schedules')).rejects.toMatchObject({ status: 401 });
  expect(s.count('GET /schedules')).toBe(2);
  expect(s.count('POST /auth/refresh')).toBe(1);
  expect(getSession().status).toBe('authenticated');
});

test('T-08 다른 요청이 이미 갱신했으면 갱신 없이 새 토큰으로 재시도한다', async () => {
  const gate = deferred<void>();
  const s = stubRoutes({
    'GET /a': [unauthorized, json(200, 'a')],
    'GET /b': [
      async () => {
        await gate.promise;
        return unauthorized();
      },
      json(200, 'b'),
    ],
    'POST /auth/refresh': [refreshOk('tok-2')],
  });
  const pa = request('/a');
  const pb = request('/b');
  await expect(pa).resolves.toBe('a');
  gate.resolve();
  await expect(pb).resolves.toBe('b');
  expect(s.count('POST /auth/refresh')).toBe(1);
  expect(s.calls.filter((c) => c.key === 'GET /b').map((c) => c.authorization)).toEqual([
    'Bearer tok-1',
    'Bearer tok-2',
  ]);
});

test('T-08 401 응답 사이에 토큰이 바뀌었으면 갱신을 호출하지 않는다', async () => {
  const s = stubRoutes({
    'GET /a': [
      () => {
        setSession(auth('tok-9'));
        return unauthorized();
      },
      json(200, 'ok'),
    ],
  });
  await expect(request('/a')).resolves.toBe('ok');
  expect(s.count('POST /auth/refresh')).toBe(0);
  expect(s.calls[1].authorization).toBe('Bearer tok-9');
});

test('FE-02 401이 아닌 오류는 갱신 없이 ApiError로 던진다', async () => {
  for (const status of [403, 404, 409, 500]) {
    const s = stubRoutes({
      'GET /x': [json(status, { error: { code: 'SOME_ERROR', message: 'm', details: [] } })],
    });
    const error = await request('/x').catch((e: unknown) => e);
    expect(isApiError(error, 'SOME_ERROR')).toBe(true);
    expect((error as ApiError).status).toBe(status);
    expect(s.count('POST /auth/refresh')).toBe(0);
    expect(s.count('GET /x')).toBe(1);
  }
});

test('A4 갱신이 5xx면 세션을 바꾸지 않고 오류를 던진다', async () => {
  const s = stubRoutes({
    'GET /x': [unauthorized],
    'POST /auth/refresh': [
      json(503, { error: { code: 'UNAVAILABLE', message: 'm', details: [] } }),
    ],
  });
  await expect(request('/x')).rejects.toMatchObject({ status: 503 });
  expect(s.count('GET /x')).toBe(1);
  expect(getSession().status).toBe('authenticated');
  expect(getAccessToken()).toBe('tok-1');
});

test('A4 갱신이 네트워크 오류면 세션을 바꾸지 않고 오류를 던진다', async () => {
  stubRoutes({
    'GET /x': [unauthorized],
    'POST /auth/refresh': [
      () => {
        throw new TypeError('Failed to fetch');
      },
    ],
  });
  await expect(request('/x')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  expect(getSession().status).toBe('authenticated');
  expect(getAccessToken()).toBe('tok-1');
});

test('FE-02 204는 undefined, 쿼리 배열은 같은 키 반복, credentials는 보내지 않는다', async () => {
  const s = stubRoutes({
    'GET /schedules': [json(200, { items: [] })],
    'DELETE /schedules/1': [() => new Response(null, { status: 204 })],
  });
  await request('/schedules', { query: { ownerIds: [1, 2] } });
  await expect(request('/schedules/1', { method: 'DELETE' })).resolves.toBeUndefined();
  const firstUrl = String(s.fn.mock.calls[0][0]);
  expect(firstUrl.endsWith('/api/v1/schedules?ownerIds=1&ownerIds=2')).toBe(true);
  for (const c of s.calls) expect('credentials' in c.init).toBe(false);
});
