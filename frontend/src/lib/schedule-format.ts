import type { LocalDate, LocalTime, Recurrence, RecurrenceFrequency } from '../api/types.ts';
import { formatLocalDateWithDay } from './kst.ts';

export interface SchedulePeriod {
  startDate: LocalDate;
  startTime: LocalTime | null;
  endDate: LocalDate;
  endTime: LocalTime | null;
}

// 서버가 준 날짜·시간을 그대로 이어 붙인다(L-09). 시간대 변환은 하지 않는다.
// 상세: '2026-12-08(화) 09:00 ~ 18:00 KST', 여러 날 '… ~ 2026-12-09(수) 10:00 KST', 종일 '2026-12-08(화) 종일'.
export function formatDetailPeriod(p: SchedulePeriod): string {
  const start = formatLocalDateWithDay(p.startDate);
  const end = formatLocalDateWithDay(p.endDate);
  const sameDay = p.startDate === p.endDate;
  if (p.startTime === null || p.endTime === null) {
    return sameDay ? `${start} 종일` : `${start} ~ ${end} 종일`; // [가정] 여러 날 종일
  }
  return sameDay
    ? `${start} ${p.startTime} ~ ${p.endTime} KST`
    : `${start} ${p.startTime} ~ ${end} ${p.endTime} KST`;
}

// 목록 행: 'MM-DD(화) 09:00~18:00' / 'MM-DD(수) 종일'. [가정] 연도 생략.
export function formatRowPeriod(p: SchedulePeriod): string {
  const short = (d: LocalDate) => formatLocalDateWithDay(d).slice(5);
  const start = short(p.startDate);
  const end = short(p.endDate);
  const sameDay = p.startDate === p.endDate;
  if (p.startTime === null || p.endTime === null) {
    return sameDay ? `${start} 종일` : `${start}~${end} 종일`;
  }
  return sameDay
    ? `${start} ${p.startTime}~${p.endTime}`
    : `${start} ${p.startTime}~${end} ${p.endTime}`;
}

export const FREQUENCY_LABEL: Record<RecurrenceFrequency, string> = {
  DAILY: '매일',
  WEEKLY: '매주',
  MONTHLY: '매월',
  YEARLY: '매년',
};

// SCR-04/08 반복 표시. 서버 값을 라벨로만 바꾼다(L-09).
export const formatRecurrence = (r: Recurrence | null): string =>
  r ? `↻ ${FREQUENCY_LABEL[r.frequency]}` : '';

export const formatRecurrenceUntil = (r: Recurrence): string =>
  r.until ? `종료 ${r.until}` : '무기한';
