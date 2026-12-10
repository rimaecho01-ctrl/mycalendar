import { useState } from 'react';
import type { Id } from '../../api/types.ts';
import EmptyState from '../../components/EmptyState.tsx';
import ErrorBanner from '../../components/ErrorBanner.tsx';
import Skeleton from '../../components/Skeleton.tsx';
import actions from '../schedules/ScheduleActions.module.css';
import { receivedTimeText } from './share-display.ts';
import ReviewRequestModal from './ReviewRequestModal.tsx';
import ShareRequestRow, { ApprovedNote } from './ShareRequestRow.tsx';
import { useShareRequests } from './shares-query.ts';
import listStyles from './SharesPage.module.css';
import rowStyles from './ShareRequestRow.module.css';

// SCR-13. 서버 순서를 그대로 보이고, 버튼 노출은 status 로만 정한다(L-09).
export default function ReceivedRequestsPage() {
  const { data, isPending, refetch, isFetching } = useShareRequests('owner');
  const [reviewId, setReviewId] = useState<Id | null>(null);

  if (isPending) return <Skeleton rows={3} />;
  if (!data) return <ErrorBanner onRetry={() => void refetch()} retrying={isFetching} />;
  if (data.length === 0) return <EmptyState message="받은 공유 요청이 없습니다." />;
  const reviewing = data.find((r) => r.id === reviewId);
  return (
    <>
      <ul className={listStyles.list} aria-label="받은 공유 요청 목록">
        {data.map((r) => (
          <ShareRequestRow key={r.id} request={r} peer={r.requester} time={receivedTimeText(r)}>
            {r.status === 'REQUESTED' && (
              <button
                type="button"
                className={`${actions.secondary} ${rowStyles.review}`}
                onClick={() => setReviewId(r.id)}
              >
                검토하기
              </button>
            )}
            {r.status === 'APPROVED' && <ApprovedNote endLabel="에서 중지" />}
          </ShareRequestRow>
        ))}
      </ul>
      {reviewing && <ReviewRequestModal request={reviewing} onClose={() => setReviewId(null)} />}
    </>
  );
}
