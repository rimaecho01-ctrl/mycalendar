import { afterEach, expect, test, vi } from 'vitest';
import { API_BASE_URL } from '../config';
import { ApiError, isApiError } from './api-error';
import { API_PREFIX, buildUrl, httpRequest } from './http';

const base = `${API_BASE_URL}${API_PREFIX}`;

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function stubFetch(...responses: (() => Response | Promise<Response>)[]) {
  const fn = vi.fn();
  for (const r of responses) fn.mockImplementationOnce(async () => r());
  vi.stubGlobal('fetch', fn);
  return fn;
}

function initOf(fn: ReturnType<typeof vi.fn>, index = 0): RequestInit {
  return (fn.mock.calls[index][1] ?? {}) as RequestInit;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test('FE-02 buildUrl은 기준 URL과 /api/v1을 붙인다', () => {
  expect(API_PREFIX).toBe('/api/v1');
  expect(buildUrl('/schedules')).toBe(`${base}/schedules`);
});

test('FE-02 buildUrl은 배열을 같은 키로 반복한다', () => {
  expect(buildUrl('/schedules', { ownerIds: [1, 2] })).toBe(
    `${base}/schedules?ownerIds=1&ownerIds=2`,
  );
});

test('FE-02 buildUrl은 undefined·null·빈 배열을 생략하고 쿼리가 비면 ?를 붙이지 않는다', () => {
  expect(buildUrl('/schedules', { a: undefined, b: null, c: [] })).toBe(`${base}/schedules`);
  expect(buildUrl('/schedules', {})).toBe(`${base}/schedules`);
  expect(buildUrl('/schedules', { a: undefined, limit: 5 })).toBe(`${base}/schedules?limit=5`);
});

test('FE-02 buildUrl은 숫자와 불리언을 문자열로 바꾼다', () => {
  expect(buildUrl('/x', { limit: 10, offset: 0, flag: true, off: false })).toBe(
    `${base}/x?limit=10&offset=0&flag=true&off=false`,
  );
});

test('FE-02 httpRequest는 Accept 헤더를 보내고 JSON 본문을 돌려준다', async () => {
  const fn = stubFetch(() => jsonResponse(200, { ok: 1 }));
  await expect(httpRequest('/schedules')).resolves.toEqual({ ok: 1 });
  expect(String(fn.mock.calls[0][0])).toBe(`${base}/schedules`);
  const init = initOf(fn);
  expect(new Headers(init.headers).get('Accept')).toBe('application/json');
  expect(init.method ?? 'GET').toBe('GET');
  expect(new Headers(init.headers).get('Content-Type')).toBeNull();
});

test('FE-02 204 응답은 undefined를 돌려준다', async () => {
  stubFetch(() => new Response(null, { status: 204 }));
  await expect(httpRequest('/auth/logout', { method: 'POST' })).resolves.toBeUndefined();
});

test('FE-02 본문이 비어 있는 2xx 응답도 undefined를 돌려준다', async () => {
  stubFetch(() => new Response('', { status: 200 }));
  await expect(httpRequest('/x')).resolves.toBeUndefined();
});

test('FE-02 본문이 있으면 JSON과 Content-Type을 보낸다', async () => {
  const fn = stubFetch(() => jsonResponse(201, { id: 1 }));
  await httpRequest('/categories', { method: 'POST', body: { name: '업무' } });
  const init = initOf(fn);
  expect(init.method).toBe('POST');
  expect(init.body).toBe(JSON.stringify({ name: '업무' }));
  expect(new Headers(init.headers).get('Content-Type')).toContain('application/json');
});

test('FE-02 accessToken이 있으면 Bearer 헤더를 보내고 없으면 Authorization이 없다', async () => {
  const fn = stubFetch(
    () => jsonResponse(200, {}),
    () => jsonResponse(200, {}),
    () => jsonResponse(200, {}),
  );
  await httpRequest('/x', { accessToken: 'tok-1' });
  await httpRequest('/x', { accessToken: null });
  await httpRequest('/x');
  expect(new Headers(initOf(fn, 0).headers).get('Authorization')).toBe('Bearer tok-1');
  expect(new Headers(initOf(fn, 1).headers).get('Authorization')).toBeNull();
  expect(new Headers(initOf(fn, 2).headers).get('Authorization')).toBeNull();
});

test('FE-02 withCredentials가 true면 credentials include, 아니면 credentials 속성이 없다', async () => {
  const fn = stubFetch(
    () => jsonResponse(200, {}),
    () => jsonResponse(200, {}),
    () => jsonResponse(200, {}),
  );
  await httpRequest('/x', { withCredentials: true });
  await httpRequest('/x', { withCredentials: false });
  await httpRequest('/x');
  expect(initOf(fn, 0).credentials).toBe('include');
  expect('credentials' in initOf(fn, 1)).toBe(false);
  expect('credentials' in initOf(fn, 2)).toBe(false);
});

test('L-11 오류 응답은 code·message·details를 가진 ApiError로 바뀐다', async () => {
  stubFetch(() =>
    jsonResponse(422, {
      error: {
        code: 'VALIDATION_FAILED',
        message: '입력값이 올바르지 않습니다.',
        details: [{ field: 'title', reason: 'REQUIRED' }],
      },
    }),
  );
  const error = await httpRequest('/schedules').catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({
    status: 422,
    code: 'VALIDATION_FAILED',
    message: '입력값이 올바르지 않습니다.',
    details: [{ field: 'title', reason: 'REQUIRED' }],
  });
});

test('L-11 details가 없거나 배열이 아니면 빈 배열이다', async () => {
  stubFetch(
    () => jsonResponse(404, { error: { code: 'NOT_FOUND', message: '없습니다.' } }),
    () => jsonResponse(404, { error: { code: 'NOT_FOUND', message: '없습니다.', details: 'x' } }),
  );
  for (let i = 0; i < 2; i += 1) {
    const error = await httpRequest('/x').catch((e: unknown) => e);
    expect(isApiError(error, 'NOT_FOUND')).toBe(true);
    expect((error as ApiError).details).toEqual([]);
  }
});

test('AQ-05 LOGIN_LOCKED 429의 lockedUntil을 보존한다', async () => {
  stubFetch(() =>
    jsonResponse(429, {
      error: {
        code: 'LOGIN_LOCKED',
        message: '잠시 후 다시 시도해 주세요.',
        details: [{ reason: 'LOGIN_LOCKED', lockedUntil: '2026-01-01T09:05:00+09:00' }],
      },
    }),
  );
  const error = await httpRequest('/auth/login', { method: 'POST', body: {} }).catch(
    (e: unknown) => e,
  );
  expect((error as ApiError).status).toBe(429);
  expect((error as ApiError).details[0].lockedUntil).toBe('2026-01-01T09:05:00+09:00');
});

test('L-11 JSON이 아닌 4xx 응답은 UNKNOWN_ERROR이다', async () => {
  stubFetch(() => new Response('<html>bad</html>', { status: 400 }));
  const error = await httpRequest('/x').catch((e: unknown) => e);
  expect(error).toMatchObject({
    status: 400,
    code: 'UNKNOWN_ERROR',
    message: '요청을 처리하지 못했습니다.',
    details: [],
  });
});

test('L-11 error.code가 문자열이 아니면 UNKNOWN_ERROR이다', async () => {
  stubFetch(() => jsonResponse(409, { error: { code: 5 } }));
  const error = await httpRequest('/x').catch((e: unknown) => e);
  expect(error).toMatchObject({ status: 409, code: 'UNKNOWN_ERROR' });
});

test('L-11 JSON이 아닌 5xx 응답은 INTERNAL_ERROR이다', async () => {
  stubFetch(() => new Response('boom', { status: 502 }));
  const error = await httpRequest('/x').catch((e: unknown) => e);
  expect(error).toMatchObject({ status: 502, code: 'INTERNAL_ERROR', details: [] });
});

test('L-11 fetch가 TypeError로 실패하면 NETWORK_ERROR(status 0)이다', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
  const error = await httpRequest('/x').catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({
    status: 0,
    code: 'NETWORK_ERROR',
    message: '서버에 연결할 수 없습니다.',
    details: [],
  });
});

