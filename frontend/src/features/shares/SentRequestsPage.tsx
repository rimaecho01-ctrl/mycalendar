import { useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ShareRequest } from '../../api/types.ts';
import EmptyState from '../../components/EmptyState.tsx';
import ErrorBanner from '../../components/ErrorBanner.tsx';
import Skeleton from '../../components/Skeleton.tsx';
import { useToast } from '../../components/useToast.ts';
import { logger } from '../../lib/logger.ts';
import { invalidateKeys } from '../categories/categories-query.ts';
import actions from '../schedules/ScheduleActions.module.css';
import { requestedAtText } from './share-display.ts';
import { SHARE_MESSAGES, mapActionError } from './share-errors.ts';
import { useCancelShareRequest } from './share-mutations.ts';
import ShareRequestRow, { ApprovedNote } from './ShareRequestRow.tsx';
import { SHARE_INVALIDATION_KEYS, logShareError, useShareRequests } from './shares-query.ts';
import listStyles from './SharesPage.module.css';

// SCR-14. [요청 취소]는 확인 없이 즉시 처리한다 [가정].
function CancelButton({ request }: { request: ShareRequest }) {
  const client = useQueryClient();
  const toast = useToast();
  const cancel = useCancelShareRequest();
  const busyRef = useRef(false); // 연타가 다시 그려지기 전에 들어와도 POST 는 1회

  const run = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      await cancel.mutateAsync(request.id);
      logger.debug('공유 요청 취소');
      toast.show(SHARE_MESSAGES.cancelled);
    } catch (error) {
      logShareError('공유 요청 취소 실패', error);
      const outcome = mapActionError(error, 'cancel');
      if (outcome.kind === 'processed' || outcome.kind === 'notFound') {
        void invalidateKeys(client, SHARE_INVALIDATION_KEYS);
        toast.show(outcome.message);
      } else toast.show(SHARE_MESSAGES.actionFailed);
    } finally {
      busyRef.current = false;
    }
  };

  return (
    <button
      type="button"
      className={actions.secondary}
      disabled={cancel.isPending}
      aria-busy={cancel.isPending ? 'true' : undefined}
      onClick={() => void run()}
    >
      요청 취소
    </button>
  );
}

export default function SentRequestsPage() {
  const { data, isPending, error, refetch, isFetching } = useShareRequests('requester');

  if (isPending && !error) return <Skeleton rows={3} />;
  if (!data) return <ErrorBanner onRetry={() => void refetch()} retrying={isFetching} />;
  // [가정] SCR-14 빈 상태의 별도 [+ 공유 요청]은 헤더 버튼과 중복이라 두지 않는다.
  if (data.length === 0) return <EmptyState message="보낸 공유 요청이 없습니다." />;
  return (
    <ul className={listStyles.list} aria-label="보낸 공유 요청 목록">
      {data.map((r) => (
        <ShareRequestRow key={r.id} request={r} peer={r.owner} time={requestedAtText(r)}>
          {r.status === 'REQUESTED' && <CancelButton request={r} />}
          {r.status === 'APPROVED' && <ApprovedNote endLabel="에서 구독 해지" />}
        </ShareRequestRow>
      ))}
    </ul>
  );
}
