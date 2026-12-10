import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthProvider';
import { getSession, resetSession, setSession } from '../auth/token-store';
import LoginPage from '../features/auth/LoginPage';
import { logger } from '../lib/logger';
import AppShell from './AppShell';

const user = { id: 1, email: 'a@example.com', displayName: 'A' };
const authResult = { accessToken: 'tok-1', tokenType: 'Bearer' as const, expiresIn: 900, user };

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
const items = (n: number, status = 'REQUESTED') =>
  json(200, { items: Array.from({ length: n }, (_, i) => ({ id: i + 1, status })) });

function stubApi(handlers: Record<string, Handler> = {}) {
  const all: Record<string, Handler> = {
    'GET /share-requests': items(0),
    'POST /auth/logout': json(204),
    ...handlers,
  };
  const fn = vi.fn<typeof fetch>((input, init) => {
    const url = new URL(String(input));
    const key = `${init?.method ?? 'GET'} ${url.pathname.replace('/api/v1', '')}`;
    return (all[key] ?? json(404, { error: { code: 'NOT_FOUND', message: 'x', details: [] } }))();
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
const callsTo = (fn: ReturnType<typeof stubApi>, key: string) =>
  fn.mock.calls.filter(([input, init]) => {
    const url = new URL(String(input));
    return `${init?.method ?? 'GET'} ${url.pathname.replace('/api/v1', '')}` === key;
  });

function renderShell() {
  return render(
    <MemoryRouter initialEntries={['/schedules']}>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<AppShell />}>
              <Route path="/schedules" element={<p>content</p>} />
            </Route>
          </Routes>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  resetSession();
  setSession(authResult);
});
afterEach(() => {
  cleanup();
  resetSession();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const trigger = () => screen.getByRole('button', { name: 'A' });
const shareLink = () =>
  within(screen.getByRole('navigation', { name: '주 메뉴' })).getByRole('link', { name: /^공유/ });
const loginHeading = () => screen.findByRole('heading', { level: 1, name: '로그인' });

test('SCR-03 셸은 헤더·내비·본문 랜드마크를 가진다', () => {
  stubApi();
  renderShell();
  expect(screen.getByRole('banner')).toBeTruthy();
  expect(screen.getByRole('navigation', { name: '주 메뉴' })).toBeTruthy();
  const mains = screen.getAllByRole('main');
  expect(mains.length).toBe(1);
  expect(within(mains[0]).getByText('content')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'MyCalendar' }).getAttribute('href')).toBe('/');
  expect(screen.queryByRole('heading', { name: 'MyCalendar' })).toBeNull();
});

test('SCR-03 헤더에 [+ 일정 등록]과 사용자 메뉴가 있고 사용자 이름이 보인다', () => {
  stubApi();
  renderShell();
  expect(screen.getByRole('button', { name: '+ 일정 등록' })).toBeTruthy();
  expect(trigger()).toBeTruthy();
});

test('FE-06 SCR-03 헤더 [+ 일정 등록]과 모바일 FAB 은 일정 등록 모달을 연다', async () => {
  stubApi();
  renderShell();
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '+ 일정 등록' }));
  expect(await screen.findByRole('dialog', { name: '일정 등록' })).toBeTruthy();
  cleanup();
  renderShell();
  fireEvent.click(screen.getByRole('button', { name: '일정 등록' }));
  expect(await screen.findByRole('dialog', { name: '일정 등록' })).toBeTruthy();
  expect(screen.queryByText('일정 등록은 아직 준비 중입니다.')).toBeNull();
});

test('SCR-03 사용자 메뉴는 열고 닫을 수 있다', () => {
  stubApi();
  renderShell();
  const logout = () => screen.queryByRole('button', { name: '로그아웃' });
  expect(logout()).toBeNull();
  fireEvent.click(trigger());
  expect(trigger().getAttribute('aria-expanded')).toBe('true');
  expect(logout()).toBeTruthy();
  fireEvent.click(trigger());
  expect(trigger().getAttribute('aria-expanded')).toBe('false');
  expect(logout()).toBeNull();

  fireEvent.click(trigger());
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(logout()).toBeNull();
  expect(document.activeElement).toBe(trigger());

  fireEvent.click(trigger());
  fireEvent.mouseDown(screen.getByText('content'));
  expect(logout()).toBeNull();
});

