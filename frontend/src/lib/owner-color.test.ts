import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { MINE_COLOR, ownerColor, ownerColorIndex, ownerColorStyle } from './owner-color';

const tokens = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8');
const varValue = (name: string) => new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(tokens)?.[1].trim();

test('PQ-12 같은 소유자 ID 는 항상 같은 색이다', () => {
  const first = ownerColor(5);
  ownerColor(1);
  ownerColor(99);
  expect(ownerColor(5)).toBe(first);
  expect(ownerColor(5)).toBe(first);
  expect(ownerColorStyle(5)).toEqual(ownerColorStyle(5));
});

test('PQ-11 인덱스는 (id−1) mod 8 의 값표를 따른다', () => {
  const table: [number, number][] = [
    [1, 0],
    [2, 1],
    [8, 7],
    [9, 0],
    [16, 7],
    [17, 0],
    [0, 7],
    [-1, 6],
    [Number.MAX_SAFE_INTEGER, 6],
  ];
  for (const [id, index] of table) expect(ownerColorIndex(id), String(id)).toBe(index);
});

test('PQ-11 인덱스는 항상 0~7 이다', () => {
  for (let id = -100; id <= 1000; id += 1) {
    const i = ownerColorIndex(id);
    expect(Number.isInteger(i) && i >= 0 && i <= 7, String(id)).toBe(true);
  }
});

test('PQ-11 연속한 8개 ID 는 서로 다른 8색이고 9번째에 되풀이된다', () => {
  const set = new Set<number>();
  for (let id = 1; id <= 8; id += 1) set.add(ownerColorIndex(id));
  expect(set.size).toBe(8);
  expect(ownerColor(9)).toBe(ownerColor(1));
});

test('PQ-11 정수가 아닌 값은 0 으로 안전하게 처리한다', () => {
  for (const v of [NaN, Infinity, -Infinity, 1.5]) expect(ownerColorIndex(v), String(v)).toBe(0);
});

test('PQ-11 색 값은 var(--owner-1..8) 형식이다', () => {
  for (const id of [-5, 0, 1, 7, 8, 100, NaN, 2.5]) {
    expect(ownerColor(id), String(id)).toMatch(/^var\(--owner-[1-8]\)$/);
  }
  expect(ownerColor(3)).toBe('var(--owner-3)');
});

test('ST-06 소유자 색 주입은 --owner 사용자 정의 속성이다', () => {
  expect(ownerColorStyle(3)).toEqual({ '--owner': 'var(--owner-3)' });
  expect(ownerColorStyle(3)).not.toBe(ownerColorStyle(3));
});

test('FE-04 내 일정 색은 팔레트에 없다', () => {
  expect(MINE_COLOR).toBe('var(--color-mine)');
  for (let id = -50; id <= 500; id += 1) expect(ownerColor(id)).not.toBe(MINE_COLOR);
  const mine = varValue('--color-mine');
  expect(mine).toBeTruthy();
  for (let i = 1; i <= 8; i += 1) {
    const v = varValue(`--owner-${i}`);
    expect(v, `--owner-${i}`).toBeTruthy();
    expect(v?.toLowerCase(), `--owner-${i}`).not.toBe(mine?.toLowerCase());
  }
});

test('ST-06 owner-color.ts 에 색 hex 가 없다', () => {
  const src = readFileSync(new URL('./owner-color.ts', import.meta.url), 'utf8');
  expect(src.match(/#[0-9a-fA-F]{3,8}\b/g)).toBeNull();
});
