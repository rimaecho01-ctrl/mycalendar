import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import App from './App';
import { AuthProvider } from './auth/AuthProvider';
import { clearSession, getAccessToken, resetSession, setSession } from './auth/token-store';
import { logger } from './lib/logger';

const userA = { id: 1, email: 'a@example.com', displayName: 'A' };
const userB = { id: 2, email: 'b@example.com', displayName: 'B' };
const resultFor = (user: typeof userA) => ({
  accessToken: `tok-${user.id}`,
  tokenType: 'Bearer' as const,
  expiresIn: 900,
  user,
});
const authResult = resultFor(userA);

type Handler = () => Promise<Response>;
const json =
  (status: number, body?: unknown): Handler =>
  () =>
    Promise.resolve(
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
const items = (n: number) =>
  json(200, { items: Array.from({ length: n }, (_, i) => ({ id: i + 1 })) });
const keyOf = (input: unknown, init?: RequestInit) =>
  `${init?.method ?? 'GET'} ${new URL(String(input)).pathname.replace('/api/v1', '')}`;

let handlers: Record<string, Handler> = {};
let fetchFn: ReturnType<typeof vi.fn<typeof fetch>>;
function stubApi(extra: Record<string, Handler> = {}) {
  handlers = {
    'GET /share-requests': items(0),
    'POST /auth/logout': json(204),
    'POST /auth/login': json(200, authResult),
    ...extra,
  };
  fetchFn = vi.fn<typeof fetch>((input, init) =>
    (
      handlers[keyOf(input, init)] ??
      json(404, { error: { code: 'NOT_FOUND', message: 'x', details: [] } })
    )(),
  );
  vi.stubGlobal('fetch', fetchFn);
}
const callCount = (key: string) =>
  fetchFn.mock.calls.filter(([input, init]) => keyOf(input, init) === key).length;

function LocationProbe() {
  const { pathname, search, state } = useLocation();
  return (
    <>
      <p data-testid="loc">{`${pathname}${search}`}</p>
      <p data-testid="state">{JSON.stringify(state)}</p>
    </>
  );
}
function renderApp(entry = '/') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </QueryClientProvider>
      <LocationProbe />
    </MemoryRouter>,
  );
}

const loc = () => screen.getByTestId('loc').textContent;
const h1 = (name: string) => screen.findByRole('heading', { level: 1, name });
const mainNav = () => screen.getByRole('navigation', { name: '주 메뉴' });
const navLink = (name: string | RegExp) => within(mainNav()).getByRole('link', { name });
const trigger = (name = 'A') => screen.getByRole('button', { name });
function logOut(name = 'A') {
  fireEvent.click(trigger(name));
  fireEvent.click(screen.getByRole('button', { name: '로그아웃' }));
}
function logIn() {
  fireEvent.change(screen.getByLabelText('이메일'), { target: { value: 'a@example.com' } });
  fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'Pw-12345!' } });
  fireEvent.click(screen.getByRole('button', { name: '로그인' }));
}

