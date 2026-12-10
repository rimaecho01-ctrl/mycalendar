import { addDays, daysBetween, type Period, type Recurrence } from './period.ts';

export type DateRange = { start: string; end: string };
export type SeriesInput = Period & { recurrence?: Recurrence | null };

// BR-28: 양끝 포함, 날짜 문자열 비교
export const overlapsRange = (p: Period, range: DateRange): boolean =>
  p.startDate <= range.end && p.endDate >= range.start;

const monthIndex = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;

// 주기 한 단계(일 또는 월)
const STEP = { DAILY: 1, WEEKLY: 7, MONTHLY: 1, YEARLY: 12 } as const;

/** k번째 회차 시작일. 시리즈 원 시작일(anchor) 기준이며, 없는 날은 그 달 말일로 대체(BR-16). */
function nthStart(anchor: string, r: Recurrence, k: number): string {
  if (r.frequency === 'DAILY' || r.frequency === 'WEEKLY') {
    return addDays(anchor, k * STEP[r.frequency]);
  }
  const total = monthIndex(anchor) + k * STEP[r.frequency];
  const y = Math.floor(total / 12);
  const m = total % 12;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const day = Math.min(Number(anchor.slice(8, 10)), lastDay);
  return `${String(y).padStart(4, '0')}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** 시작일이 date 이후(>=)일 수 있는 가장 작은 k의 안전한 하한(조금 이르게 잡는다). */
function kFloor(anchor: string, r: Recurrence, date: string): number {
  const diff =
    r.frequency === 'DAILY' || r.frequency === 'WEEKLY'
      ? daysBetween(anchor, date)
      : monthIndex(date) - monthIndex(anchor) - 1;
  return Math.max(0, Math.floor(diff / STEP[r.frequency]));
}

const periodOf = (s: Period, startDate: string): Period => ({
  startDate,
  startTime: s.startTime,
  endDate: addDays(startDate, daysBetween(s.startDate, s.endDate)),
  endTime: s.endTime,
});

function* occurrences(s: SeriesInput, range: DateRange | null): Generator<Period> {
  const first = periodOf(s, s.startDate);
  const r = s.recurrence ?? null;
  if (range === null || r === null) {
    if (range === null || overlapsRange(first, range)) yield first;
    return;
  }
  const limit = r.until !== null && r.until < range.end ? r.until : range.end;
  const span = daysBetween(s.startDate, s.endDate);
  for (let k = kFloor(s.startDate, r, addDays(range.start, -span)); ; k++) {
    const startDate = nthStart(s.startDate, r, k);
    if (startDate > limit) return;
    const o = periodOf(s, startDate);
    if (overlapsRange(o, range)) yield o;
  }
}

/** range가 null이면 목록용 첫 회차 1개(BR-14). 반복 없으면 첫 회차만 판정. */
export const expandOccurrences = (s: SeriesInput, range: DateRange | null): Period[] => [
  ...occurrences(s, range),
];

/** 목록 필터용: 첫 겹침에서 멈춘다. */
export const overlapsSeries = (s: SeriesInput, range: DateRange): boolean =>
  !occurrences(s, range).next().done;

/** until이 있을 때만 마지막 회차(시작일 <= until 중 마지막). */
export function lastOccurrence(s: SeriesInput): Period | null {
  const r = s.recurrence;
  if (!r || r.until === null) return null;
  let k = kFloor(s.startDate, r, r.until);
  while (nthStart(s.startDate, r, k + 1) <= r.until) k++;
  while (k > 0 && nthStart(s.startDate, r, k) > r.until) k--;
  return periodOf(s, nthStart(s.startDate, r, k));
}
