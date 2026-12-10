import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { SESSION_EXPIRED_MESSAGE } from '../components/SessionExpiredBanner';
import LoginPage from '../features/auth/LoginPage';
import { AuthProvider } from './AuthProvider';
import RequireAuth from './RequireAuth';
import { clearSession, resetSession, setSession } from './token-store';

const authResult = {
  accessToken: 'tok-1',
  tokenType: 'Bearer' as const,
  expiresIn: 900,
  user: { id: 1, email: 'a@example.com', displayName: 'A' },
};

function Where({ label }: { label: string }) {
  const { pathname, search } = useLocation();
  return (
    <p>
      {label}:{pathname}
      {search}
    </p>
  );
}

function FromProbe() {
  const state = useLocation().state as { from?: string } | null;
  return <p>from={state?.from}</p>;
}

function renderAt(entry: string, loginElement = <LoginPage />) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={loginElement} />
            <Route element={<RequireAuth />}>
              <Route path="/" element={<Where label="home" />} />
              <Route path="/schedules" element={<Where label="schedules" />} />
            </Route>
          </Routes>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => resetSession());
afterEach(() => {
  cleanup();
  resetSession();
});

test('FR-03 미인증이면 /login으로 보낸다', () => {
  clearSession('logout');
  renderAt('/schedules');
  expect(screen.getByRole('heading', { level: 1, name: '로그인' })).toBeTruthy();
  expect(screen.queryByText(/^schedules:/)).toBeNull();
});

test('A9 /login으로 보낼 때 원래 경로를 state.from에 담는다', () => {
  clearSession('logout');
  renderAt('/schedules?x=1', <FromProbe />);
  expect(screen.getByText('from=/schedules?x=1')).toBeTruthy();
});

test('FR-03 인증되어 있으면 자식 라우트를 보여 준다', () => {
  setSession(authResult);
  renderAt('/schedules');
  expect(screen.getByText('schedules:/schedules')).toBeTruthy();
});

test('F-02 만료로 로그아웃되면 /login에서 만료 배너를 보여 준다', () => {
  setSession(authResult);
  renderAt('/schedules');
  expect(screen.getByText('schedules:/schedules')).toBeTruthy();
  act(() => clearSession('expired'));
  expect(screen.getByRole('heading', { level: 1, name: '로그인' })).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain(SESSION_EXPIRED_MESSAGE);
});

test('F-02 일반 로그아웃에서는 만료 배너가 없다', () => {
  setSession(authResult);
  renderAt('/schedules');
  act(() => clearSession('logout'));
  expect(screen.getByRole('heading', { level: 1, name: '로그인' })).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('A9 로그인하면 원래 경로로 돌아간다', () => {
  clearSession('logout');
  renderAt('/schedules?x=1');
  expect(screen.getByRole('heading', { level: 1, name: '로그인' })).toBeTruthy();
  act(() => setSession(authResult));
  expect(screen.getByText('schedules:/schedules?x=1')).toBeTruthy();
});
