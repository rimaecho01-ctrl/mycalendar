import type { Id, LocalDate, LocalTime, Occurrence, Schedule } from '../../api/types.ts';
import { addDays } from './calendar-range.ts';

export interface FcEvent {
  id: string;
  title: string;
  start: LocalDate;
  end: LocalDate; // 배타적 종료(종료일 다음 날)
  allDay: true;
  extendedProps: {
    schedule: Schedule;
    startTime: LocalTime | null;
    endTime: LocalTime | null;
    order: number;
  };
}

// 모든 회차를 종일로 넘겨 시간대 계산을 없애고, 시간 접두는 회차의 startTime 으로 그린다.
export function toFcEvents(items: readonly Occurrence[]): FcEvent[] {
  return items.map((o, order) => ({
    id: `${o.schedule.id}:${o.startDate}`,
    title: o.schedule.title,
    start: o.startDate,
    end: addDays(o.endDate, 1),
    allDay: true,
    extendedProps: { schedule: o.schedule, startTime: o.startTime, endTime: o.endTime, order },
  }));
}

// 여러 날 회차는 걸친 모든 날짜에 넣고 범위 밖은 버린다. 같은 날은 서버 순서를 유지한다.
export function groupByDate(
  items: readonly Occurrence[],
  rangeStart: LocalDate,
  rangeEnd: LocalDate,
): Map<LocalDate, Occurrence[]> {
  const grouped = new Map<LocalDate, Occurrence[]>();
  for (const o of items) {
    const last = o.endDate < rangeEnd ? o.endDate : rangeEnd;
    for (
      let d = o.startDate > rangeStart ? o.startDate : rangeStart;
      d <= last;
      d = addDays(d, 1)
    ) {
      const list = grouped.get(d);
      if (list) list.push(o);
      else grouped.set(d, [o]);
    }
  }
  return grouped;
}

export const MAX_DOTS = 3;

export function dotsOf(list: readonly Occurrence[]): { dots: ('mine' | Id)[]; extra: number } {
  return {
    dots: list.slice(0, MAX_DOTS).map((o) => (o.schedule.isReadOnly ? o.schedule.ownerId : 'mine')),
    extra: list.length > MAX_DOTS ? list.length : 0,
  };
}

export interface TimeGridEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  extendedProps: FcEvent['extendedProps'];
}

// 주/일 뷰용. timeZone 'UTC' 에 KST 벽시계 값을 그대로 넘기면 화면에 그대로 찍힌다(오프셋 없는 문자열).
export function toTimeGridEvents(items: readonly Occurrence[]): TimeGridEvent[] {
  return items.map((o, order) => {
    const timed = o.startTime !== null && o.endTime !== null;
    return {
      id: `${o.schedule.id}:${o.startDate}`,
      title: o.schedule.title,
      start: timed ? `${o.startDate}T${o.startTime}:00` : o.startDate,
      end: timed ? `${o.endDate}T${o.endTime}:00` : addDays(o.endDate, 1),
      allDay: !timed,
      extendedProps: { schedule: o.schedule, startTime: o.startTime, endTime: o.endTime, order },
    };
  });
}

// FC 가 준 Date(UTC 필드 = KST 벽시계)를 날짜·시각으로. 종일 줄 클릭은 time 없음.
export function slotClickTarget(
  date: Date,
  allDay: boolean,
): { date: LocalDate; time?: LocalTime } {
  const iso = date.toISOString();
  return allDay ? { date: iso.slice(0, 10) } : { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}
