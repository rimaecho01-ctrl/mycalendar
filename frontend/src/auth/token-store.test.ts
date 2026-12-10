import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { AuthResult } from '../api/types';
import {
  clearSession,
  getAccessToken,
  getSession,
  resetSession,
  setSession,
  subscribeSession,
} from './token-store';

const result: AuthResult = {
  accessToken: 'tok-1',
  tokenType: 'Bearer',
  expiresIn: 900,
  user: { id: 1, email: 'a@example.com', displayName: 'A' },
};

beforeEach(() => resetSession());
afterEach(() => {
  resetSession();
  vi.unstubAllGlobals();
});

test('FR-03 초기 상태는 restoring이고 토큰이 없다', () => {
  expect(getSession()).toEqual({ status: 'restoring', user: null, expired: false });
  expect(getAccessToken()).toBeNull();
});

test('FR-03 setSession은 토큰을 메모리에 두고 authenticated로 바꾼다', () => {
  setSession(result);
  expect(getAccessToken()).toBe('tok-1');
  expect(getSession()).toEqual({ status: 'authenticated', user: result.user, expired: false });
});

test('FR-03 clearSession expired는 expired가 true이고 토큰이 비워진다', () => {
  setSession(result);
  clearSession('expired');
  expect(getAccessToken()).toBeNull();
  expect(getSession()).toEqual({ status: 'unauthenticated', user: null, expired: true });
});

test('FR-03 clearSession logout·restore-failed는 expired가 false이다', () => {
  for (const reason of ['logout', 'restore-failed'] as const) {
    setSession(result);
    clearSession(reason);
    expect(getSession().status).toBe('unauthenticated');
    expect(getSession().expired).toBe(false);
  }
});

test('FR-03 setSession은 expired를 false로 되돌린다', () => {
  clearSession('expired');
  expect(getSession().expired).toBe(true);
  setSession(result);
  expect(getSession().expired).toBe(false);
});

test('FR-03 구독자는 상태가 바뀔 때 호출되고 해지하면 호출되지 않는다', () => {
  const listener = vi.fn();
  const unsubscribe = subscribeSession(listener);
  setSession(result);
  expect(listener).toHaveBeenCalledTimes(1);
  clearSession('logout');
  expect(listener).toHaveBeenCalledTimes(2);
  unsubscribe();
  setSession(result);
  expect(listener).toHaveBeenCalledTimes(2);
});

test('FR-03 상태가 실제로 바뀌지 않으면 구독자를 부르지 않는다', () => {
  clearSession('logout');
  const listener = vi.fn();
  const unsubscribe = subscribeSession(listener);
  clearSession('logout');
  expect(listener).not.toHaveBeenCalled();
  unsubscribe();
});

test('FR-03 getSession은 변경이 없으면 같은 객체를 돌려준다', () => {
  expect(getSession()).toBe(getSession());
  setSession(result);
  const first = getSession();
  expect(getSession()).toBe(first);
  clearSession('logout');
  expect(getSession()).not.toBe(first);
});

test('FR-03 토큰 저장과 삭제는 브라우저 저장소에 접근하지 않는다', () => {
  let touched = 0;
  const trap = new Proxy(
    {},
    {
      get() {
        touched += 1;
        return undefined;
      },
      set() {
        touched += 1;
        return true;
      },
    },
  );
  vi.stubGlobal('localStorage', trap);
  vi.stubGlobal('sessionStorage', trap);
  setSession(result);
  getAccessToken();
  clearSession('expired');
  resetSession();
  expect(touched).toBe(0);
});
