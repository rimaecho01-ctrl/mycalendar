import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { AuthProvider } from '../../auth/AuthProvider';
import RequireAuth from '../../auth/RequireAuth';
import { clearSession, getSession, resetSession, setSession } from '../../auth/token-store';
import { SESSION_EXPIRED_MESSAGE } from '../../components/SessionExpiredBanner';
import LoginPage from './LoginPage';
import SignUpPage from './SignUpPage';

const user = { id: 1, email: 'a@example.com', displayName: 'A' };
const authResult = { accessToken: 'tok-1', tokenType: 'Bearer' as const, expiresIn: 900, user };

const CREDENTIALS = '이메일 또는 비밀번호가 올바르지 않습니다.';
const LOCKED = '로그인 시도가 5회 실패했습니다. 5분 뒤에 다시 시도해 주세요.';
const GENERIC = '일시적인 오류가 발생했습니다.';
const EMAIL_REQUIRED = '이메일을 입력해 주세요.';
const PASSWORD_REQUIRED = '비밀번호를 입력해 주세요.';
const EMAIL_FORMAT = '올바른 이메일 형식이 아닙니다.';

type Reply = () => Promise<Response>;

function reply(status: number, body?: unknown, headers: Record<string, string> = {}): Reply {
  return () =>
    Promise.resolve(
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json', ...headers },
      }),
    );
}
function fail(status: number, code: string, details: unknown[] = [], headers = {}): Reply {
  return reply(status, { error: { code, message: '서버 문구', details } }, headers);
}
const ok = reply(200, authResult);
const bad = () => fail(401, 'INVALID_CREDENTIALS');

// 응답을 호출 순서대로 쓰고, 목록이 끝나면 마지막 응답을 반복한다.
function stubFetch(...replies: Reply[]) {
  const fn = vi.fn<typeof fetch>();
  fn.mockImplementation(() => replies[Math.min(fn.mock.calls.length - 1, replies.length - 1)]());
  vi.stubGlobal('fetch', fn);
  return fn;
}
function bodyOf(fn: ReturnType<typeof stubFetch>, index = 0) {
  return JSON.parse(String(fn.mock.calls[index][1]?.body));
}
function deferred() {
  let release!: (r: Response) => void;
  const promise = new Promise<Response>((res) => {
    release = res;
  });
  return { promise, release };
}

function Where({ label }: { label: string }) {
  const { pathname, search } = useLocation();
  return (
    <p>
      {label}:{pathname}
      {search}
    </p>
  );
}

function renderAt(entry: Parameters<typeof MemoryRouter>[0]['initialEntries'] = ['/login']) {
  return render(
    <MemoryRouter initialEntries={entry}>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignUpPage />} />
            <Route path="/" element={<p>home</p>} />
            <Route element={<RequireAuth />}>
              <Route path="/schedules" element={<Where label="schedules" />} />
            </Route>
          </Routes>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

const emailInput = () => screen.getByLabelText('이메일') as HTMLInputElement;
const passwordInput = () => screen.getByLabelText('비밀번호') as HTMLInputElement;
const submitButton = () => screen.getByRole('button', { name: '로그인' }) as HTMLButtonElement;
function fill(email: string, password: string) {
  fireEvent.change(emailInput(), { target: { value: email } });
  fireEvent.change(passwordInput(), { target: { value: password } });
}
function submit() {
  fireEvent.click(submitButton());
}
// 문구가 입력 아래(같은 필드 래퍼 안)에 있고 aria-describedby 로 연결되어 있는지 확인한다.
function expectErrorBelow(input: HTMLElement, text: string) {
  const message = screen.getByText(text);
  expect(input.getAttribute('aria-invalid')).toBe('true');
  expect((input.getAttribute('aria-describedby') ?? '').split(' ')).toContain(message.id);
  expect(message.closest('div')?.contains(input)).toBe(true);
}
async function settle(fn: ReturnType<typeof stubFetch>, calls: number) {
  await waitFor(() => {
    expect(fn).toHaveBeenCalledTimes(calls);
    expect(submitButton().getAttribute('aria-busy')).not.toBe('true');
  });
}
async function flush() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  resetSession();
  clearSession('logout');
});
afterEach(() => {
  cleanup();
  resetSession();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test('FE-03 로그인 화면은 제목·필드·보기 버튼·회원가입 링크를 보여 준다', () => {
  renderAt();
  expect(screen.getByRole('heading', { level: 1, name: '로그인' })).toBeTruthy();
  expect(screen.getByText('MyCalendar')).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'MyCalendar' })).toBeNull();
  expect(emailInput()).toBeTruthy();
  expect(passwordInput()).toBeTruthy();
  expect(screen.getByRole('button', { name: '보기' })).toBeTruthy();
  expect(submitButton()).toBeTruthy();
  expect(screen.getByRole('link', { name: '회원가입' }).getAttribute('href')).toBe('/signup');
  expect(screen.queryByRole('alert')).toBeNull();
});

