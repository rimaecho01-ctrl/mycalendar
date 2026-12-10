import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { BP_DESKTOP, BP_MOBILE_MAX, BP_TABLET } from './breakpoints';

const tokens = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');
const srcDir = new URL('../', import.meta.url);

function varValue(name: string): string | undefined {
  return new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(tokens)?.[1].trim();
}

test('NFR-01 브레이크포인트는 768과 1024다', () => {
  expect(BP_TABLET).toBe(768);
  expect(BP_DESKTOP).toBe(1024);
  expect(BP_MOBILE_MAX).toBe(BP_TABLET - 1);
});

test('FE-01 tokens.css의 모바일 미디어 쿼리는 BP_MOBILE_MAX와 같다', () => {
  expect(tokens).toContain(`max-width: ${BP_MOBILE_MAX}px`);
});

test('FE-01 tokens.css에 소유자 8색 변수가 모두 있다', () => {
  for (let i = 1; i <= 8; i += 1) {
    expect(varValue(`--owner-${i}`), `--owner-${i}`).toMatch(/^#[0-9a-fA-F]{3,8}$/);
  }
});

test('FE-01 tokens.css에 진행 상태 배지 4종 변수가 있다', () => {
  for (const s of ['not-started', 'in-progress', 'done', 'overdue']) {
    for (const part of ['fg', 'bg']) {
      expect(varValue(`--badge-${s}-${part}`), `--badge-${s}-${part}`).toBeTruthy();
    }
  }
});

test('ST-06 내 일정 색은 파랑 #506EE2로 고정이고 소유자 팔레트에 같은 값이 없다', () => {
  expect(varValue('--color-mine')?.toUpperCase()).toBe('#506EE2');
  for (let i = 1; i <= 8; i += 1) {
    expect(varValue(`--owner-${i}`)?.toUpperCase()).not.toBe('#506EE2');
  }
});

test('ST-06 tokens.css 밖의 css 파일에는 색 16진수가 없다', () => {
  const files = readdirSync(srcDir, { recursive: true, encoding: 'utf8' }).filter(
    (f) => f.endsWith('.css') && !/(^|[\\/])tokens\.css$/.test(f),
  );
  for (const f of files) {
    const text = readFileSync(new URL(f.replaceAll('\\', '/'), srcDir), 'utf8');
    expect(text.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [], f).toEqual([]);
  }
});
