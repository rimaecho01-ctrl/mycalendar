import { describe, expect, test } from 'vitest';
import {
  changeView,
  goToday,
  moveCursor,
  selectDate,
  type CalendarCursor,
} from './calendar-cursor';

const TODAY = '2026-12-10';
const cur = (over: Partial<CalendarCursor> = {}): CalendarCursor => ({
  view: 'month',
  date: TODAY,
  month: '2026-12',
  ...over,
});

describe('moveCursor 월', () => {
  test('FE-14 F-09 다음 달이 오늘이 속한 달이면 오늘, 아니면 1일(연 경계 포함)', () => {
    expect(moveCursor(cur(), 1, TODAY)).toEqual(cur({ date: '2027-01-01', month: '2027-01' }));
    expect(moveCursor(cur({ date: '2027-01-01', month: '2027-01' }), -1, TODAY)).toEqual(
      cur({ date: TODAY, month: '2026-12' }),
    );
    expect(moveCursor(cur(), -1, TODAY)).toEqual(cur({ date: '2026-11-01', month: '2026-11' }));
  });

  test('FE-14 F-09 선택일이 이미 새 달 안이면 유지한다(모바일 격자 선택 후)', () => {
    const c = cur({ date: '2027-01-15', month: '2026-12' });
    expect(moveCursor(c, 1, TODAY)).toEqual(cur({ date: '2027-01-15', month: '2027-01' }));
  });
});

describe('moveCursor 주·일', () => {
  test('FE-14 F-09 주는 ±7일이고 month 가 새 날짜를 따라간다', () => {
    expect(moveCursor(cur({ view: 'week' }), 1, TODAY)).toEqual(
      cur({ view: 'week', date: '2026-12-17' }),
    );
    expect(moveCursor(cur({ view: 'week', date: '2026-12-29' }), 1, TODAY)).toEqual(
      cur({ view: 'week', date: '2027-01-05', month: '2027-01' }),
    );
    expect(
      moveCursor(cur({ view: 'week', date: '2026-12-03', month: '2026-12' }), -1, TODAY),
    ).toEqual(cur({ view: 'week', date: '2026-11-26', month: '2026-11' }));
  });

  test('FE-14 F-09 일은 ±1일이고 month 가 따라간다', () => {
    expect(moveCursor(cur({ view: 'day' }), 1, TODAY).date).toBe('2026-12-11');
    expect(moveCursor(cur({ view: 'day' }), -1, TODAY).date).toBe('2026-12-09');
    expect(moveCursor(cur({ view: 'day', date: '2026-12-31' }), 1, TODAY)).toEqual(
      cur({ view: 'day', date: '2027-01-01', month: '2027-01' }),
    );
  });
});

describe('goToday / changeView / selectDate', () => {
  test('FE-14 SCR-06 goToday 는 뷰를 유지하고 오늘·오늘의 달로', () => {
    expect(goToday(cur({ view: 'week', date: '2027-02-03', month: '2027-02' }), TODAY)).toEqual(
      cur({ view: 'week' }),
    );
  });

  test('FE-14 ST-10 changeView 는 date·month 를 유지한다', () => {
    const c = cur({ date: '2026-12-17', month: '2026-12' });
    expect(changeView(c, 'week')).toEqual({ ...c, view: 'week' });
    expect(changeView(changeView(c, 'day'), 'month')).toEqual(c);
  });

  test('FE-14 W-05 selectDate: 월 뷰는 month 불변, 주·일 뷰는 month 가 따라간다', () => {
    expect(selectDate(cur(), '2027-01-02')).toEqual(cur({ date: '2027-01-02', month: '2026-12' }));
    expect(selectDate(cur({ view: 'day' }), '2027-01-02')).toEqual(
      cur({ view: 'day', date: '2027-01-02', month: '2027-01' }),
    );
    expect(selectDate(cur({ view: 'week' }), '2026-12-12').month).toBe('2026-12');
  });
});
