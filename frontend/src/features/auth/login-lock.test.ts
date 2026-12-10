import { expect, test } from 'vitest';
import { LOGIN_LOCK_MS, LOGIN_MAX_FAILURES, lockedUntilFrom } from './login-lock';

const now = Date.parse('2026-12-09T10:00:00+09:00');
const MIN = 60_000;

function errorWith(lockedUntil?: string) {
  return { details: [lockedUntil === undefined ? {} : { lockedUntil }] };
}

test('F-11 상수는 5회와 5분이다', () => {
  expect(LOGIN_MAX_FAILURES).toBe(5);
  expect(LOGIN_LOCK_MS).toBe(300000);
});

test('F-11 미래 lockedUntil 은 그 값을 쓴다', () => {
  const at = new Date(now + 2 * MIN).toISOString();
  expect(lockedUntilFrom(errorWith(at), now)).toBe(now + 2 * MIN);
});

test('F-11 lockedUntil 이 5분보다 멀면 now+5분으로 상한한다', () => {
  const at = new Date(now + 10 * MIN).toISOString();
  expect(lockedUntilFrom(errorWith(at), now)).toBe(now + 5 * MIN);
});

test('F-11 과거·현재 lockedUntil 은 now+5분이다', () => {
  expect(lockedUntilFrom(errorWith(new Date(now - MIN).toISOString()), now)).toBe(now + 5 * MIN);
  expect(lockedUntilFrom(errorWith(new Date(now).toISOString()), now)).toBe(now + 5 * MIN);
});

test('F-11 값이 없거나 details 가 비었거나 잘못된 문자열이면 now+5분이다', () => {
  expect(lockedUntilFrom(errorWith(), now)).toBe(now + 5 * MIN);
  expect(lockedUntilFrom({ details: [] }, now)).toBe(now + 5 * MIN);
  expect(lockedUntilFrom(errorWith('not-a-date'), now)).toBe(now + 5 * MIN);
});

test('F-11 KST ISO(+09:00) 문자열을 파싱한다', () => {
  expect(lockedUntilFrom(errorWith('2026-12-09T10:02:00+09:00'), now)).toBe(now + 2 * MIN);
});
