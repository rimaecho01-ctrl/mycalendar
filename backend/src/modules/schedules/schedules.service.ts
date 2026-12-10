import { pool, withTransaction } from '../../db.ts';
import { AppError } from '../../lib/errors.ts';
import { nowKst, toKstIso, type KstLocal } from '../../lib/time.ts';
import { logger } from '../../lib/logger.ts';
import {
  addDays,
  addMinutes,
  daysBetween,
  minutesBetween,
  toEndInstant,
  toStartInstant,
  validatePeriod,
  validateRecurrence,
  type Recurrence,
} from './period.ts';
import { getProgressStatus, type ProgressStatus } from './progress.ts';
import * as shareRepo from '../share-requests/share-requests.repo.ts';
import { expandOccurrences, overlapsSeries } from './recurrence.ts';
import type { SharedScheduleRow } from './schedule-row.ts';
import { compareSchedules } from './schedule-sort.ts';
import * as repo from './schedules.repo.ts';
import type {
  ScheduleCreateInput,
  ScheduleListQuery,
  ScheduleMoveInput,
  ScheduleUpdateInput,
} from './schedules.schema.ts';

export type Schedule = {
  id: number;
  ownerId: number;
  owner: { id: number; email: string; displayName: string };
  isReadOnly: boolean;
  categoryId: number | null; // 공유 일정은 null(APQ-11)
  categoryName: string | null;
  title: string;
  description: string | null;
  startDate: string;
  startTime: string | null;
  endDate: string;
  endTime: string | null;
  completed: boolean;
  progressStatus: ProgressStatus;
  recurrence: Recurrence | null;
  createdAt: string;
  updatedAt: string;
};

const hhmm = (t: string | null) => (t === null ? null : t.slice(0, 5));

function toSchedule(r: repo.ScheduleRow | SharedScheduleRow, now: KstLocal): Schedule {
  const own = 'categoryId' in r;
  const period = {
    startDate: r.startDate,
    startTime: hhmm(r.startTime),
    endDate: r.endDate,
    endTime: hhmm(r.endTime),
  };
  return {
    id: r.id,
    ownerId: r.ownerId,
    owner: { id: r.ownerId, email: r.ownerEmail, displayName: r.ownerDisplayName },
    isReadOnly: !own,
    categoryId: own ? r.categoryId : null,
    categoryName: own ? r.categoryName : null,
    title: r.title,
    description: r.description,
    ...period,
    completed: r.completed,
    progressStatus: getProgressStatus(
      { ...period, completed: r.completed, recurrence: r.recurrence },
      now,
    ),
    recurrence: r.recurrence,
    createdAt: toKstIso(r.createdAt),
    updatedAt: toKstIso(r.updatedAt),
  };
}

function assertPeriod(p: repo.ScheduleValues): void {
  const violation = validatePeriod(p) ?? validateRecurrence(p, p.recurrence);
  if (violation) throw new AppError('VALIDATION_FAILED', { details: [violation] });
}

// 남의/없는 카테고리는 복합 FK 위반으로 판정한다(가정 A-9)
function mapCategoryFk(err: unknown): never {
  const e = err as { code?: string; constraint?: string };
  if (e.code === '23503' && e.constraint === 'schedules_category_fk') {
    throw new AppError('CATEGORY_NOT_FOUND');
  }
  throw err;
}

export async function createSchedule(
  userId: number,
  input: ScheduleCreateInput,
  now: KstLocal = nowKst(),
): Promise<Schedule> {
  assertPeriod(input);
  let id: number;
  try {
    id = await repo.insertSchedule(pool, userId, input);
  } catch (err) {
    return mapCategoryFk(err);
  }
  return toSchedule((await repo.findSchedule(pool, userId, id))!, now);
}

export async function getSchedule(
  userId: number,
  scheduleId: number,
  now: KstLocal = nowKst(),
): Promise<Schedule> {
  const row =
    (await repo.findSchedule(pool, userId, scheduleId)) ??
    (await shareRepo.findVisibleSharedSchedules(pool, userId, { scheduleId }))[0];
  if (!row) throw new AppError('SCHEDULE_NOT_FOUND');
  return toSchedule(row, now);
}

export type VisibleFilter = {
  ownerIds?: number[];
  categoryIds?: number[];
  rangeStart?: string;
  rangeEnd?: string;
};

// 목록·캘린더 공용 후보: 내 일정(소유자 필터에 나 포함 시) + 공유 일정(BR-24: 매 조회 SQL로 확인).
// categoryIds는 내 일정에만 적용(BR-32).
export async function collectVisible(
  userId: number,
  f: VisibleFilter,
  now: KstLocal,
): Promise<Schedule[]> {
  const [own, shared] = await Promise.all([
    !f.ownerIds || f.ownerIds.includes(userId)
      ? repo.listOwnSchedules(pool, userId, { categoryIds: f.categoryIds, rangeEnd: f.rangeEnd })
      : [],
    shareRepo.findVisibleSharedSchedules(pool, userId, {
      ownerIds: f.ownerIds,
      rangeEnd: f.rangeEnd,
    }),
  ]);
  return [...own, ...shared].map((r) => toSchedule(r, now));
}

