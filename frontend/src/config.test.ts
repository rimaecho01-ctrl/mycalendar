import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { API_BASE_URL, resolveApiBaseUrl } from './config';

const srcDir = new URL('./', import.meta.url);

function sourceFiles(): { name: string; text: string }[] {
  return readdirSync(srcDir, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => ({
      name: f.replaceAll('\\', '/'),
      text: readFileSync(new URL(f.replaceAll('\\', '/'), srcDir), 'utf8'),
    }));
}

test('S-02 값이 있으면 그대로 쓴다', () => {
  expect(resolveApiBaseUrl('https://api.example.com', true)).toBe('https://api.example.com');
});

test('S-02 끝 슬래시는 하나든 여러 개든 제거한다', () => {
  expect(resolveApiBaseUrl('https://api.example.com/', false)).toBe('https://api.example.com');
  expect(resolveApiBaseUrl('https://api.example.com///', false)).toBe('https://api.example.com');
});

test('S-02 값이 없거나 비어 있으면 개발에서는 기본값을 쓴다', () => {
  for (const raw of [undefined, '', '   ']) {
    expect(resolveApiBaseUrl(raw, true)).toBe('http://localhost:3000');
  }
});

test('S-02 값이 없거나 비어 있으면 운영에서는 오류를 던진다', () => {
  for (const raw of [undefined, '', '   ']) {
    expect(() => resolveApiBaseUrl(raw, false)).toThrow(Error);
  }
});

test('S-02 값이 있으면 운영에서도 통과한다', () => {
  expect(resolveApiBaseUrl('https://api.example.com', false)).toBe('https://api.example.com');
});

test('S-02 API_BASE_URL은 문자열이고 /로 끝나지 않는다', () => {
  expect(typeof API_BASE_URL).toBe('string');
  expect(API_BASE_URL.endsWith('/')).toBe(false);
});

test('S-02 소스에 비밀 값 이름이 없다', () => {
  const allowed = ['VITE_API_BASE_URL', 'DEV', 'PROD', 'MODE'];
  for (const { name, text } of sourceFiles()) {
    expect(text, name).not.toMatch(/SECRET|PASSWORD|DATABASE_URL|JWT/);
    for (const m of text.matchAll(/import\.meta\.env\.([A-Z_]+)/g)) {
      expect(allowed, `${name}: ${m[1]}`).toContain(m[1]);
    }
  }
});