test('SCR-01 빈 값이면 필드 아래 문구가 나오고 요청하지 않는다', () => {
  const fn = stubFetch(ok);
  renderAt();
  submit();
  expectErrorBelow(emailInput(), EMAIL_REQUIRED);
  expectErrorBelow(passwordInput(), PASSWORD_REQUIRED);
  expect(fn).toHaveBeenCalledTimes(0);
  expect(document.activeElement).toBe(emailInput());
});

test('SCR-01 이메일만 입력하면 비밀번호 입력으로 포커스가 간다', () => {
  const fn = stubFetch(ok);
  renderAt();
  fireEvent.change(emailInput(), { target: { value: 'a@example.com' } });
  submit();
  expectErrorBelow(passwordInput(), PASSWORD_REQUIRED);
  expect(document.activeElement).toBe(passwordInput());
  expect(fn).toHaveBeenCalledTimes(0);
});

test('F-08 이메일을 공백 제거·소문자로 정규화해 전송한다', async () => {
  const fn = stubFetch(bad());
  renderAt();
  fill('  User@Example.COM ', 'Pw-12345!');
  submit();
  await settle(fn, 1);
  expect(String(fn.mock.calls[0][0]).endsWith('/api/v1/auth/login')).toBe(true);
  expect(bodyOf(fn)).toEqual({ email: 'user@example.com', password: 'Pw-12345!' });
});

test('FE-03 비밀번호 보기 버튼은 입력 종류를 바꾼다', () => {
  const fn = stubFetch(ok);
  renderAt();
  fill('a@example.com', 'secret-1');
  expect(passwordInput().type).toBe('password');
  fireEvent.click(screen.getByRole('button', { name: '보기' }));
  expect(passwordInput().type).toBe('text');
  expect(passwordInput().value).toBe('secret-1');
  fireEvent.click(screen.getByRole('button', { name: '숨기기' }));
  expect(passwordInput().type).toBe('password');
  expect(screen.getByRole('button', { name: '보기' })).toBeTruthy();
  expect(fn).toHaveBeenCalledTimes(0);
});

test('FR-02 틀린 비밀번호는 일반 문구를 비밀번호 아래에 보여 준다', async () => {
  const fn = stubFetch(bad());
  renderAt();
  fill('a@example.com', 'wrong-pw');
  submit();
  await screen.findByText(CREDENTIALS);
  await settle(fn, 1);
  expectErrorBelow(passwordInput(), CREDENTIALS);
  expect(emailInput().value).toBe('a@example.com');
  expect(passwordInput().value).toBe('wrong-pw');
  expect(submitButton().disabled).toBe(false);
  await waitFor(() => expect(document.activeElement).toBe(passwordInput()));
  expect(screen.queryByRole('alert')).toBeNull();
});

test('FR-02 서버 문구는 어느 값이 틀렸는지 알리지 않는다', async () => {
  const fn = stubFetch(
    reply(401, {
      error: { code: 'INVALID_CREDENTIALS', message: '이메일이 없습니다', details: [] },
    }),
  );
  renderAt();
  fill('a@example.com', 'wrong-pw');
  submit();
  await screen.findByText(CREDENTIALS);
  await settle(fn, 1);
  expect(screen.queryByText(/이메일이|비밀번호가 틀/)).toBeNull();
});