export const rangeOf = (q: { rangeStart?: string; rangeEnd?: string }) =>
  q.rangeStart !== undefined && q.rangeEnd !== undefined
    ? { start: q.rangeStart, end: q.rangeEnd }
    : null;

export async function listSchedules(
  userId: number,
  q: ScheduleListQuery,
  now: KstLocal = nowKst(),
): Promise<{
  items: Schedule[];
  page: { limit: number; offset: number; totalCount: number };
}> {
  const range = rangeOf(q);
  const all = (await collectVisible(userId, q, now))
    .filter((s) => !q.progressStatuses || q.progressStatuses.includes(s.progressStatus))
    .filter((s) => !range || overlapsSeries(s, range)) // PA-07: 앱 판정 후 자른다
    .sort(compareSchedules(q.sort, q.direction));
  return {
    items: all.slice(q.offset, q.offset + q.limit),
    page: { limit: q.limit, offset: q.offset, totalCount: all.length },
  };
}

// 완료 표시·해제도 이 경로(PATCH { completed }, APQ-17). 잠금 안에서 병합·검증·저장해 동시 PATCH에도 기간 규칙 유지(T-06).
export async function updateSchedule(
  userId: number,
  scheduleId: number,
  input: ScheduleUpdateInput,
  now: KstLocal = nowKst(),
): Promise<Schedule> {
  try {
    return await withTransaction(async (client) => {
      const cur = await repo.findSchedule(client, userId, scheduleId, { forUpdate: true });
      if (!cur) throw new AppError('SCHEDULE_NOT_FOUND');
      const merged: repo.ScheduleValues = {
        title: cur.title,
        description: cur.description,
        categoryId: cur.categoryId,
        startDate: cur.startDate,
        startTime: hhmm(cur.startTime),
        endDate: cur.endDate,
        endTime: hhmm(cur.endTime),
        completed: cur.completed,
        recurrence: cur.recurrence,
        ...input,
      };
      assertPeriod(merged);
      await repo.updateSchedule(client, userId, scheduleId, merged);
      return toSchedule((await repo.findSchedule(client, userId, scheduleId))!, now);
    });
  } catch (err) {
    return mapCategoryFk(err);
  }
}

export async function deleteSchedule(userId: number, scheduleId: number): Promise<void> {
  if (!(await repo.deleteSchedule(pool, userId, scheduleId))) {
    throw new AppError('SCHEDULE_NOT_FOUND');
  }
}

// BR-18/36: 회차를 끌어 옮기면 시리즈 전체가 d일 이동(F-03: 대체일이 아닌 원 시작일 기준). 겹침은 허용(BR-45).
export async function moveSchedule(
  userId: number,
  scheduleId: number,
  input: ScheduleMoveInput,
  now: KstLocal = nowKst(),
  reqId?: string,
): Promise<Schedule> {
  const { schedule, dayDelta } = await withTransaction(async (client) => {
    const cur = await repo.findSchedule(client, userId, scheduleId, { forUpdate: true });
    if (!cur) throw new AppError('SCHEDULE_NOT_FOUND');
    const s = {
      startDate: cur.startDate,
      startTime: hhmm(cur.startTime),
      endDate: cur.endDate,
      endTime: hhmm(cur.endTime),
      recurrence: cur.recurrence,
    };
    const occ = input.occurrenceStartDate;
    if (!expandOccurrences(s, { start: occ, end: occ }).some((o) => o.startDate === occ)) {
      throw new AppError('VALIDATION_FAILED', {
        details: [{ field: 'occurrenceStartDate', reason: 'OCCURRENCE_NOT_FOUND' }],
      });
    }
    if (s.startTime === null && input.targetStartTime !== undefined) {
      throw new AppError('VALIDATION_FAILED', {
        details: [{ field: 'targetStartTime', reason: 'ALL_DAY_CONVERSION_NOT_ALLOWED' }],
      });
    }
    const d = daysBetween(occ, input.targetStartDate);
    const startDate = addDays(s.startDate, d);
    let endDate = addDays(s.endDate, d);
    let { startTime, endTime } = s;
    if (startTime !== null) {
      startTime = input.targetStartTime ?? startTime;
      const end = addMinutes(
        `${startDate}T${startTime}`,
        minutesBetween(toStartInstant(s), toEndInstant(s)),
      );
      endDate = end.slice(0, 10);
      endTime = end.slice(11, 16);
    }
    const recurrence = s.recurrence && {
      frequency: s.recurrence.frequency,
      until: s.recurrence.until && addDays(s.recurrence.until, d),
    };
    const moved: repo.ScheduleValues = {
      title: cur.title,
      description: cur.description,
      categoryId: cur.categoryId,
      completed: cur.completed,
      startDate,
      startTime,
      endDate,
      endTime,
      recurrence,
    };
    assertPeriod(moved);
    await repo.updateSchedule(client, userId, scheduleId, moved);
    return {
      schedule: toSchedule((await repo.findSchedule(client, userId, scheduleId))!, now),
      dayDelta: d,
    };
  });
  logger.info(
    { reqId, userId, scheduleId, dayDelta, recurring: schedule.recurrence !== null },
    'schedule.moved',
  );
  return schedule;
}
