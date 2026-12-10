import { useEffect } from 'react';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { QueryKey } from '@tanstack/react-query';
import { ApiError } from '../../api/api-error.ts';
import { getSchedule, listSchedules } from '../../api/schedules.ts';
import type { Id, ListOccurrencesParams, ListSchedulesParams, Schedule } from '../../api/types.ts';
import { logger } from '../../lib/logger.ts';

export const SCHEDULES_KEY = ['schedules'] as const;
export const OCCURRENCES_KEY = ['occurrences'] as const;
export const APPROVED_OWNERS_KEY = ['share-requests', 'requester', 'APPROVED'] as const;
export const SCHEDULE_INVALIDATION_KEYS: readonly QueryKey[] = [SCHEDULES_KEY, OCCURRENCES_KEY];

export type ScheduleListFilter = Omit<ListSchedulesParams, 'offset' | 'limit'>;
export type OccurrenceRangeQuery = ListOccurrencesParams;

export const scheduleDetailKey = (id: Id) => ['schedules', 'detail', id] as const;
export const scheduleListKey = (p: ScheduleListFilter) => ['schedules', 'list', p] as const;
export const occurrenceRangeKey = (r: OccurrenceRangeQuery) => ['occurrences', 'range', r] as const;

export const SCHEDULE_PAGE_LIMIT = 50;

// 제목·설명·요청 본문은 남기지 않는다.
export function logScheduleError(label: string, error: unknown): void {
  if (error instanceof ApiError) logger.warn(label, error.status, error.code);
  else logger.warn(label);
}

// 오류가 새로 생길 때(errorUpdatedAt 변경)만 기록한다.
export function useLogQueryError(label: string, error: unknown, errorUpdatedAt: number): void {
  useEffect(() => {
    if (errorUpdatedAt === 0) return;
    logScheduleError(label, error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errorUpdatedAt]);
}

// enabled=false 는 삭제 직후 캐시를 지운 쿼리가 다시 만들어져 404 를 부르지 않게 하는 용도다.
export function useSchedule(id: Id, enabled = true) {
  const query = useQuery({
    queryKey: scheduleDetailKey(id),
    queryFn: () => getSchedule(id),
    retry: false,
    enabled,
  });
  useLogQueryError('일정 상세 조회 실패', query.error, query.errorUpdatedAt);
  return query;
}

export function useScheduleList(filter: ScheduleListFilter, enabled = true) {
  const query = useInfiniteQuery({
    queryKey: scheduleListKey(filter),
    queryFn: ({ pageParam }) =>
      listSchedules({ ...filter, limit: SCHEDULE_PAGE_LIMIT, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last) =>
      last.page.offset + last.items.length < last.page.totalCount
        ? last.page.offset + last.page.limit
        : undefined,
    placeholderData: keepPreviousData,
    retry: false,
    enabled,
  });
  useLogQueryError('일정 목록 조회 실패', query.error, query.errorUpdatedAt);
  const items: Schedule[] = query.data?.pages.flatMap((p) => p.items) ?? [];
  const totalCount = query.data?.pages[0]?.page.totalCount ?? 0;
  return { ...query, items, totalCount };
}
