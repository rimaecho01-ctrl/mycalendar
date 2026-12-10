import { expect, test } from 'vitest';
import { EMAIL_PATTERN, normalizeEmail } from './email';

test('F-08 앞뒤 공백을 제거한다', () => {
  expect(normalizeEmail('  a@example.com \t')).toBe('a@example.com');
});

test('F-08 대문자를 소문자로 바꾼다', () => {
  expect(normalizeEmail('User@Example.COM')).toBe('user@example.com');
});

test('F-08 중간 공백은 그대로 둔다', () => {
  expect(normalizeEmail(' a b@example.com ')).toBe('a b@example.com');
});

test('F-08 이미 정규화된 값은 바뀌지 않는다', () => {
  expect(normalizeEmail('a@example.com')).toBe('a@example.com');
});

test('F-08 빈 문자열은 빈 문자열이다', () => {
  expect(normalizeEmail('')).toBe('');
  expect(normalizeEmail('   ')).toBe('');
});

test('FE-10 PQ-08 EMAIL_PATTERN 은 형식이 맞는 주소만 통과시킨다', () => {
  for (const ok of ['kim@example.com', 'a.b+c@sub.example.co.kr'])
    expect(EMAIL_PATTERN.test(ok), ok).toBe(true);
  for (const bad of ['abc', 'a@b', '@example.com', 'a b@example.com', 'a@@b.com', ''])
    expect(EMAIL_PATTERN.test(bad), bad).toBe(false);
});
