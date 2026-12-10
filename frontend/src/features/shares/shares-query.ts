import { useQuery } from '@tanstack/react-query';
import type { QueryKey, UseQueryResult } from '@tanstack/react-query';
import { listShareRequests } from '../../api/share-requests.ts';
import type { ShareRequest, ShareRequestRole, ShareRequestStatus } from '../../api/types.ts';
import { CATEGORIES_KEY } from '../categories/categories-query.ts';
import {
  OCCURRENCES_KEY,
  SCHEDULES_KEY,
  logScheduleError,
  useLogQueryError,
} from '../schedules/schedules-query.ts';

export const SHARE_REQUESTS_KEY = ['share-requests'] as const;

// shareRequestsKey('owner','REQUESTED') = 셸 배지 키, ('requester','APPROVED') = FE-08 소유자 필터 키. 캐시를 공유한다.
export const shareRequestsKey = (role: ShareRequestRole, status?: ShareRequestStatus) =>
  ['share-requests', role, status ?? 'ALL'] as const;

export const SHARE_INVALIDATION_KEYS: readonly QueryKey[] = [SHARE_REQUESTS_KEY];
// 승인·중지·해지는 일정 접근 범위(BR-26)와 카테고리 sharedCount 를 바꾼다.
export const SHARE_ACCESS_INVALIDATION_KEYS: readonly QueryKey[] = [
  SHARE_REQUESTS_KEY,
  SCHEDULES_KEY,
  OCCURRENCES_KEY,
  CATEGORIES_KEY,
];

// 이메일·사유·본문·토큰은 남기지 않는다(status·code 만).
export const logShareError = logScheduleError;

// 서버가 준 응답({items})을 그대로 캐시하고 순서를 유지한다(L-09).
export function useShareRequests(
  role: ShareRequestRole,
  status?: ShareRequestStatus,
): UseQueryResult<ShareRequest[]> {
  const query = useQuery({
    queryKey: shareRequestsKey(role, status),
    queryFn: () => listShareRequests({ role, status: status ? [status] : undefined }),
    select: (d) => d.items,
    retry: false,
  });
  useLogQueryError('공유 요청 목록 조회 실패', query.error, query.errorUpdatedAt);
  return query;
}
