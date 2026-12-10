import { afterEach, expect, test, vi } from 'vitest';
import { countGraphemes as countFromAuth } from '../features/auth/auth-validation';
import { countGraphemes, firstGrapheme } from './text';

const FAMILY = '👨‍👩‍👧';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

test('FE-04 countGraphemes 는 사용자가 보는 글자 수를 센다', () => {
  expect(countGraphemes('abc')).toBe(3);
  expect(countGraphemes('한글')).toBe(2);
  expect(countGraphemes(FAMILY)).toBe(1);
  expect(countGraphemes('')).toBe(0);
  expect(countGraphemes('é')).toBe(1);
});

test('FE-04 firstGrapheme 는 첫 글자 하나를 돌려준다', () => {
  expect(firstGrapheme('업무')).toBe('업');
  expect(firstGrapheme(`${FAMILY} 가족`)).toBe(FAMILY);
  expect(firstGrapheme('')).toBe('');
  expect(firstGrapheme(' a')).toBe(' ');
});

test('FE-04 Intl.Segmenter 가 없으면 코드포인트로 센다', async () => {
  vi.stubGlobal('Intl', { ...Intl, Segmenter: undefined });
  vi.resetModules();
  const mod = await import('./text');
  expect(mod.countGraphemes('😀a')).toBe(2);
  expect(mod.firstGrapheme('😀a')).toBe('😀');
  expect(mod.firstGrapheme('')).toBe('');
});

test('A21 auth-validation 의 countGraphemes 는 lib/text 와 같은 함수다', () => {
  expect(countFromAuth).toBe(countGraphemes);
});
