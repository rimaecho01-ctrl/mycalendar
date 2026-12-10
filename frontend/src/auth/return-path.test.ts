import { expect, test } from 'vitest';
import { buildLoginRedirectState, getReturnPath } from './return-path';

test('A9 buildLoginRedirectState는 경로·쿼리·해시를 이어 붙인다', () => {
  expect(buildLoginRedirectState({ pathname: '/schedules', search: '?x=1', hash: '#top' })).toEqual(
    { from: '/schedules?x=1#top' },
  );
  expect(buildLoginRedirectState({ pathname: '/', search: '', hash: '' })).toEqual({ from: '/' });
});

test('A9 유효한 from을 그대로 돌려준다', () => {
  expect(getReturnPath({ from: '/schedules?x=1' })).toBe('/schedules?x=1');
  expect(getReturnPath({ from: '/' })).toBe('/');
});

test('A9 상태가 없거나 형식이 틀리면 /를 돌려준다', () => {
  for (const state of [
    undefined,
    null,
    {},
    5,
    'x',
    { from: 5 },
    { from: 'schedules' },
    { from: '' },
  ]) {
    expect(getReturnPath(state)).toBe('/');
  }
});

test('A9 //로 시작하는 값은 거부한다', () => {
  expect(getReturnPath({ from: '//evil.example.com' })).toBe('/');
});

test('A9 http:// 로 시작하는 값은 거부한다', () => {
  expect(getReturnPath({ from: 'http://evil.example.com/' })).toBe('/');
  expect(getReturnPath({ from: 'https://evil.example.com/' })).toBe('/');
});

test('A9 /login 계열은 /로 보낸다', () => {
  expect(getReturnPath({ from: '/login' })).toBe('/');
  expect(getReturnPath({ from: '/login?x=1' })).toBe('/');
});
