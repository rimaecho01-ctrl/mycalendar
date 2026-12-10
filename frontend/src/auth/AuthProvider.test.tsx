import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { useEffect, type ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ApiError } from '../api/api-error';
import type { AuthContextValue } from './auth-context';
import { AuthProvider } from './AuthProvider';
import { refreshAccessToken } from './refresh-session';
import { clearSession, getAccessToken, getSession, resetSession, setSession } from './token-store';
import { useAuth } from './useAuth';

const user = { id: 1, email: 'a@example.com', displayName: 'A' };
const authResult = { accessToken: 'tok-1', tokenType: 'Bearer' as const, expiresIn: 900, user };

type Handler = () => Response | Promise<Response>;

function json(status: number, body: unknown): Handler {
  return () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
}
const refreshInvalid = json(401, {
  error: { code: 'REFRESH_TOKEN_INVALID', message: 'm', details: [] },
});

function stubRoutes(routes: Record<string, Handler>) {
  const fn = vi.fn(async (input: string | URL, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname.replace('/api/v1', '')}`;
    const handler = routes[key];
    if (!handler) throw new Error(`예상하지 못한 요청: ${key}`);
    return handler();
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

let auth: AuthContextValue;
function Capture() {
  const value = useAuth();
  useEffect(() => {
    auth = value;
  });
  return (
    <p>
      {value.session.status}/{String(value.session.expired)}
    </p>
  );
}

function renderWith(ui: ReactNode, client = new QueryClient()) {
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>{ui}</AuthProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => resetSession());
afterEach(() => {
  cleanup();
  resetSession();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('SC-02 복원 중에는 전체 화면 스피너만 보이고 자식은 렌더되지 않는다', async () => {
  const gate = deferred<void>();
  stubRoutes({
    'POST /auth/refresh': async () => {
      await gate.promise;
      return refreshInvalid();
    },
  });
  renderWith(<p>자식 화면</p>);
  expect(screen.getByRole('status')).toBeTruthy();
  expect(screen.queryByText('자식 화면')).toBeNull();
  gate.resolve();
  await screen.findByText('자식 화면');
});

test('SC-02 A1 복원이 끝나기 전에 로그인 화면이 한 번도 렌더되지 않는다', async () => {
  const gate = deferred<void>();
  stubRoutes({
    'POST /auth/refresh': async () => {
      await gate.promise;
      return json(200, authResult)();
    },
  });
  const rendered: string[] = [];
  function LoginProbe() {
    rendered.push('login');
    return <h1>로그인</h1>;
  }
  renderWith(<LoginProbe />);
  await act(async () => {
    await Promise.resolve();
  });
  expect(rendered).toHaveLength(0);
  expect(screen.queryByRole('heading', { name: '로그인' })).toBeNull();
  gate.resolve();
  await screen.findByRole('heading', { name: '로그인' });
});

test('SC-02 복원에 성공하면 자식이 렌더되고 스피너가 사라진다', async () => {
  stubRoutes({ 'POST /auth/refresh': json(200, authResult) });
  renderWith(<Capture />);
  await screen.findByText('authenticated/false');
  expect(screen.queryByRole('status')).toBeNull();
});

test('SC-02 복원에 실패하면 자식이 미인증 상태로 렌더되고 만료 배너 조건은 없다', async () => {
  stubRoutes({ 'POST /auth/refresh': refreshInvalid });
  renderWith(<Capture />);
  await screen.findByText('unauthenticated/false');
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('FE02-A1 인증된 뒤 갱신에 실패하면 expired가 true가 된다', async () => {
  stubRoutes({ 'POST /auth/refresh': refreshInvalid });
  setSession(authResult);
  renderWith(<Capture />);
  await screen.findByText('authenticated/false');
  await act(async () => {
    await refreshAccessToken().catch(() => undefined);
  });
  await screen.findByText('unauthenticated/true');
});

test('FR-03 login은 세션을 저장한다', async () => {
  stubRoutes({
    'POST /auth/refresh': refreshInvalid,
    'POST /auth/login': json(200, authResult),
  });
  renderWith(<Capture />);
  await screen.findByText('unauthenticated/false');
  await act(async () => {
    await auth.login({ email: 'a@example.com', password: 'pw-1' });
  });
  expect(getSession().status).toBe('authenticated');
  expect(getAccessToken()).toBe('tok-1');
  await screen.findByText('authenticated/false');
});

test('FR-03 signUp은 세션을 저장한다', async () => {
  stubRoutes({
    'POST /auth/refresh': refreshInvalid,
    'POST /auth/signup': json(201, authResult),
  });
  renderWith(<Capture />);
  await screen.findByText('unauthenticated/false');
  await act(async () => {
    await auth.signUp({ email: 'a@example.com', password: 'pw-1', displayName: 'A' });
  });
  expect(getSession().status).toBe('authenticated');
});

test('FR-03 login이 실패하면 ApiError를 전파하고 세션은 그대로이다', async () => {
  stubRoutes({
    'POST /auth/refresh': refreshInvalid,
    'POST /auth/login': json(401, {
      error: { code: 'INVALID_CREDENTIALS', message: 'm', details: [] },
    }),
  });
  renderWith(<Capture />);
  await screen.findByText('unauthenticated/false');
  const error = await auth
    .login({ email: 'a@example.com', password: 'x' })
    .catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect((error as ApiError).code).toBe('INVALID_CREDENTIALS');
  expect(getSession().status).toBe('unauthenticated');
});

test('FR-03 logout은 서버 호출이 실패해도 세션을 비우고 expired는 false이다', async () => {
  stubRoutes({
    'POST /auth/logout': json(500, {
      error: { code: 'INTERNAL_ERROR', message: 'm', details: [] },
    }),
  });
  setSession(authResult);
  renderWith(<Capture />);
  await screen.findByText('authenticated/false');
  await act(async () => {
    await auth.logout();
  });
  expect(getSession()).toEqual({ status: 'unauthenticated', user: null, expired: false });
  expect(getAccessToken()).toBeNull();
});

test('FR-03 logout은 네트워크 오류가 나도 reject하지 않는다', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
  setSession(authResult);
  renderWith(<Capture />);
  await screen.findByText('authenticated/false');
  await act(async () => {
    await expect(auth.logout()).resolves.toBeUndefined();
  });
  expect(getSession().status).toBe('unauthenticated');
});

test('A10 로그아웃되면 쿼리 캐시를 비운다', async () => {
  const client = new QueryClient();
  client.setQueryData(['schedules'], [1, 2, 3]);
  setSession(authResult);
  renderWith(<Capture />, client);
  await screen.findByText('authenticated/false');
  expect(client.getQueryData(['schedules'])).toEqual([1, 2, 3]);
  act(() => clearSession('expired'));
  await waitFor(() => expect(client.getQueryData(['schedules'])).toBeUndefined());
});

test('FE-02 useAuth는 AuthProvider 밖에서 오류를 던진다', () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  expect(() => render(<Capture />)).toThrow('AuthProvider 안에서만 쓸 수 있습니다.');
});
