import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ApiError } from '../api/api-error';
import type { AuthResult } from '../api/types';
import {
  createRefreshSession,
  refreshAccessToken,
  REFRESH_LOCK_NAME,
  type LockProvider,
  type RefreshDeps,
} from './refresh-session';
import { getSession, resetSession, setSession } from './token-store';

const user = { id: 1, email: 'a@example.com', displayName: 'A' };
const result = (accessToken: string): AuthResult => ({
  accessToken,
  tokenType: 'Bearer',
  expiresIn: 900,
  user,
});
const invalid = () => new ApiError(401, 'REFRESH_TOKEN_INVALID', 'm');

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeDeps(callRefresh: RefreshDeps['callRefresh'], locks?: LockProvider) {
  const onSuccess = vi.fn();
  const onFailure = vi.fn();
  const deps = { callRefresh, getLocks: () => locks, onSuccess, onFailure };
  return { deps, onSuccess, onFailure };
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => resetSession());
afterEach(() => {
  resetSession();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('T-08 동시에 3번 호출해도 callRefresh는 1번만 부른다', async () => {
  const gate = deferred<AuthResult>();
  const callRefresh = vi.fn(() => gate.promise);
  const { deps } = makeDeps(callRefresh);
  const { refreshAccessToken: refresh } = createRefreshSession(deps);
  const all = Promise.all([refresh(), refresh(), refresh()]);
  gate.resolve(result('tok-2'));
  await expect(all).resolves.toEqual(['tok-2', 'tok-2', 'tok-2']);
  expect(callRefresh).toHaveBeenCalledTimes(1);
});

test('T-08 갱신이 끝나면 다음 호출은 새 갱신을 시작한다', async () => {
  const callRefresh = vi.fn(async () => result('tok-2'));
  const { refreshAccessToken: refresh } = createRefreshSession(makeDeps(callRefresh).deps);
  await refresh();
  await refresh();
  expect(callRefresh).toHaveBeenCalledTimes(2);
});

test('T-08 실패로 끝난 뒤에도 다음 호출은 새 갱신을 시작한다', async () => {
  const callRefresh = vi
    .fn<RefreshDeps['callRefresh']>()
    .mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR', 'm'))
    .mockResolvedValueOnce(result('tok-2'));
  const { refreshAccessToken: refresh } = createRefreshSession(makeDeps(callRefresh).deps);
  await expect(refresh()).rejects.toBeInstanceOf(ApiError);
  await expect(refresh()).resolves.toBe('tok-2');
});

test('AQ-01 성공하면 onSuccess를 부르고 새 토큰을 돌려준다', async () => {
  const { deps, onSuccess, onFailure } = makeDeps(async () => result('tok-2'));
  const { refreshAccessToken: refresh } = createRefreshSession(deps);
  await expect(refresh()).resolves.toBe('tok-2');
  expect(onSuccess).toHaveBeenCalledWith(result('tok-2'));
  expect(onFailure).not.toHaveBeenCalled();
});

test('AQ-01 REFRESH_TOKEN_INVALID 401 뒤 1회 더 시도해 성공하면 성공이다', async () => {
  const callRefresh = vi
    .fn<RefreshDeps['callRefresh']>()
    .mockRejectedValueOnce(invalid())
    .mockResolvedValueOnce(result('tok-3'));
  const { deps, onSuccess, onFailure } = makeDeps(callRefresh);
  await expect(createRefreshSession(deps).refreshAccessToken()).resolves.toBe('tok-3');
  expect(callRefresh).toHaveBeenCalledTimes(2);
  expect(onSuccess).toHaveBeenCalledTimes(1);
  expect(onFailure).not.toHaveBeenCalled();
});

test('AQ-01 유예 재시도도 401이면 onFailure를 부르고 ApiError를 던진다(callRefresh 2회)', async () => {
  const callRefresh = vi.fn<RefreshDeps['callRefresh']>().mockRejectedValue(invalid());
  const { deps, onSuccess, onFailure } = makeDeps(callRefresh);
  await expect(createRefreshSession(deps).refreshAccessToken()).rejects.toMatchObject({
    status: 401,
    code: 'REFRESH_TOKEN_INVALID',
  });
  expect(callRefresh).toHaveBeenCalledTimes(2);
  expect(onFailure).toHaveBeenCalledTimes(1);
  expect(onSuccess).not.toHaveBeenCalled();
});

test('AQ-01 REFRESH_TOKEN_INVALID가 아닌 401은 재시도 없이 실패한다', async () => {
  const callRefresh = vi
    .fn<RefreshDeps['callRefresh']>()
    .mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'm'));
  const { deps, onFailure } = makeDeps(callRefresh);
  await expect(createRefreshSession(deps).refreshAccessToken()).rejects.toMatchObject({
    code: 'UNAUTHORIZED',
  });
  expect(callRefresh).toHaveBeenCalledTimes(1);
  expect(onFailure).toHaveBeenCalledTimes(1);
});

