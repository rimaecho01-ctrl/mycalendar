import type { KstLocal } from '../../lib/time.ts';
import { toEndInstant, toStartInstant, type Period, type Recurrence } from './period.ts';
import { lastOccurrence } from './recurrence.ts';

export type ProgressStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'OVERDUE' | 'DONE';
export type ProgressInput = Period & { completed: boolean; recurrence?: Recurrence | null };

/** 도메인 5.1: 완료 → DONE, now < 시작 → NOT_STARTED, now < 종료 → IN_PROGRESS, 그 외 OVERDUE.
 * 반복(BR-35): 시리즈 단위 1개 값. 종료 = until 있으면 마지막 회차 종료, 없으면 종료 없음(OVERDUE 불가). */
export function getProgressStatus(s: ProgressInput, now: KstLocal): ProgressStatus {
  if (s.completed) return 'DONE';
  const t = `${now.date}T${now.time}`;
  if (t < toStartInstant(s)) return 'NOT_STARTED';
  if (s.recurrence && s.recurrence.until === null) return 'IN_PROGRESS';
  return t < toEndInstant(lastOccurrence(s) ?? s) ? 'IN_PROGRESS' : 'OVERDUE';
}
