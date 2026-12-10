import type { LocalDate } from '../../api/types.ts';
import { weekRange } from './calendar-range.ts';
import type { CalendarView, MonthKey } from './calendar-range.ts';

const DAY_NAMES = '일월화수목금토';

const parts = (date: LocalDate) => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return { y, m, d, w: DAY_NAMES[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]! };
};
const mmdd = (date: LocalDate) => date.slice(5).replace('-', '.');

export const NAV_LABELS: Record<CalendarView, { prev: string; next: string }> = {
  month: { prev: '이전 달', next: '다음 달' },
  week: { prev: '이전 주', next: '다음 주' },
  day: { prev: '이전 날', next: '다음 날' },
};

export const dayTitle = (date: LocalDate): string => {
  const { y, m, d, w } = parts(date);
  return `${y}년 ${m}월 ${d}일 (${w})`;
};

export function toolbarTitle(view: CalendarView, date: LocalDate, month: MonthKey): string {
  if (view === 'month') {
    const [y, m] = month.split('-');
    return `${y}년 ${Number(m)}월`;
  }
  if (view === 'day') return dayTitle(date);
  const { rangeStart, rangeEnd } = weekRange(date);
  return `${mmdd(rangeStart)} ~ ${mmdd(rangeEnd)}`;
}

export function dayButtonLabel(date: LocalDate, count: number): string {
  const { m, d, w } = parts(date);
  return `${m}월 ${d}일 (${w})${count ? `, ${count}건` : ''}`;
}
