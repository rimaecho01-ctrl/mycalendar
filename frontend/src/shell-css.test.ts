import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { BP_DESKTOP, BP_TABLET } from './styles/breakpoints';

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

function cssFiles(): { name: string; css: string }[] {
  return ['components/', 'features/shares/'].flatMap((dir) =>
    readdirSync(new URL(dir, import.meta.url))
      .filter((f) => f.endsWith('.module.css'))
      .map((f) => ({ name: `${dir}${f}`, css: stripComments(read(`${dir}${f}`)) })),
  );
}

const tokens = stripComments(read('styles/tokens.css'));
const tokenValue = (name: string) =>
  new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(tokens)?.[1].trim();

// 중괄호 짝을 맞춰 `@media <cond> {` 의 본문을 모은다.
function mediaBlocks(css: string, cond: string): string[] {
  const blocks: string[] = [];
  const re = /@media\s+([^{]+)\{/g;
  for (let m = re.exec(css); m; m = re.exec(css)) {
    if (m[1].replace(/\s+/g, ' ').trim() !== cond) continue;
    let depth = 1;
    let i = re.lastIndex;
    while (i < css.length && depth > 0) {
      if (css[i] === '{') depth += 1;
      else if (css[i] === '}') depth -= 1;
      i += 1;
    }
    blocks.push(css.slice(re.lastIndex, i - 1));
  }
  return blocks;
}
// @media 블록(중괄호 짝 맞춤)을 지운 나머지 = 모바일 기본 규칙
function outsideMedia(css: string): string {
  let out = '';
  let i = 0;
  while (i < css.length) {
    const start = css.indexOf('@media', i);
    if (start < 0) return out + css.slice(i);
    out += css.slice(i, start);
    let depth = 0;
    i = css.indexOf('{', start);
    do {
      depth += css[i] === '{' ? 1 : css[i] === '}' ? -1 : 0;
      i += 1;
    } while (depth > 0 && i < css.length);
  }
  return out;
}

test('FE-04 셸·공통 CSS 는 대상 파일이 있고 가로 고정 폭을 쓰지 않는다', () => {
  const files = cssFiles();
  const names = files.map((f) => f.name);
  for (const n of [
    'AppShell',
    'ShellNav',
    'UserMenu',
    'Overlay',
    'Modal',
    'ConfirmDialog',
    'ToastProvider',
    'ProgressBadge',
    'OwnerChip',
    'CategoryIcon',
    'EmptyState',
    'CharCounter',
    'Skeleton',
    'ErrorBanner',
    'PageHeader',
  ]) {
    expect(names, n).toContain(`components/${n}.module.css`);
  }
  for (const { name, css } of files) {
    expect(css.match(/(?<![\w-])(?:min-)?width\s*:\s*[\d.]+(?:px|rem|em)\b/g), name).toBeNull();
    expect(css.match(/min-width\s*:\s*(?!0\b)\S/g), name).toBeNull();
  }
});

test('FE-04 미디어 쿼리 값은 breakpoints.ts 와 일치한다', () => {
  const allowed = new Set([
    `(width >= ${BP_TABLET}px)`,
    `(width >= ${BP_DESKTOP}px)`,
    `(width < ${BP_TABLET}px)`,
    `(width >= ${BP_TABLET}px) and (width < ${BP_DESKTOP}px)`,
    '(prefers-reduced-motion: reduce)',
  ]);
  for (const { name, css } of cssFiles()) {
    for (const m of css.matchAll(/@media\s+([^{]+)\{/g)) {
      const cond = m[1].replace(/\s+/g, ' ').trim();
      expect(allowed.has(cond), `${name}: ${cond}`).toBe(true);
    }
  }
});

test('FE-04 내비 CSS 에 세 구간 규칙이 있다', () => {
  const nav = cssFiles().find((f) => f.name === 'components/ShellNav.module.css')?.css ?? '';
  expect(nav).toBeTruthy();
  expect(outsideMedia(nav)).toContain('--bottom-tab-height');
  expect(mediaBlocks(nav, `(width >= ${BP_TABLET}px)`).length).toBeGreaterThan(0);
  expect(mediaBlocks(nav, `(width >= ${BP_DESKTOP}px)`).length).toBeGreaterThan(0);

  const shell = cssFiles().find((f) => f.name === 'components/AppShell.module.css')?.css ?? '';
  const tablet = mediaBlocks(shell, `(width >= ${BP_TABLET}px)`).join('\n');
  const desktop = mediaBlocks(shell, `(width >= ${BP_DESKTOP}px)`).join('\n');
  expect(tablet).toContain('var(--sidebar-width-tablet)');
  expect(desktop).toMatch(/var\(--sidebar-width\)/);
});

test('FE-04 셸 치수 토큰 값', () => {
  expect(tokenValue('--sidebar-width')).toBe('220px');
  expect(tokenValue('--sidebar-width-tablet')).toBe('72px');
  expect(tokenValue('--header-height')).toBe('53px');
});

test('FE-04 z-index 토큰은 nav < fab < overlay < toast 순서다', () => {
  const z = ['--z-nav', '--z-fab', '--z-overlay', '--z-toast'].map((n) => {
    const v = tokenValue(n);
    expect(v, n).toMatch(/^\d+$/);
    return Number(v);
  });
  expect([...z].sort((a, b) => a - b)).toEqual(z);
  expect(new Set(z).size).toBe(4);
});

test('FE-04 CSS 가 쓰는 var(--토큰)은 모두 정의돼 있다', () => {
  const allowed = new Set(['--owner']);
  for (const { name, css } of cssFiles()) {
    for (const m of css.matchAll(/var\((--[\w-]+)/g)) {
      const token = m[1];
      expect(
        allowed.has(token) || new RegExp(`${token}\\s*:`).test(tokens),
        `${name}: ${token}`,
      ).toBe(true);
    }
  }
});

test('FE-04 색을 하드코딩하지 않는다', () => {
  for (const { name, css } of cssFiles()) {
    expect(css.match(/#[0-9a-fA-F]{3,8}\b/g), name).toBeNull();
    expect(css.match(/\b(?:rgba?|hsla?)\(/g), name).toBeNull();
  }
});
