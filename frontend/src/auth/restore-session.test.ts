import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { getAccessToken, getSession, resetSession, setSession } from './token-store';
import { restoreSession } from './restore-session';

const authResult = {
  accessToken: 'tok-restored',
  tokenType: 'Bearer',
  expiresIn: 900,
  user: { id: 1, email: 'a@example.com', displayName: 'A' },
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const invalid = () =>
  jsonResponse(401, { error: { code: 'REFRESH_TOKEN_INVALID', message: 'm', details: [] } });

beforeEach(() => resetSession());
afterEach(() => {
  resetSession();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('SC-02 복원에 성공하면 인증 상태가 된다', async () => {
  const fn = vi.fn(async () => jsonResponse(200, authResult));
  vi.stubGlobal('fetch', fn);
  await restoreSession();
  expect(getSession().status).toBe('authenticated');
  expect(getSession().user?.id).toBe(1);
  expect(getAccessToken()).toBe('tok-restored');
});

test('SC-02 refresh가 401이면 expired 없이 unauthenticated가 된다', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => invalid()),
  );
  await expect(restoreSession()).resolves.toBeUndefined();
  expect(getSession()).toEqual({ status: 'unauthenticated', user: null, expired: false });
});

test('SC-02 네트워크 오류여도 reject하지 않고 스피너에서 빠져나온다', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
  await expect(restoreSession()).resolves.toBeUndefined();
  expect(getSession().status).toBe('unauthenticated');
  expect(getSession().expired).toBe(false);
});

test('SC-02 5xx여도 스피너에서 빠져나온다', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('boom', { status: 503 })),
  );
  await expect(restoreSession()).resolves.toBeUndefined();
  expect(getSession().status).toBe('unauthenticated');
  expect(getSession().expired).toBe(false);
});

test('SC-02 이미 복원이 끝났으면 갱신을 호출하지 않는다', async () => {
  const fn = vi.fn(async () => jsonResponse(200, authResult));
  vi.stubGlobal('fetch', fn);
  setSession({ ...authResult, tokenType: 'Bearer' });
  await restoreSession();
  expect(fn).not.toHaveBeenCalled();
  expect(getSession().status).toBe('authenticated');
});

test('SC-02 두 번 호출해도 갱신은 한 번만 한다', async () => {
  const fn = vi.fn(async () => jsonResponse(200, authResult));
  vi.stubGlobal('fetch', fn);
  await Promise.all([restoreSession(), restoreSession()]);
  expect(fn).toHaveBeenCalledTimes(1);
  expect(getSession().status).toBe('authenticated');
});
