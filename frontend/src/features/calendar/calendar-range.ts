import type { LocalDate } from '../../api/types.ts';

export type MonthKey = string; // 'YYYY-MM'

const DAY_MS = 86_400_000;
const VISIBLE_DAYS = 42; // 일요일 시작 6주(서버 상한 62일 이하)

const toUtc = (date: LocalDate): number => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
};
const fromUtc = (ms: number): LocalDate => new Date(ms).toISOString().slice(0, 10);

export const addDays = (date: LocalDate, days: number): LocalDate =>
  fromUtc(toUtc(date) + days * DAY_MS);

export const monthOf = (date: LocalDate): MonthKey => date.slice(0, 7);

export function shiftMonth(month: MonthKey, delta: number): MonthKey {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

// FullCalendar 가 그리는 격자(일요일 시작, 항상 6주)와 같은 범위다. datesSet 에 의존하지 않는다.
export function visibleRange(month: MonthKey): { rangeStart: LocalDate; rangeEnd: LocalDate } {
  const first = `${month}-01`;
  const weekday = new Date(toUtc(first)).getUTCDay();
  const rangeStart = addDays(first, -weekday);
  return { rangeStart, rangeEnd: addDays(rangeStart, VISIBLE_DAYS - 1) };
}

export type CalendarView = 'month' | 'week' | 'day';
type Range = { rangeStart: LocalDate; rangeEnd: LocalDate };

// date 가 속한 일~토 7일.
export function weekRange(date: LocalDate): Range {
  const rangeStart = addDays(date, -new Date(toUtc(date)).getUTCDay());
  return { rangeStart, rangeEnd: addDays(rangeStart, 6) };
}

// 모바일 일 뷰는 막대 점·재조회 방지를 위해 그 주 7일을 조회한다.
export function rangeFor(
  view: CalendarView,
  date: LocalDate,
  month: MonthKey,
  mobile: boolean,
): Range {
  if (view === 'month') return visibleRange(month);
  if (view === 'week' || mobile) return weekRange(date);
  return { rangeStart: date, rangeEnd: date };
}

// 모바일에는 주 뷰가 없다(W-05). 상태는 보존하고 화면만 일 뷰로 보인다.
export const effectiveView = (view: CalendarView, mobile: boolean): CalendarView =>
  mobile && view === 'week' ? 'day' : view;