test('F-11 5회 연속 실패하면 차단 문구가 나오고 버튼이 비활성화된다', async () => {
  const fn = stubFetch(bad());
  renderAt();
  fill('a@example.com', 'wrong-pw');
  for (let n = 1; n <= 4; n++) {
    submit();
    await settle(fn, n);
    await screen.findByText(CREDENTIALS);
    expect(submitButton().disabled).toBe(false);
  }
  submit();
  await screen.findByText(LOCKED);
  await settle(fn, 5);
  expect(screen.queryByText(CREDENTIALS)).toBeNull();
  expect(submitButton().disabled).toBe(true);
  fireEvent.click(submitButton());
  fireEvent.submit(submitButton().closest('form') as HTMLFormElement);
  expect(fn).toHaveBeenCalledTimes(5);
});

test('F-11 이메일을 바꾸면 실패 횟수를 다시 센다', async () => {
  const fn = stubFetch(bad());
  renderAt();
  fill('a@example.com', 'wrong-pw');
  for (let n = 1; n <= 4; n++) {
    submit();
    await settle(fn, n);
  }
  fireEvent.change(emailInput(), { target: { value: 'b@example.com' } });
  submit();
  await settle(fn, 5);
  await screen.findByText(CREDENTIALS);
  expect(screen.queryByText(LOCKED)).toBeNull();
  expect(submitButton().disabled).toBe(false);
});

test('F-11 서버가 429 LOGIN_LOCKED 를 주면 차단 문구와 비활성', async () => {
  const fn = stubFetch(
    fail(
      429,
      'LOGIN_LOCKED',
      [{ reason: 'LOGIN_LOCKED', lockedUntil: '2026-12-09T10:05:00+09:00' }],
      { 'Retry-After': '300' },
    ),
  );
  renderAt();
  fill('a@example.com', 'any-pw');
  submit();
  await screen.findByText(LOCKED);
  await settle(fn, 1);
  expect(submitButton().disabled).toBe(true);
  expect(emailInput().value).toBe('a@example.com');
  expect(passwordInput().value).toBe('any-pw');
});

test('F-11 차단은 lockedUntil 이 지나면 풀린다', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(new Date('2026-12-09T10:00:00+09:00'));
  stubFetch(
    fail(429, 'LOGIN_LOCKED', [
      { reason: 'LOGIN_LOCKED', lockedUntil: '2026-12-09T10:05:00+09:00' },
    ]),
  );
  renderAt();
  fill('a@example.com', 'any-pw');
  submit();
  await flush();
  expect(screen.getByText(LOCKED)).toBeTruthy();
  expect(submitButton().disabled).toBe(true);
  await advance(4 * 60_000);
  expect(submitButton().disabled).toBe(true);
  await advance(60_000);
  expect(submitButton().disabled).toBe(false);
  expect(screen.queryByText(LOCKED)).toBeNull();
});

test('F-11 lockedUntil 이 없거나 과거여도 5분 차단한다', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(new Date('2026-12-09T10:00:00+09:00'));
  stubFetch(fail(429, 'LOGIN_LOCKED', []));
  renderAt();
  fill('a@example.com', 'any-pw');
  submit();
  await flush();
  expect(submitButton().disabled).toBe(true);
  await advance(299_000);
  expect(submitButton().disabled).toBe(true);
  await advance(1_000);
  expect(submitButton().disabled).toBe(false);
});

test('FE-03 네트워크·서버 오류는 상단 배너로 알리고 입력값을 유지한다', async () => {
  const fn = vi.fn<typeof fetch>();
  fn.mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')));
  const second = deferred();
  fn.mockImplementationOnce(() => second.promise);
  vi.stubGlobal('fetch', fn);
  renderAt();
  fill('a@example.com', 'any-pw');
  submit();
  const banner = await screen.findByRole('alert');
  expect(banner.textContent).toBe(GENERIC);
  expect(emailInput().value).toBe('a@example.com');
  expect(passwordInput().value).toBe('any-pw');
  expect(emailInput().getAttribute('aria-invalid')).not.toBe('true');
  expect(passwordInput().getAttribute('aria-invalid')).not.toBe('true');
  await waitFor(() => expect(submitButton().disabled).toBe(false));
  submit();
  expect(screen.queryByRole('alert')).toBeNull();
  await act(async () => {
    await fail(500, 'INTERNAL_ERROR')().then(second.release);
  });
  expect((await screen.findByRole('alert')).textContent).toBe(GENERIC);
  expect(emailInput().value).toBe('a@example.com');
  expect(passwordInput().value).toBe('any-pw');
  expect(submitButton().disabled).toBe(false);
});

