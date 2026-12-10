import { useQuery } from '@tanstack/react-query';
import { listOccurrences } from '../../api/schedules.ts';
import type { LocalDate, Occurrence } from '../../api/types.ts';
import { occurrenceRangeKey, useLogQueryError } from '../schedules/schedules-query.ts';
import type { OwnerCategoryQuery } from '../schedules/schedule-filter.ts';

// 서버가 전개한 회차를 그대로 쓴다(L-09). 이동 중에는 이전 달 데이터를 남기지 않는다(로딩 표시).
export function useOccurrences(
  range: { rangeStart: LocalDate; rangeEnd: LocalDate },
  query: OwnerCategoryQuery,
) {
  const filters =
    query.kind === 'query' ? { ownerIds: query.ownerIds, categoryIds: query.categoryIds } : {};
  const params = { ...range, ...filters };
  const result = useQuery({
    queryKey: occurrenceRangeKey(params),
    queryFn: () => listOccurrences(params),
    select: (d): Occurrence[] => d.items,
    retry: false,
    enabled: query.kind === 'query',
  });
  useLogQueryError('캘린더 회차 조회 실패', result.error, result.errorUpdatedAt);
  return result;
}
