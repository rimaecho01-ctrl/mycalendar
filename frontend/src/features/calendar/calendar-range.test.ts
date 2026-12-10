import { describe, expect, test } from 'vitest';
import {
  effectiveView,
  monthOf,
  rangeFor,
  shiftMonth,
  visibleRange,
  weekRange,
} from './calendar-range';

const dayCount = (a: string, b: string) =>
  (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000 + 1;
const weekdayOf = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();

describe('visibleRange', () => {
  test('FE-09 FR-14 2026-12 은 2026-11-29 ~ 2027-01-09(일요일 시작 6주)', () => {
    expect(visibleRange('2026-12')).toEqual({ rangeStart: '2026-11-29', rangeEnd: '2027-01-09' });
  });

  test('FE-09 FR-14 1일이 일요일인 달은 그날부터 시작', () => {
    expect(visibleRange('2026-02')).toEqual({ rangeStart: '2026-02-01', rangeEnd: '2026-03-14' });
  });

  test('FE-09 FR-14 연 경계·윤년·토요일 시작 달', () => {
    expect(visibleRange('2027-01')).toEqual({ rangeStart: '2026-12-27', rangeEnd: '2027-02-06' });
    expect(visibleRange('2028-02')).toEqual({ rangeStart: '2028-01-30', rangeEnd: '2028-03-11' });
    expect(visibleRange('2026-08')).toEqual({ rangeStart: '2026-07-26', rangeEnd: '2026-09-05' });
  });

  test('FE-09 FR-14 모든 달: 일요일 시작, 42일(62일 이하), 그 달 전체를 포함', () => {
    for (const year of [2026, 2027, 2028]) {
      for (let m = 1; m <= 12; m += 1) {
        const month = `${year}-${String(m).padStart(2, '0')}`;
        const { rangeStart, rangeEnd } = visibleRange(month);
        expect(weekdayOf(rangeStart), month).toBe(0);
        expect(dayCount(rangeStart, rangeEnd), month).toBe(42);
        expect(dayCount(rangeStart, rangeEnd)).toBeLessThanOrEqual(62);
        const first = `${month}-01`;
        const last = new Date(Date.UTC(year, m, 0)).toISOString().slice(0, 10);
        expect(rangeStart <= first && last <= rangeEnd, month).toBe(true);
      }
    }
  });
});

describe('shiftMonth / monthOf', () => {
  test('FE-09 F-09 shiftMonth 는 연 경계를 넘긴다', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(shiftMonth('2026-06', 1)).toBe('2026-07');
    expect(shiftMonth('2026-06', -1)).toBe('2026-05');
  });

  test('FE-09 F-09 shiftMonth 는 0 이동과 여러 달 이동도 맞다', () => {
    expect(shiftMonth('2026-12', 0)).toBe('2026-12');
    expect(shiftMonth('2026-12', 13)).toBe('2028-01');
    expect(shiftMonth('2026-01', -13)).toBe('2024-12');
  });

  test('FE-09 monthOf 는 날짜에서 YYYY-MM 을 뽑는다', () => {
    expect(monthOf('2026-12-10')).toBe('2026-12');
    expect(monthOf('2027-01-01')).toBe('2027-01');
  });
});

describe('weekRange / rangeFor / effectiveView', () => {
  test('FE-14 F-09 weekRange: 수요일 입력은 그 주 일~토, 일요일은 그 날 시작, 토요일은 그 주', () => {
    expect(weekRange('2026-12-09')).toEqual({ rangeStart: '2026-12-06', rangeEnd: '2026-12-12' });
    expect(weekRange('2026-12-06')).toEqual({ rangeStart: '2026-12-06', rangeEnd: '2026-12-12' });
    expect(weekRange('2026-12-12')).toEqual({ rangeStart: '2026-12-06', rangeEnd: '2026-12-12' });
  });

  test('FE-14 F-09 weekRange: 연 경계(2027-01-01 → 2026-12-27~2027-01-02)', () => {
    expect(weekRange('2027-01-01')).toEqual({ rangeStart: '2026-12-27', rangeEnd: '2027-01-02' });
  });

  test('FE-14 FR-15 rangeFor: 월=visibleRange / 주=7일 / 일 데스크톱=1일 / 일 모바일=그 주 7일', () => {
    expect(rangeFor('month', '2026-12-10', '2026-12', false)).toEqual(visibleRange('2026-12'));
    expect(rangeFor('week', '2026-12-10', '2026-12', false)).toEqual({
      rangeStart: '2026-12-06',
      rangeEnd: '2026-12-12',
    });
    expect(rangeFor('day', '2026-12-10', '2026-12', false)).toEqual({
      rangeStart: '2026-12-10',
      rangeEnd: '2026-12-10',
    });
    expect(rangeFor('day', '2026-12-10', '2026-12', true)).toEqual({
      rangeStart: '2026-12-06',
      rangeEnd: '2026-12-12',
    });
  });

  test('FE-14 FR-15 rangeFor: 모든 뷰의 범위는 62일 이하', () => {
    for (const view of ['month', 'week', 'day'] as const) {
      for (const mobile of [false, true]) {
        const r = rangeFor(view, '2026-12-10', '2026-12', mobile);
        expect(dayCount(r.rangeStart, r.rangeEnd)).toBeLessThanOrEqual(62);
      }
    }
  });

  test('FE-14 SCR-06 effectiveView: 모바일 week 는 day, 그 외는 그대로', () => {
    expect(effectiveView('week', true)).toBe('day');
    expect(effectiveView('week', false)).toBe('week');
    expect(effectiveView('month', true)).toBe('month');
    expect(effectiveView('day', true)).toBe('day');
    expect(effectiveView('month', false)).toBe('month');
  });
});
