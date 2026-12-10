import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '../../api/api-error.ts';
import { listShareRequests } from '../../api/share-requests.ts';
import { logger } from '../../lib/logger.ts';

// FE-11 이 승인·거절 뒤 이 키를 무효화한다.
export const PENDING_SHARE_REQUESTS_KEY = ['share-requests', 'owner', 'REQUESTED'] as const;

// 건수는 서버가 거른 items.length 그대로다(L-09). 부가 정보라 재시도 없이 실패하면 0 으로 숨긴다.
export function usePendingShareCount(): number {
  const { data, error, errorUpdatedAt } = useQuery({
    queryKey: PENDING_SHARE_REQUESTS_KEY,
    queryFn: () => listShareRequests({ role: 'owner', status: ['REQUESTED'] }),
    select: (d) => d.items.length,
    retry: false,
  });

  useEffect(() => {
    if (errorUpdatedAt === 0) return;
    if (error instanceof ApiError)
      logger.warn('공유 배지 건수 조회 실패', error.status, error.code);
    else logger.warn('공유 배지 건수 조회 실패');
    // 오류가 새로 생길 때(errorUpdatedAt 변경)만 기록한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errorUpdatedAt]);

  return data ?? 0;
}
