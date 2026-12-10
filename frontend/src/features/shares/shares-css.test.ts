import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { BP_DESKTOP, BP_TABLET } from '../../styles/breakpoints';

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

function cssFiles(dirs: string[]): { name: string; css: string }[] {
  return dirs.flatMap((dir) =>
    readdirSync(new URL(dir, import.meta.url))
      .filter((f) => f.endsWith('.module.css'))
      .map((f) => ({ name: f, css: stripComments(read(`${dir}${f}`)) })),
  );
}
const tokens = stripComments(read('../../styles/tokens.css'));
const withoutMediaPrelude = (css: string) => css.replace(/@media\s+[^{]+\{/g, '@media {');

// 공유 화면 + 상태 배지(components/) 두 곳을 본다.
const files = () =>
  cssFiles(['./', '../../components/']).filter(
    ({ name }) =>
      name.startsWith('ShareStatusBadge.') ||
      [
        'SharesPage',
        'ShareRequestRow',
        'ShareRequestModal',
        'ReviewRequestModal',
        'ManageSharesPage',
      ].some((n) => name.startsWith(`${n}.`)),
  );

test('FE-10 공유 화면 CSS 모듈과 상태 배지 CSS 가 존재한다', () => {
  const names = files().map((f) => f.name);
  for (const n of [
    'SharesPage',
    'ShareRequestRow',
    'ShareRequestModal',
    'ReviewRequestModal',
    'ShareStatusBadge',
  ])
    expect(names, n).toContain(`${n}.module.css`);
});

test('FE-10 공유 CSS 는 가로 고정 폭을 쓰지 않는다', () => {
  for (const { name, css } of files()) {
    expect(css.match(/(?<![\w-])(?:min-)?width\s*:\s*[\d.]+(?:px|rem|em)\b/g), name).toBeNull();
    expect(css.match(/min-width\s*:\s*(?!0\b)\S/g), name).toBeNull();
  }
});

test('FE-10 공유 CSS 는 색을 하드코딩하지 않는다(16진수·rgb·hsl)', () => {
  for (const { name, css } of files()) {
    expect(css.match(/#[0-9a-fA-F]{3,8}\b/g), name).toBeNull();
    expect(css.match(/\b(?:rgba?|hsla?)\(/g), name).toBeNull();
  }
});

test('FE-10 공유 CSS 는 1px 을 넘는 px 리터럴을 쓰지 않는다(토큰 사용)', () => {
  for (const { name, css } of files()) {
    // SharesPage 탭의 활성 밑줄(FE-04)만 2px 로 허용한다.
    const checked = withoutMediaPrelude(css).replace(
      /border-bottom:\s*2px solid var\(--color-primary\);/,
      '',
    );
    const found = [...checked.matchAll(/(?<![\w.-])(\d*\.?\d+)px\b/g)]
      .map((m) => m[0])
      .filter((v) => v !== '1px' && v !== '0px');
    expect(found, name).toEqual([]);
  }
});

test('FE-10 공유 CSS 가 쓰는 var(--토큰)은 모두 tokens.css 에 정의돼 있다', () => {
  for (const { name, css } of files()) {
    for (const m of css.matchAll(/var\((--[\w-]+)/g)) {
      const local = new RegExp(`${m[1]}\\s*:`).test(css);
      expect(local || new RegExp(`${m[1]}\\s*:`).test(tokens), `${name}: ${m[1]}`).toBe(true);
    }
  }
});

test('FE-10 공유 CSS 의 미디어 쿼리는 허용된 값만 쓴다', () => {
  const allowed = new Set([
    `(width >= ${BP_TABLET}px)`,
    `(width >= ${BP_DESKTOP}px)`,
    `(width < ${BP_TABLET}px)`,
    `(width >= ${BP_TABLET}px) and (width < ${BP_DESKTOP}px)`,
    '(prefers-reduced-motion: reduce)',
  ]);
  for (const { name, css } of files()) {
    for (const m of css.matchAll(/@media\s+([^{]+)\{/g)) {
      const cond = m[1].replace(/\s+/g, ' ').trim();
      expect(allowed.has(cond), `${name}: ${cond}`).toBe(true);
    }
  }
});

test('FE-10 새 공유 토큰을 만들지 않는다', () => {
  expect(tokens.match(/--share[\w-]*\s*:/g)).toBeNull();
  for (const { name, css } of files()) expect(css.match(/--share[\w-]*\s*:/g), name).toBeNull();
});

test('FE-10 SCR-14 사유는 3줄 말줄임 규칙을 가진다', () => {
  const css = files().find((f) => f.name === 'ShareRequestRow.module.css')?.css ?? '';
  expect(css).toMatch(/-webkit-line-clamp\s*:\s*3/);
  expect(css).toMatch(/overflow\s*:\s*hidden/);
});
