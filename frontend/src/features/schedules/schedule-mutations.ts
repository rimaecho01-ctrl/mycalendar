import { useMutation, useQueryClient } from '@tanstack/react-query';
import { isApiError } from '../../api/api-error.ts';
import { createSchedule, deleteSchedule, updateSchedule } from '../../api/schedules.ts';
import type { Id, Schedule, ScheduleCreateInput, ScheduleUpdateInput } from '../../api/types.ts';
import { useToast } from '../../components/useToast.ts';
import { invalidateKeys } from '../categories/categories-query.ts';
import { applyCompleted } from './schedule-cache.ts';
import {
  OCCURRENCES_KEY,
  SCHEDULE_INVALIDATION_KEYS,
  SCHEDULES_KEY,
  logScheduleError,
  scheduleDetailKey,
} from './schedules-query.ts';

export const COMPLETE_FAILURE_MESSAGE = '완료 표시를 저장하지 못했습니다.';

export function useCreateSchedule() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: ScheduleCreateInput) => createSchedule(input),
    retry: false,
    onSuccess: () => void invalidateKeys(client, SCHEDULE_INVALIDATION_KEYS),
  });
}

export function useUpdateSchedule(id: Id) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: ScheduleUpdateInput) => updateSchedule(id, input),
    retry: false,
    onSuccess: (saved) => {
      client.setQueryData(scheduleDetailKey(id), saved);
      void invalidateKeys(client, SCHEDULE_INVALIDATION_KEYS);
    },
  });
}

// [가정] 이미 없는 일정(404)을 지우는 것은 성공으로 본다.
export function useDeleteSchedule(id: Id) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      try {
        await deleteSchedule(id);
      } catch (error) {
        if (!isApiError(error, 'SCHEDULE_NOT_FOUND')) throw error;
      }
    },
    retry: false,
    onSuccess: () => {
      client.removeQueries({ queryKey: scheduleDetailKey(id) });
      void invalidateKeys(client, SCHEDULE_INVALIDATION_KEYS);
    },
  });
}

type Snapshot = [readonly unknown[], unknown][];

// 즉시 저장(낙관적). 실패하면 되돌리고 토스트, 끝나면 서버 값으로 다시 가져온다.
export function useToggleCompleted() {
  const client = useQueryClient();
  const toast = useToast();
  const mutation = useMutation({
    mutationFn: ({ id, completed }: { id: Id; completed: boolean }) =>
      updateSchedule(id, { completed }),
    retry: false,
    onMutate: async ({ id, completed }) => {
      await Promise.all([
        client.cancelQueries({ queryKey: SCHEDULES_KEY }),
        client.cancelQueries({ queryKey: OCCURRENCES_KEY }),
      ]);
      const snapshot: Snapshot = [
        ...client.getQueriesData({ queryKey: SCHEDULES_KEY }),
        ...client.getQueriesData({ queryKey: OCCURRENCES_KEY }),
      ];
      for (const [key, data] of snapshot) {
        if (data !== undefined) client.setQueryData(key, applyCompleted(key, data, id, completed));
      }
      return { snapshot };
    },
    onError: (error, _vars, context) => {
      context?.snapshot.forEach(([key, data]) => client.setQueryData(key, data));
      logScheduleError('완료 표시 저장 실패', error);
      toast.show(COMPLETE_FAILURE_MESSAGE);
    },
    onSuccess: (saved: Schedule) => client.setQueryData(scheduleDetailKey(saved.id), saved),
    onSettled: () => void invalidateKeys(client, SCHEDULE_INVALIDATION_KEYS),
  });
  return {
    toggle: (s: Pick<Schedule, 'id' | 'completed'>) =>
      mutation.mutate({ id: s.id, completed: !s.completed }),
    pending: mutation.isPending,
  };
}
