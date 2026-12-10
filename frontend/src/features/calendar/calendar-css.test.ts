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

const files = () => cssFiles(['./']);

test('FE-09 캘린더 CSS 모듈이 존재한다', () => {
  expect(files().length).toBeGreaterThan(0);
  expect(files().map((f) => f.name)).toContain('CalendarPage.module.css');
});

commonGuards('캘린더', 'FE-09', files);

test('FE-09 ST-12 완료 일정은 취소선 규칙을 가진다', () => {
  expect(files().some((f) => /line-through/.test(f.css))).toBe(true);
});

test('FE-09 ST-12 FullCalendar 색 변수는 토큰에 매핑한다(직접 값 금지)', () => {
  const css = files()
    .map((f) => f.css)
    .join('\n');
  const mapped = [...css.matchAll(/--fc-[\w-]+\s*:\s*([^;]+);/g)].map((m) => m[1].trim());
  expect(mapped.length).toBeGreaterThan(0);
  for (const v of mapped) expect(v === 'transparent' || /^var\(--[\w-]+\)$/.test(v), v).toBe(true);
});

test('FE-09 캘린더 신규 토큰은 tokens.css 에 정의돼 있다', () => {
  for (const t of [
    '--event-bar-width',
    '--day-number-size',
    '--dot-size',
    '--cal-cell-min-height',
    '--time-axis-width',
    '--time-hour-height',
    '--allday-row-height',
    '--now-arrow-size',
    '--cal-timegrid-height',
  ]) {
    expect(tokens, t).toMatch(new RegExp(`${t}\\s*:`));
  }
});

test('FE-14 ST-13 주/일 뷰 CSS 모듈이 있고 FullCalendar 변수는 토큰에 매핑한다', () => {
  const names = files().map((f) => f.name);
  for (const n of ['TimeGrid.module.css', 'WeekStrip.module.css']) expect(names, n).toContain(n);
  const time = files().find((f) => f.name === 'TimeGrid.module.css')?.css ?? '';
  expect(time).toMatch(/--fc-now-indicator-color\s*:\s*var\(--color-danger\)/);
  expect(time).toMatch(/var\(--time-axis-width\)/);
});