beforeEach(() => {
  resetSession();
  setSession(authResult);
  stubApi();
});
afterEach(() => {
  cleanup();
  resetSession();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('FE-09 W-06 인증 상태의 / 는 캘린더(시작 화면)로 보낸다', async () => {
  renderApp('/');
  await waitFor(() => expect(loc()).toBe('/calendar'));
  expect(navLink('캘린더').getAttribute('aria-current')).toBe('page');
});

test('FE-04 라우트 표: 각 경로가 제 화면을 연다', async () => {
  const cases: { path: string; title: string; nav: string; pathname: string; extra?: string }[] = [
    {
      path: '/calendar',
      title: '캘린더',
      nav: '캘린더',
      pathname: '/calendar',
    },
    { path: '/schedules', title: '일정 목록', nav: '일정 목록', pathname: '/schedules' },
    { path: '/categories', title: '카테고리 관리', nav: '카테고리', pathname: '/categories' },
    {
      path: '/shares',
      title: '공유',
      nav: '공유',
      pathname: '/shares/received',
      extra: '받은 요청',
    },
    {
      path: '/shares/sent',
      title: '공유',
      nav: '공유',
      pathname: '/shares/sent',
      extra: '보낸 요청',
    },
    {
      path: '/shares/manage',
      title: '공유',
      nav: '공유',
      pathname: '/shares/manage',
      extra: '공유 관리',
    },
  ];
  for (const c of cases) {
    const view = renderApp(c.path);
    await h1(c.title);
    expect(loc(), c.path).toBe(c.pathname);
    expect(navLink(c.nav).getAttribute('aria-current'), c.path).toBe('page');
    if (c.extra?.endsWith('.')) expect(screen.getByText(c.extra)).toBeTruthy();
    else if (c.extra) {
      const tabs = screen.getByRole('navigation', { name: '공유 하위 메뉴' });
      expect(within(tabs).getByRole('link', { name: c.extra }).getAttribute('aria-current')).toBe(
        'page',
      );
    }
    view.unmount();
  }
});

test('FE-04 공유 화면의 탭은 링크 3개이고 클릭하면 이동한다', async () => {
  renderApp('/shares');
  await h1('공유');
  const tabs = screen.getByRole('navigation', { name: '공유 하위 메뉴' });
  expect(
    within(tabs)
      .getAllByRole('link')
      .map((l) => l.textContent),
  ).toEqual(['받은 요청', '보낸 요청', '공유 관리']);
  fireEvent.click(within(tabs).getByRole('link', { name: '보낸 요청' }));
  expect(loc()).toBe('/shares/sent');
  // FE-10: 자리표시자 문구 대신 보낸 요청 화면의 빈 상태(기본 스텁은 빈 목록)를 확인한다.
  expect(await screen.findByText('보낸 공유 요청이 없습니다.')).toBeTruthy();
  expect(navLink(/^공유/).getAttribute('aria-current')).toBe('page');
});

test('FE-04 알 수 없는 경로는 시작 화면으로 보낸다', async () => {
  renderApp('/nope');
  await waitFor(() => expect(loc()).toBe('/calendar'));
});

test('FE-04 보호 화면은 모두 셸 안에서 열리고 로그인·가입에는 셸이 없다', async () => {
  for (const path of ['/calendar', '/schedules', '/categories', '/shares/received']) {
    const view = renderApp(path);
    // PageHeader 의 <header> 도 dom-testing-library 에서는 banner 로 잡히므로 복수 조회
    expect((await screen.findAllByRole('banner')).length).toBeGreaterThan(0);
    expect(screen.getByRole('main'), path).toBeTruthy();
    expect(mainNav(), path).toBeTruthy();
    view.unmount();
  }
  clearSession('logout');
  for (const path of ['/login', '/signup']) {
    const view = renderApp(path);
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('navigation', { name: '주 메뉴' }), path).toBeNull();
    expect(screen.queryByRole('button', { name: '+ 일정 등록' }), path).toBeNull();
    view.unmount();
  }
});

test('A9 / FR-03 미인증으로 셸 안 경로에 들어가면 로그인 후 그 경로로 돌아온다', async () => {
  clearSession('logout');
  renderApp('/categories?x=1');
  await h1('로그인');
  expect(loc()).toBe('/login');
  logIn();
  await h1('카테고리 관리');
  expect(loc()).toBe('/categories?x=1');
});

test('FE-04 로그아웃하면 로그인 화면으로 가고 보호 화면이 사라진다', async () => {
  const view = renderApp('/categories');
  await h1('카테고리 관리');
  logOut();
  await h1('로그인');
  expect(loc()).toBe('/login');
  expect(screen.queryByRole('heading', { name: '카테고리 관리' })).toBeNull();
  expect(screen.queryByRole('navigation', { name: '주 메뉴' })).toBeNull();
  view.unmount();
  // 같은 경로로 다시 들어와도(뒤로 가기 등) 세션이 비어 있어 로그인 화면이다.
  renderApp('/categories');
  await h1('로그인');
  expect(loc()).toBe('/login');
});

test('FE-04 로그아웃 뒤에는 직전 경로(from)가 남지 않는다', async () => {
  renderApp('/categories');
  await h1('카테고리 관리');
  logOut();
  await h1('로그인');
  expect(screen.getByTestId('state').textContent).toBe('null');
  handlers['POST /auth/login'] = json(200, resultFor(userB));
  logIn();
  await waitFor(() => expect(loc()).toBe('/calendar'));
});

test('FE-04 만료로 인한 /login 이동은 from 을 유지한다', async () => {
  renderApp('/categories');
  await h1('카테고리 관리');
  act(() => clearSession('expired'));
  await h1('로그인');
  expect(JSON.parse(screen.getByTestId('state').textContent ?? '').from).toBe('/categories');
  expect(screen.getAllByRole('alert').length).toBe(1);
  logIn();
  await h1('카테고리 관리');
  expect(loc()).toBe('/categories');
});

test('FE-04 로그아웃 뒤 새로고침해도 세션이 복원되지 않는다', async () => {
  const first = renderApp('/categories');
  await h1('카테고리 관리');
  logOut();
  await h1('로그인');
  expect(callCount('POST /auth/logout')).toBe(1);

  // 새로고침 = 메모리 초기화(restoring) + 처음부터 다시 렌더
  first.unmount();
  resetSession();
  handlers['POST /auth/refresh'] = json(401, {
    error: { code: 'REFRESH_TOKEN_INVALID', message: 'x', details: [] },
  });
  const before = callCount('GET /share-requests');
  renderApp('/categories');
  await h1('로그인');
  expect(callCount('POST /auth/refresh')).toBeGreaterThan(0);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(getAccessToken()).toBeNull();
  expect(callCount('GET /share-requests')).toBe(before);
});

test('FE-04 로그아웃하면 쿼리 캐시를 비워 다음 사용자에게 이전 배지가 남지 않는다', async () => {
  handlers['GET /share-requests'] = items(2);
  // 일정 목록 화면은 승인 소유자의 owner 필드를 읽으므로 최소 필드 스텁(id 만)이 맞지 않는 카테고리 화면에서 확인한다.
  renderApp('/categories');
  await h1('카테고리 관리');
  await waitFor(() => expect(within(navLink(/^공유/)).getByText('2')).toBeTruthy());
  expect(callCount('GET /share-requests')).toBe(1);

  logOut();
  await h1('로그인');
  handlers['GET /share-requests'] = items(1);
  handlers['POST /auth/login'] = json(200, resultFor(userB));
  logIn();
  await waitFor(() => expect(within(navLink(/^공유/)).getByText('1')).toBeTruthy());
  expect(within(navLink(/^공유/)).queryByText('2')).toBeNull();
  // 새 사용자의 시작 화면(캘린더)도 소유자 후보로 같은 목록을 쓰므로 정확한 횟수가 아니라 재조회 여부만 본다.
  expect(callCount('GET /share-requests')).toBeGreaterThan(1);
});

test('FE-04 로그 가드: 로그아웃 시 info 로그에 이메일·토큰을 남기지 않는다', async () => {
  const info = vi.spyOn(logger, 'info').mockImplementation(() => {});
  renderApp('/categories');
  await h1('카테고리 관리');
  logOut();
  await h1('로그인');
  const logged = JSON.stringify(info.mock.calls);
  expect(logged).toContain('로그아웃을 요청합니다.');
  expect(logged).not.toContain('a@example.com');
  expect(logged).not.toContain('tok-1');
});
