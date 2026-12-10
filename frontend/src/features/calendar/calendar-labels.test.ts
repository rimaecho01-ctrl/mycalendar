import { describe, expect, test } from 'vitest';
import { NAV_LABELS, dayButtonLabel, toolbarTitle } from './calendar-labels';

describe('toolbarTitle', () => {
  test('FE-14 FR-15 월: 2026년 12월', () => {
    expect(toolbarTitle('month', '2026-12-10', '2026-12')).toBe('2026년 12월');
    expect(toolbarTitle('month', '2027-01-02', '2026-12')).toBe('2026년 12월');
  });

  test('FE-14 FR-15 주: MM.DD ~ MM.DD, 해를 넘겨도 해는 생략', () => {
    expect(toolbarTitle('week', '2026-12-10', '2026-12')).toBe('12.06 ~ 12.12');
    expect(toolbarTitle('week', '2026-12-29', '2026-12')).toBe('12.27 ~ 01.02');
  });

  test('FE-14 FR-15 일: 2026년 12월 9일 (수)', () => {
    expect(toolbarTitle('day', '2026-12-09', '2026-12')).toBe('2026년 12월 9일 (수)');
    expect(toolbarTitle('day', '2026-12-10', '2026-12')).toBe('2026년 12월 10일 (목)');
  });
});

test('FE-14 FR-15 NAV_LABELS 3종', () => {
  expect(NAV_LABELS.month).toEqual({ prev: '이전 달', next: '다음 달' });
  expect(NAV_LABELS.week).toEqual({ prev: '이전 주', next: '다음 주' });
  expect(NAV_LABELS.day).toEqual({ prev: '이전 날', next: '다음 날' });
});

test('FE-14 FR-15 dayButtonLabel: 0건은 날짜만, N건은 건수 포함', () => {
  expect(dayButtonLabel('2026-12-09', 0)).toBe('12월 9일 (수)');
  expect(dayButtonLabel('2026-12-09', 2)).toBe('12월 9일 (수), 2건');
});