test('FE-03 서버가 400 VALIDATION_FAILED(email INVALID_FORMAT) 를 주면 이메일 아래에 형식 문구', async () => {
  const invalid = fail(400, 'VALIDATION_FAILED', [{ field: 'email', reason: 'INVALID_FORMAT' }]);
  const fn = stubFetch(bad(), bad(), bad(), invalid, bad());
  renderAt();
  fill('a@example.com', 'wrong-pw');
  for (let n = 1; n <= 3; n++) {
    submit();
    await settle(fn, n);
  }
  submit();
  await screen.findByText(EMAIL_FORMAT);
  await settle(fn, 4);
  expectErrorBelow(emailInput(), EMAIL_FORMAT);
  submit();
  await settle(fn, 5);
  await screen.findByText(CREDENTIALS);
  expect(screen.queryByText(LOCKED)).toBeNull();
  expect(submitButton().disabled).toBe(false);
});

test('FE-03 알 수 없는 400 은 배너로 처리한다', async () => {
  stubFetch(fail(400, 'VALIDATION_FAILED', [{ field: 'x', reason: 'UNKNOWN_FIELD' }]));
  renderAt();
  fill('a@example.com', 'any-pw');
  submit();
  expect((await screen.findByRole('alert')).textContent).toBe(GENERIC);
});

test('FE-03 처리 중에는 버튼이 비활성이고 중복 제출되지 않는다', async () => {
  const pending = deferred();
  const fn = vi.fn<typeof fetch>(() => pending.promise);
  vi.stubGlobal('fetch', fn);
  renderAt();
  fill('a@example.com', 'any-pw');
  submit();
  submit();
  fireEvent.submit(submitButton().closest('form') as HTMLFormElement);
  expect(fn).toHaveBeenCalledTimes(1);
  const button = screen.getByRole('button', { name: '로그인' }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  expect(button.getAttribute('aria-busy')).toBe('true');
  await act(async () => {
    await bad()().then(pending.release);
  });
  await waitFor(() => expect(submitButton().disabled).toBe(false));
  expect(fn).toHaveBeenCalledTimes(1);
});

test('FR-02 로그인에 성공하면 로그인 상태로 시작 화면에 들어간다', async () => {
  stubFetch(ok);
  renderAt();
  fill('a@example.com', 'good-pw');
  submit();
  expect(await screen.findByText('home')).toBeTruthy();
  expect(getSession().status).toBe('authenticated');
});

test('A9 / FR-03 미인증으로 보호 경로에 들어가면 로그인 후 그 경로로 돌아간다', async () => {
  stubFetch(ok);
  renderAt(['/schedules?x=1']);
  expect(screen.getByRole('heading', { level: 1, name: '로그인' })).toBeTruthy();
  fill('a@example.com', 'good-pw');
  submit();
  expect(await screen.findByText('schedules:/schedules?x=1')).toBeTruthy();
  expect(getSession().status).toBe('authenticated');
});

test('F-02 만료로 들어오면 만료 배너와 폼이 함께 보이고 로그인 뒤 복귀한다', async () => {
  setSession(authResult);
  renderAt(['/schedules']);
  expect(screen.getByText('schedules:/schedules')).toBeTruthy();
  act(() => clearSession('expired'));
  const alerts = screen.getAllByRole('alert');
  expect(alerts.length).toBe(1);
  expect(alerts[0].textContent).toContain(SESSION_EXPIRED_MESSAGE);
  expect(emailInput()).toBeTruthy();
  stubFetch(ok);
  fill('a@example.com', 'good-pw');
  submit();
  expect(await screen.findByText('schedules:/schedules')).toBeTruthy();
});

test('FE-03 인증 상태로 /login 에 오면 시작 화면으로 보낸다', () => {
  setSession(authResult);
  renderAt(['/login']);
  expect(screen.getByText('home')).toBeTruthy();
});

test('FE-03 회원가입 링크는 /signup 으로 이동한다', () => {
  renderAt();
  fireEvent.click(screen.getByRole('link', { name: '회원가입' }));
  expect(screen.getByRole('heading', { level: 1, name: '회원가입' })).toBeTruthy();
});
