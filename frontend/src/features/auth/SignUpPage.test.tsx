import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { AuthProvider } from '../../auth/AuthProvider';
import RequireAuth from '../../auth/RequireAuth';
import { clearSession, getSession, resetSession, setSession } from '../../auth/token-store';
import LoginPage from './LoginPage';
import SignUpPage from './SignUpPage';

const user = { id: 1, email: 'new@example.com', displayName: '홍길동' };
const authResult = { accessToken: 'tok-1', tokenType: 'Bearer' as const, expiresIn: 900, user };

const GENERIC = '일시적인 오류가 발생했습니다.';
const EMAIL_REQUIRED = '이메일을 입력해 주세요.';
const EMAIL_FORMAT = '올바른 이메일 형식이 아닙니다.';
const EMAIL_TAKEN = '이미 가입된 이메일입니다.';
const PW_LENGTH = '비밀번호는 8자 이상 64자 이하로 입력해 주세요.';
const NAME_LENGTH = '표시 이름은 1~30자로 입력해 주세요.';
const PW_HINT = '8~64자';
const NAME_HINT = '1~30자, 다른 사용자에게 보이는 이름';

type Reply = () => Promise<Response>;

function reply(status: number, body?: unknown): Reply {
  return () =>
    Promise.resolve(
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
}
function fail(status: number, code: string, details: unknown[] = []): Reply {
  return reply(status, { error: { code, message: '서버 문구', details } });
}
const created = reply(201, authResult);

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

function renderAt(entry: Parameters<typeof MemoryRouter>[0]['initialEntries'] = ['/signup']) {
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
const nameInput = () => screen.getByLabelText('표시 이름') as HTMLInputElement;
const submitButton = () => screen.getByRole('button', { name: '가입하기' }) as HTMLButtonElement;
function fill(email: string, password: string, displayName: string) {
  fireEvent.change(emailInput(), { target: { value: email } });
  fireEvent.change(passwordInput(), { target: { value: password } });
  fireEvent.change(nameInput(), { target: { value: displayName } });
}
function fillValid() {
  fill('new@example.com', 'pw-12345', '홍길동');
}
function submit() {
  fireEvent.click(submitButton());
}
function describedBy(input: HTMLElement, text: string) {
  const message = screen.getByText(text);
  expect((input.getAttribute('aria-describedby') ?? '').split(' ')).toContain(message.id);
  expect(message.closest('div')?.contains(input)).toBe(true);
}
// 문구가 입력 아래(같은 필드 래퍼 안)에 있고 aria-describedby 로 연결되어 있는지 확인한다.
function expectErrorBelow(input: HTMLElement, text: string) {
  expect(input.getAttribute('aria-invalid')).toBe('true');
  describedBy(input, text);
}
async function settle(fn: ReturnType<typeof stubFetch>, calls: number) {
  await waitFor(() => {
    expect(fn).toHaveBeenCalledTimes(calls);
    expect(submitButton().getAttribute('aria-busy')).not.toBe('true');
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

test('FE-03 회원가입 화면은 제목·필드·도움말·링크를 보여 준다', () => {
  renderAt();
  expect(screen.getByRole('heading', { level: 1, name: '회원가입' })).toBeTruthy();
  expect(emailInput()).toBeTruthy();
  expect(passwordInput()).toBeTruthy();
  expect(nameInput()).toBeTruthy();
  expect(screen.getByText(PW_HINT)).toBeTruthy();
  expect(screen.getByText(NAME_HINT)).toBeTruthy();
  describedBy(passwordInput(), PW_HINT);
  describedBy(nameInput(), NAME_HINT);
  expect(submitButton()).toBeTruthy();
  expect(screen.getByRole('link', { name: '로그인' }).getAttribute('href')).toBe('/login');
  expect(screen.getByRole('button', { name: '보기' })).toBeTruthy();
});

test('FR-01 가입에 성공하면 로그인 상태로 시작 화면에 들어간다', async () => {
  const fn = stubFetch(created);
  renderAt();
  fill('  New@Example.com ', 'pw-12345', ' 홍길동 ');
  submit();
  expect(await screen.findByText('home')).toBeTruthy();
  expect(getSession().status).toBe('authenticated');
  expect(String(fn.mock.calls[0][0]).endsWith('/api/v1/auth/signup')).toBe(true);
  expect(bodyOf(fn)).toEqual({
    email: 'new@example.com',
    password: 'pw-12345',
    displayName: '홍길동',
  });
});

test('FR-01 짧은 비밀번호는 비밀번호 아래 문구를 보여 주고 요청하지 않는다', () => {
  const fn = stubFetch(created);
  renderAt();
  fill('new@example.com', 'a'.repeat(7), '홍길동');
  submit();
  expectErrorBelow(passwordInput(), PW_LENGTH);
  describedBy(passwordInput(), PW_HINT);
  expect(screen.getByText(PW_HINT)).toBeTruthy();
  expect(fn).toHaveBeenCalledTimes(0);
});

test('FR-01 65자 비밀번호도 같은 문구', () => {
  const fn = stubFetch(created);
  renderAt();
  fill('new@example.com', 'a'.repeat(65), '홍길동');
  submit();
  expectErrorBelow(passwordInput(), PW_LENGTH);
  expect(fn).toHaveBeenCalledTimes(0);
});

test('FR-01 빈(공백만) 표시 이름은 표시 이름 아래 문구', () => {
  const fn = stubFetch(created);
  renderAt();
  fill('new@example.com', 'pw-12345', '   ');
  submit();
  expectErrorBelow(nameInput(), NAME_LENGTH);
  expect(fn).toHaveBeenCalledTimes(0);
});

test('FR-01 31자 표시 이름은 문구, 30자는 통과', async () => {
  const fn = stubFetch(created);
  renderAt();
  fill('new@example.com', 'pw-12345', '가'.repeat(31));
  submit();
  expectErrorBelow(nameInput(), NAME_LENGTH);
  expect(fn).toHaveBeenCalledTimes(0);
  fireEvent.change(nameInput(), { target: { value: '가'.repeat(30) } });
  submit();
  await waitFor(() => expect(fn).toHaveBeenCalledTimes(1));
});

test('FR-01 이메일 형식이 틀리면 이메일 아래 문구', () => {
  const fn = stubFetch(created);
  renderAt();
  fill('abc', 'pw-12345', '홍길동');
  submit();
  expectErrorBelow(emailInput(), EMAIL_FORMAT);
  fireEvent.change(emailInput(), { target: { value: '' } });
  submit();
  expectErrorBelow(emailInput(), EMAIL_REQUIRED);
  expect(fn).toHaveBeenCalledTimes(0);
});

test('FE-03 여러 오류가 있으면 첫 오류 필드로 포커스한다', () => {
  const fn = stubFetch(created);
  renderAt();
  submit();
  expectErrorBelow(emailInput(), EMAIL_REQUIRED);
  expectErrorBelow(passwordInput(), PW_LENGTH);
  expectErrorBelow(nameInput(), NAME_LENGTH);
  expect(document.activeElement).toBe(emailInput());
  fireEvent.change(emailInput(), { target: { value: 'new@example.com' } });
  submit();
  expect(document.activeElement).toBe(passwordInput());
  expect(fn).toHaveBeenCalledTimes(0);
});

test('FR-01 중복 이메일은 이메일 아래 문구', async () => {
  const fn = stubFetch(fail(409, 'EMAIL_ALREADY_EXISTS'));
  renderAt();
  fillValid();
  submit();
  await screen.findByText(EMAIL_TAKEN);
  await settle(fn, 1);
  expectErrorBelow(emailInput(), EMAIL_TAKEN);
  await waitFor(() => expect(document.activeElement).toBe(emailInput()));
  expect(emailInput().value).toBe('new@example.com');
  expect(passwordInput().value).toBe('pw-12345');
  expect(nameInput().value).toBe('홍길동');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(submitButton().disabled).toBe(false);
});

test('FE-03 서버 400 필드 오류를 해당 필드 아래에 매핑한다', async () => {
  const validation = (field: string, reason: string) =>
    fail(400, 'VALIDATION_FAILED', [{ field, reason }]);
  const fn = stubFetch(
    validation('displayName', 'BLANK'),
    validation('password', 'TOO_LONG'),
    validation('email', 'INVALID_FORMAT'),
  );
  renderAt();
  fillValid();
  submit();
  await screen.findByText(NAME_LENGTH);
  await settle(fn, 1);
  expectErrorBelow(nameInput(), NAME_LENGTH);
  submit();
  await screen.findByText(PW_LENGTH);
  await settle(fn, 2);
  expectErrorBelow(passwordInput(), PW_LENGTH);
  submit();
  await screen.findByText(EMAIL_FORMAT);
  await settle(fn, 3);
  expectErrorBelow(emailInput(), EMAIL_FORMAT);
  expect(screen.queryByRole('alert')).toBeNull();
});

test('FE-03 서버 일반 오류는 상단 배너', async () => {
  const fn = vi.fn<typeof fetch>();
  fn.mockImplementationOnce(() => fail(500, 'INTERNAL_ERROR')());
  fn.mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')));
  fn.mockImplementationOnce(() =>
    fail(400, 'VALIDATION_FAILED', [{ field: 'x', reason: 'UNKNOWN_FIELD' }])(),
  );
  vi.stubGlobal('fetch', fn);
  renderAt();
  fillValid();
  for (let n = 1; n <= 3; n++) {
    submit();
    expect((await screen.findByRole('alert')).textContent).toBe(GENERIC);
    await settle(fn, n);
    expect(emailInput().value).toBe('new@example.com');
    expect(passwordInput().value).toBe('pw-12345');
    expect(nameInput().value).toBe('홍길동');
    expect(emailInput().getAttribute('aria-invalid')).not.toBe('true');
    expect(passwordInput().getAttribute('aria-invalid')).not.toBe('true');
    expect(nameInput().getAttribute('aria-invalid')).not.toBe('true');
  }
});

test('FE-03 처리 중에는 버튼이 비활성이고 중복 제출되지 않는다', async () => {
  const pending = deferred();
  const fn = vi.fn<typeof fetch>(() => pending.promise);
  vi.stubGlobal('fetch', fn);
  renderAt();
  fillValid();
  submit();
  submit();
  fireEvent.submit(submitButton().closest('form') as HTMLFormElement);
  expect(fn).toHaveBeenCalledTimes(1);
  const button = screen.getByRole('button', { name: '가입하기' }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  expect(button.getAttribute('aria-busy')).toBe('true');
  await act(async () => {
    await fail(409, 'EMAIL_ALREADY_EXISTS')().then(pending.release);
  });
  await waitFor(() => expect(submitButton().disabled).toBe(false));
  expect(fn).toHaveBeenCalledTimes(1);
});

test('FE-03 비밀번호 보기 버튼', () => {
  const fn = stubFetch(created);
  renderAt();
  fillValid();
  expect(passwordInput().type).toBe('password');
  fireEvent.click(screen.getByRole('button', { name: '보기' }));
  expect(passwordInput().type).toBe('text');
  expect(passwordInput().value).toBe('pw-12345');
  fireEvent.click(screen.getByRole('button', { name: '숨기기' }));
  expect(passwordInput().type).toBe('password');
  expect(screen.getByRole('button', { name: '보기' })).toBeTruthy();
  expect(fn).toHaveBeenCalledTimes(0);
});

test('FE-03 인증 상태로 /signup 에 오면 시작 화면으로 보낸다', () => {
  setSession(authResult);
  renderAt(['/signup']);
  expect(screen.getByText('home')).toBeTruthy();
  cleanup();
  renderAt([{ pathname: '/signup', state: { from: '/schedules' } }]);
  expect(screen.getByText('schedules:/schedules')).toBeTruthy();
});

test('A9 로그인 화면에서 온 state.from 을 가입 후에도 따른다', async () => {
  stubFetch(created);
  renderAt([{ pathname: '/login', state: { from: '/schedules?x=1' } }]);
  fireEvent.click(screen.getByRole('link', { name: '회원가입' }));
  expect(screen.getByRole('heading', { level: 1, name: '회원가입' })).toBeTruthy();
  fillValid();
  submit();
  expect(await screen.findByText('schedules:/schedules?x=1')).toBeTruthy();
});

test('A9 가입 화면의 로그인 링크도 state.from 을 유지한다', async () => {
  stubFetch(reply(200, authResult));
  renderAt([{ pathname: '/signup', state: { from: '/schedules?x=1' } }]);
  fireEvent.click(screen.getByRole('link', { name: '로그인' }));
  expect(screen.getByRole('heading', { level: 1, name: '로그인' })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('이메일'), { target: { value: 'a@example.com' } });
  fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'good-pw' } });
  fireEvent.click(screen.getByRole('button', { name: '로그인' }));
  expect(await screen.findByText('schedules:/schedules?x=1')).toBeTruthy();
});
