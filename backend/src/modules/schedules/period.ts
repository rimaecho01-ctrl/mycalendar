// 시각은 KST 로컬 문자열 'YYYY-MM-DDTHH:mm'. 고정 폭이라 문자열 비교 = 시각 비교. Date·OS 시간대 미사용(P-06).
export type Period = {
  startDate: string;
  startTime: string | null;
  endDate: string;
  endTime: string | null;
};

export type PeriodViolation =
  | { field: 'endTime'; reason: 'TIME_PAIR_REQUIRED' }
  | { field: 'endDate'; reason: 'PERIOD_END_BEFORE_START' };

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** 양끝 포함 일수. OS 시간대와 무관하게 UTC 날짜로만 계산한다. */
export function daysInclusive(from: string, to: string): number {
  const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
  return (ms(to) - ms(from)) / 86_400_000 + 1;
}

export function toStartInstant(p: Period): string {
  return `${p.startDate}T${p.startTime ?? '00:00'}`;
}

export function toEndInstant(p: Period): string {
  return p.endTime ? `${p.endDate}T${p.endTime}` : `${addDays(p.endDate, 1)}T00:00`;
}

/** BR-09(시간 짝) 먼저, 그다음 BR-08(기간 순서). DB CHECK와 같이 time이 없으면 00:00으로 비교. */
export function validatePeriod(p: Period): PeriodViolation | null {
  if ((p.startTime === null) !== (p.endTime === null)) {
    return { field: 'endTime', reason: 'TIME_PAIR_REQUIRED' };
  }
  const start = `${p.startDate}T${p.startTime ?? '00:00'}`;
  const end = `${p.endDate}T${p.endTime ?? '00:00'}`;
  return end < start ? { field: 'endDate', reason: 'PERIOD_END_BEFORE_START' } : null;
}

export type Frequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
export type Recurrence = { frequency: Frequency; until: string | null };

// BR-46: 한 회차 길이 상한(일). 종일은 양끝 포함 일수, 시간 일정은 종료-시작.
export const RECURRENCE_MAX_DAYS: Record<Frequency, number> = {
  DAILY: 1,
  WEEKLY: 7,
  MONTHLY: 28,
  YEARLY: 365,
};

export type RecurrenceViolation =
  | { field: 'recurrence.until'; reason: 'RECURRENCE_UNTIL_BEFORE_START' }
  | { field: 'recurrence.frequency'; reason: 'RECURRENCE_PERIOD_EXCEEDS_FREQUENCY' };

const instantMs = (i: string) => Date.parse(`${i}:00Z`);

/** 'YYYY-MM-DDTHH:mm'에 n분을 더한다. UTC 산술이라 OS 시간대와 무관. */
export function addMinutes(instant: string, n: number): string {
  return new Date(instantMs(instant) + n * 60_000).toISOString().slice(0, 16);
}

export const minutesBetween = (a: string, b: string): number =>
  (instantMs(b) - instantMs(a)) / 60_000;

/** 날짜 차이(to - from, 음수 가능). */
export const daysBetween = (from: string, to: string): number => daysInclusive(from, to) - 1;

/** BR-44(until >= 시작일) 다음 BR-46(기간 <= 주기). validatePeriod 통과를 전제한다. */
export function validateRecurrence(p: Period, r: Recurrence | null): RecurrenceViolation | null {
  if (r === null) return null;
  if (r.until !== null && r.until < p.startDate) {
    return { field: 'recurrence.until', reason: 'RECURRENCE_UNTIL_BEFORE_START' };
  }
  const length = minutesBetween(toStartInstant(p), toEndInstant(p));
  return length > RECURRENCE_MAX_DAYS[r.frequency] * 1440
    ? { field: 'recurrence.frequency', reason: 'RECURRENCE_PERIOD_EXCEEDS_FREQUENCY' }
    : null;
}
