import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { BP_DESKTOP, BP_TABLET } from '../../styles/breakpoints';

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

function cssFiles(): { name: string; css: string }[] {
  return readdirSync(new URL('./', import.meta.url))
    .filter((f) => f.endsWith('.module.css'))
    .map((f) => ({ name: f, css: stripComments(read(f)) }));
}
const tokens = stripComments(read('../../styles/tokens.css'));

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

test('FE-05 카테고리 CSS 모듈은 대상 파일이 있고 가로 고정 폭을 쓰지 않는다', () => {
  const files = cssFiles();
  const names = files.map((f) => f.name);
  for (const n of [
    'CategoryActions',
    'CategoryRow',
    'AddCategoryForm',
    'DeletionImpactMessage',
    'CategoriesPage',
  ]) {
    expect(names, n).toContain(`${n}.module.css`);
  }
  for (const { name, css } of files) {
    expect(css.match(/(?<![\w-])(?:min-)?width\s*:\s*[\d.]+(?:px|rem|em)\b/g), name).toBeNull();
    expect(css.match(/min-width\s*:\s*(?!0\b)\S/g), name).toBeNull();
  }
});

test('FE-05 미디어 쿼리는 허용된 값만 쓴다', () => {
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

test('FE-05 CSS 가 쓰는 var(--토큰)은 모두 tokens.css 에 정의돼 있다', () => {
  for (const { name, css } of cssFiles()) {
    for (const m of css.matchAll(/var\((--[\w-]+)/g)) {
      expect(new RegExp(`${m[1]}\\s*:`).test(tokens), `${name}: ${m[1]}`).toBe(true);
    }
  }
});

test('FE-05 색을 하드코딩하지 않는다', () => {
  for (const { name, css } of cssFiles()) {
    expect(css.match(/#[0-9a-fA-F]{3,8}\b/g), name).toBeNull();
    expect(css.match(/\b(?:rgba?|hsla?)\(/g), name).toBeNull();
  }
});

test('FE-05 [...] 메뉴는 모바일 기본 + ≥768px 에서 항상 보이는 규칙을 가진다', () => {
  const css = cssFiles().find((f) => f.name === 'CategoryActions.module.css')?.css ?? '';
  expect(css).toBeTruthy();
  const tablet = mediaBlocks(css, `(width >= ${BP_TABLET}px)`);
  expect(tablet.length).toBeGreaterThan(0);
  expect(tablet.join('\n')).toMatch(/display\s*:\s*none/);
  expect(outsideMedia(css)).toMatch(/\[data-open=['"]true['"]\]/);
});

test('FE-05 새 토큰 없이 해결한다', () => {
  expect(tokens.match(/--categor[\w-]*\s*:/g)).toBeNull();
});