test('W-08 받은 요청 중 요청됨 건수를 공유 배지로 보여 준다', async () => {
  const fn = stubApi({ 'GET /share-requests': items(2) });
  renderShell();
  await waitFor(() => expect(within(shareLink()).getByText('2')).toBeTruthy());
  const url = new URL(String(callsTo(fn, 'GET /share-requests')[0][0]));
  expect(url.pathname).toBe('/api/v1/share-requests');
  expect(url.searchParams.get('role')).toBe('owner');
  expect(url.searchParams.getAll('status')).toContain('REQUESTED');
});

test('W-08 0건이면 배지를 숨긴다', async () => {
  const fn = stubApi({ 'GET /share-requests': items(0) });
  renderShell();
  await waitFor(() => expect(callsTo(fn, 'GET /share-requests').length).toBe(1));
  await act(async () => {});
  expect(shareLink().textContent).not.toMatch(/\d/);
});

test('W-08 조회가 실패하면 배지를 숨기고 경고 로그만 남긴다', async () => {
  const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
  for (const handler of [
    json(500, { error: { code: 'INTERNAL_ERROR', message: '서버 문구', details: [] } }),
    () => Promise.reject(new TypeError('network')),
  ]) {
    warn.mockClear();
    stubApi({ 'GET /share-requests': handler });
    const view = renderShell();
    await waitFor(() => expect(warn).toHaveBeenCalled());
    expect(shareLink().textContent).not.toMatch(/\d/);
    expect(screen.getByRole('main')).toBeTruthy();
    expect(screen.getByText('content')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).not.toContain('tok-1');
    expect(logged).not.toContain('a@example.com');
    view.unmount();
  }
});

test('W-08 배지 건수는 서버가 거른 items 길이다', async () => {
  stubApi({
    'GET /share-requests': json(200, {
      items: [{ status: 'REQUESTED' }, { status: 'APPROVED' }, { status: 'REJECTED' }],
    }),
  });
  renderShell();
  await waitFor(() => expect(within(shareLink()).getByText('3')).toBeTruthy());
});

test('FE-04 사용자 메뉴의 로그아웃은 서버에 폐기를 요청하고 로그인 화면으로 간다', async () => {
  const fn = stubApi();
  renderShell();
  fireEvent.click(trigger());
  fireEvent.click(screen.getByRole('button', { name: '로그아웃' }));
  await loginHeading();
  const [call] = callsTo(fn, 'POST /auth/logout');
  expect(call).toBeTruthy();
  expect(call[1]?.credentials).toBe('include');
  expect(getSession().status).toBe('unauthenticated');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('banner')).toBeNull();
  expect(screen.queryByRole('navigation', { name: '주 메뉴' })).toBeNull();
  expect(screen.queryByRole('button', { name: '+ 일정 등록' })).toBeNull();
});

test('FE-04 로그아웃 서버 호출이 실패해도 로그인 화면으로 간다', async () => {
  vi.spyOn(logger, 'warn').mockImplementation(() => {});
  stubApi({
    'POST /auth/logout': json(500, {
      error: { code: 'INTERNAL_ERROR', message: 'x', details: [] },
    }),
  });
  renderShell();
  fireEvent.click(trigger());
  fireEvent.click(screen.getByRole('button', { name: '로그아웃' }));
  await loginHeading();
  expect(getSession().status).toBe('unauthenticated');
});

test('FE-04 로그아웃 중에는 버튼이 비활성이고 한 번만 호출된다', async () => {
  let release!: (r: Response) => void;
  const pending = new Promise<Response>((res) => {
    release = res;
  });
  const fn = stubApi({ 'POST /auth/logout': () => pending });
  renderShell();
  fireEvent.click(trigger());
  const button = screen.getByRole('button', { name: '로그아웃' }) as HTMLButtonElement;
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(button.disabled).toBe(true));
  expect(callsTo(fn, 'POST /auth/logout').length).toBe(1);
  await act(async () => release(new Response(null, { status: 204 })));
  await loginHeading();
  expect(callsTo(fn, 'POST /auth/logout').length).toBe(1);
});
