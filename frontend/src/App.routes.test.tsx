import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';
import App from './App';
import { AuthProvider } from './auth/AuthProvider';
import { clearSession, resetSession } from './auth/token-store';
import { ROUTES, START_REDIRECT } from './routes';

beforeEach(() => {
  resetSession();
  clearSession('logout');
});
afterEach(() => {
  cleanup();
  resetSession();
});

test('FE-03 로그아웃 상태에서 /signup 은 회원가입 화면을 보여 준다', () => {
  render(
    <MemoryRouter initialEntries={['/signup']}>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
  expect(screen.getByRole('heading', { level: 1, name: '회원가입' })).toBeTruthy();
});

test('FE-09 W-06 시작 화면은 캘린더다', () => {
  expect(START_REDIRECT).toBe(ROUTES.calendar);
  expect(START_REDIRECT).toBe('/calendar');
});

test('FE-09 W-06 로그아웃 상태의 / 는 로그인으로 가고 캘린더로 직행하지 않는다', async () => {
  function Where() {
    return <p data-testid="loc">{useLocation().pathname}</p>;
  }
  render(
    <MemoryRouter initialEntries={['/']}>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </QueryClientProvider>
      <Where />
    </MemoryRouter>,
  );
  expect(await screen.findByRole('heading', { level: 1, name: '로그인' })).toBeTruthy();
  expect(screen.getByTestId('loc').textContent).toBe('/login');
});
