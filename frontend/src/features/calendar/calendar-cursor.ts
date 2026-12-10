import type { LocalDate } from '../../api/types.ts';
import { addDays, monthOf, shiftMonth } from './calendar-range.ts';
import type { CalendarView, MonthKey } from './calendar-range.ts';

// month 는 date 와 따로 둔다: 모바일 월 뷰에서 다른 달 날짜를 골라도 월은 그대로다.
export interface CalendarCursor {
  view: CalendarView;
  date: LocalDate;
  month: MonthKey;
}

export function moveCursor(c: CalendarCursor, delta: -1 | 1, today: LocalDate): CalendarCursor {
  if (c.view === 'month') {
    const month = shiftMonth(c.month, delta);
    const date =
      monthOf(c.date) === month ? c.date : monthOf(today) === month ? today : `${month}-01`;
    return { ...c, month, date };
  }
  const date = addDays(c.date, c.view === 'week' ? delta * 7 : delta);
  return { ...c, date, month: monthOf(date) };
}

export const goToday = (c: CalendarCursor, today: LocalDate): CalendarCursor => ({
  ...c,
  date: today,
  month: monthOf(today),
});

export const changeView = (c: CalendarCursor, view: CalendarView): CalendarCursor => ({
  ...c,
  view,
});

export const selectDate = (c: CalendarCursor, date: LocalDate): CalendarCursor => ({
  ...c,
  date,
  month: c.view === 'month' ? c.month : monthOf(date),
});
