import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const srcDir = new URL('../', import.meta.url);

function sourceFiles(): { name: string; text: string }[] {
  return readdirSync(srcDir, { recursive: true, encoding: 'utf8' })
    .map((f) => f.replaceAll('\\', '/'))
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => ({ name: f, text: readFileSync(new URL(f, srcDir), 'utf8') }));
}

test('FR-03 소스 어디에도 localStorage·sessionStorage·indexedDB·document.cookie를 쓰지 않는다', () => {
  const files = sourceFiles();
  expect(files.length).toBeGreaterThan(0);
  for (const { name, text } of files) {
    expect(text, name).not.toMatch(/\b(localStorage|sessionStorage|indexedDB)\b|document\.cookie/);
  }
});
