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
// @media 조건식의 px(브레이크포인트)는 값 검사에서 뺀다.
const withoutMediaPrelude = (css: string) => css.replace(/@media\s+[^{]+\{/g, '@media {');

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

function commonGuards(label: string, id: string, files: () => { name: string; css: string }[]) {
  test(`${id} ${label} CSS 는 가로 고정 폭을 쓰지 않는다`, () => {
    for (const { name, css } of files()) {
      expect(css.match(/(?<![\w-])(?:min-)?width\s*:\s*[\d.]+(?:px|rem|em)\b/g), name).toBeNull();
      expect(css.match(/min-width\s*:\s*(?!0\b)\S/g), name).toBeNull();
    }
  });

  test(`${id} ${label} CSS 는 색을 하드코딩하지 않는다(16진수·rgb·hsl)`, () => {
    for (const { name, css } of files()) {
      expect(css.match(/#[0-9a-fA-F]{3,8}\b/g), name).toBeNull();
      expect(css.match(/\b(?:rgba?|hsla?)\(/g), name).toBeNull();
    }
  });

  test(`${id} ${label} CSS 는 1px 을 넘는 px 리터럴을 쓰지 않는다(토큰 사용)`, () => {
    for (const { name, css } of files()) {
      const found = [...withoutMediaPrelude(css).matchAll(/(?<![\w.-])(\d*\.?\d+)px\b/g)]
        .map((m) => m[0])
        .filter((v) => v !== '1px' && v !== '0px');
      expect(found, name).toEqual([]);
    }
  });

  test(`${id} ${label} CSS 가 쓰는 var(--토큰)은 모두 tokens.css 에 정의돼 있다`, () => {
    for (const { name, css } of files()) {
      for (const m of css.matchAll(/var\((--[\w-]+)/g)) {
        const local = new RegExp(`${m[1]}\\s*:`).test(css);
        expect(local || new RegExp(`${m[1]}\\s*:`).test(tokens), `${name}: ${m[1]}`).toBe(true);
      }
    }
  });

  test(`${id} ${label} 미디어 쿼리는 허용된 값만 쓴다`, () => {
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
}

const files = () =>
  cssFiles(['./', '../../components/']).filter(({ name }) =>
    [
      'SchedulesPage',
      'ScheduleDetailModal',
      'ScheduleForm',
      'ScheduleFormModal',
      'FilterPanel',
      'ScheduleRow',
      'RepeatFields',
    ].some((n) => name.startsWith(`${n}.`)),
  );

test('FE-08 일정 화면 CSS 모듈(목록·필터 패널·행)이 존재한다', () => {
  const names = files().map((f) => f.name);
  for (const n of ['SchedulesPage', 'FilterPanel', 'ScheduleRow']) {
    expect(names, n).toContain(`${n}.module.css`);
  }
});

test('FE-13 SCR-07 반복 필드 CSS 모듈이 공통 가드 대상에 포함돼 있다', () => {
  expect(files().map((f) => f.name)).toContain('RepeatFields.module.css');
});

commonGuards('일정', 'FE-08', files);

test('FE-08 SCR-04 긴 제목은 한 줄 말줄임 규칙을 가진다', () => {
  const css = files().find((f) => f.name === 'ScheduleRow.module.css')?.css ?? '';
  expect(css).toMatch(/text-overflow\s*:\s*ellipsis/);
  expect(css).toMatch(/white-space\s*:\s*nowrap/);
  expect(css).toMatch(/overflow\s*:\s*hidden/);
});

test('FE-08 W-07 필터 패널은 접힘을 CSS 로 처리하고 ≥1024px 에서 항상 열린다', () => {
  const css = files().find((f) => f.name === 'FilterPanel.module.css')?.css ?? '';
  expect(css).toMatch(/\[data-open=['"]?(?:true|false)['"]?\]/);
  expect(mediaBlocks(css, `(width >= ${BP_DESKTOP}px)`).length).toBeGreaterThan(0);
});

test('FE-08 새 일정 토큰은 tokens.css 에 정의돼 있다', () => {
  expect(tokens).toMatch(/--filter-panel-width\s*:/);
});
