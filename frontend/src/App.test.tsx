import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import App from './App';
import { AuthProvider } from './auth/AuthProvider';
import { clearSession, resetSession, setSession } from './auth/token-store';
import { stubApi } from './test-support/api-stub';

function renderApp(entry = '/') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  resetSession();
  stubApi();
});
afterEach(() => {
  cleanup();
  resetSession();
  vi.unstubAllGlobals();
});

test('FE-09 W-06 인증된 상태에서 / 는 시작 화면(캘린더)을 보여 준다', async () => {
  setSession({
    accessToken: 'tok-1',
    tokenType: 'Bearer',
    expiresIn: 900,
    user: { id: 1, email: 'a@example.com', displayName: 'A' },
  });
  renderApp();
  expect(await screen.findByRole('heading', { level: 1, name: '캘린더' })).toBeTruthy();
});

test('FE-02 미인증이면 / 에서 로그인 화면으로 이동한다', () => {
  clearSession('logout');
  renderApp();
  expect(screen.getByRole('heading', { level: 1, name: '로그인' })).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'MyCalendar' })).toBeNull();
});

test('FE-02 알 수 없는 경로는 / 로 보낸다', async () => {
  setSession({
    accessToken: 'tok-1',
    tokenType: 'Bearer',
    expiresIn: 900,
    user: { id: 1, email: 'a@example.com', displayName: 'A' },
  });
  renderApp('/nope');
  expect(await screen.findByRole('heading', { level: 1, name: '캘린더' })).toBeTruthy();
});