test('A4 401이 아닌 오류는 onFailure 없이 그대로 던진다', async () => {
  const errors = [
    new ApiError(403, 'FORBIDDEN', 'm'),
    new ApiError(500, 'INTERNAL_ERROR', 'm'),
    new ApiError(0, 'NETWORK_ERROR', 'm'),
    new TypeError('x'),
  ];
  for (const error of errors) {
    const callRefresh = vi.fn<RefreshDeps['callRefresh']>().mockRejectedValue(error);
    const { deps, onFailure } = makeDeps(callRefresh);
    await expect(createRefreshSession(deps).refreshAccessToken()).rejects.toBe(error);
    expect(callRefresh).toHaveBeenCalledTimes(1);
    expect(onFailure).not.toHaveBeenCalled();
  }
});

test('A2 Web Locks가 있으면 REFRESH_LOCK_NAME으로 잠금을 요청한다', async () => {
  const request = vi.fn((_name: string, callback: () => Promise<unknown>) => callback());
  const callRefresh = vi.fn(async () => result('tok-2'));
  const { deps } = makeDeps(callRefresh, { request } as LockProvider);
  await createRefreshSession(deps).refreshAccessToken();
  expect(REFRESH_LOCK_NAME).toBe('mycalendar-refresh');
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][0]).toBe(REFRESH_LOCK_NAME);
  expect(callRefresh).toHaveBeenCalledTimes(1);
});

test('A2 같은 잠금을 쓰는 두 탭의 갱신은 직렬로 실행된다', async () => {
  let tail: Promise<unknown> = Promise.resolve();
  const locks: LockProvider = {
    request<T>(_name: string, callback: () => Promise<T>): Promise<T> {
      const run = tail.then(callback, callback);
      tail = run.catch(() => undefined);
      return run;
    },
  };
  const first = deferred<AuthResult>();
  const second = deferred<AuthResult>();
  const callRefresh1 = vi.fn(() => first.promise);
  const callRefresh2 = vi.fn(() => second.promise);
  const tab1 = createRefreshSession(makeDeps(callRefresh1, locks).deps);
  const tab2 = createRefreshSession(makeDeps(callRefresh2, locks).deps);
  const p1 = tab1.refreshAccessToken();
  const p2 = tab2.refreshAccessToken();
  await Promise.resolve();
  await Promise.resolve();
  expect(callRefresh1).toHaveBeenCalledTimes(1);
  expect(callRefresh2).not.toHaveBeenCalled();
  first.resolve(result('tok-a'));
  await p1;
  await vi.waitFor(() => expect(callRefresh2).toHaveBeenCalledTimes(1));
  second.resolve(result('tok-b'));
  await expect(p2).resolves.toBe('tok-b');
});

test('A2 잠금이 없으면 잠금 없이 바로 갱신한다', async () => {
  const callRefresh = vi.fn(async () => result('tok-2'));
  const { deps } = makeDeps(callRefresh, undefined);
  await expect(createRefreshSession(deps).refreshAccessToken()).resolves.toBe('tok-2');
  expect(callRefresh).toHaveBeenCalledTimes(1);
});

test('AQ-01 기본 onFailure는 인증 상태였으면 expired로 로그아웃한다', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      jsonResponse(401, { error: { code: 'REFRESH_TOKEN_INVALID', message: 'm', details: [] } }),
    ),
  );
  setSession(result('tok-1'));
  await expect(refreshAccessToken()).rejects.toMatchObject({ status: 401 });
  expect(getSession()).toEqual({ status: 'unauthenticated', user: null, expired: true });
});

test('SC-02 기본 onFailure는 복원 중이었으면 restore-failed(expired false)로 로그아웃한다', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      jsonResponse(401, { error: { code: 'REFRESH_TOKEN_INVALID', message: 'm', details: [] } }),
    ),
  );
  await expect(refreshAccessToken()).rejects.toMatchObject({ status: 401 });
  expect(getSession()).toEqual({ status: 'unauthenticated', user: null, expired: false });
});

test('AQ-01 기본 onSuccess는 세션에 새 토큰을 저장한다', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => jsonResponse(200, result('tok-new'))),
  );
  await expect(refreshAccessToken()).resolves.toBe('tok-new');
  expect(getSession().status).toBe('authenticated');
});

test('AQ-01 refresh 호출이 401이어도 재귀로 갱신하지 않는다(/auth/refresh 정확히 2회)', async () => {
  const fn = vi.fn(async () =>
    jsonResponse(401, { error: { code: 'REFRESH_TOKEN_INVALID', message: 'm', details: [] } }),
  );
  vi.stubGlobal('fetch', fn);
  setSession(result('tok-1'));
  await refreshAccessToken().catch(() => undefined);
  const urls = fn.mock.calls.map((c) => String((c as unknown[])[0]));
  expect(urls).toHaveLength(2);
  for (const url of urls) expect(url.endsWith('/api/v1/auth/refresh')).toBe(true);
});