test('L-11 AbortError는 변환하지 않고 그대로 던진다', async () => {
  const abort = new DOMException('aborted', 'AbortError');
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abort));
  const error = await httpRequest('/x').catch((e: unknown) => e);
  expect(error).toBe(abort);
  expect(isApiError(error)).toBe(false);
});

test('FE-02 signal을 fetch에 넘긴다', async () => {
  const fn = stubFetch(() => jsonResponse(200, {}));
  const controller = new AbortController();
  await httpRequest('/x', { signal: controller.signal });
  expect(initOf(fn).signal).toBe(controller.signal);
});

test('N-07 요청 로그에 토큰과 본문을 남기지 않는다', async () => {
  vi.stubEnv('DEV', true);
  const spies = (['debug', 'info', 'warn', 'error'] as const).map((l) =>
    vi.spyOn(console, l).mockImplementation(() => undefined),
  );
  stubFetch(
    () => jsonResponse(200, { secretField: 'response-value' }),
    () => jsonResponse(401, { error: { code: 'INVALID_CREDENTIALS', message: 'm', details: [] } }),
  );
  await httpRequest('/schedules', { accessToken: 'tok-secret-1' });
  await httpRequest('/auth/login', {
    method: 'POST',
    body: { email: 'a@example.com', password: 'pw-secret-1' },
  }).catch(() => undefined);
  const logged = spies.flatMap((s) => s.mock.calls.flat().map((a) => JSON.stringify(a))).join('\n');
  expect(logged).not.toContain('tok-secret-1');
  expect(logged).not.toContain('pw-secret-1');
  expect(logged).not.toContain('a@example.com');
  expect(logged).not.toContain('response-value');
});
