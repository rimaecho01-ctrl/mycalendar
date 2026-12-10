import { useState } from 'react';
import type { ReactNode } from 'react';
import type { ShareRequest, ShareRequestRole } from '../../api/types.ts';
import EmptyState from '../../components/EmptyState.tsx';
import ErrorBanner from '../../components/ErrorBanner.tsx';
import OwnerChip from '../../components/OwnerChip.tsx';
import Skeleton from '../../components/Skeleton.tsx';
import actions from '../schedules/ScheduleActions.module.css';
import { useCategories } from '../categories/categories-query.ts';
import EndShareDialog from './EndShareDialog.tsx';
import { approvedOnText, peerLabel } from './share-display.ts';
import { useShareRequests } from './shares-query.ts';
import { useShareRequestModal } from './useShareRequestModal.ts';
import styles from './ManageSharesPage.module.css';

interface Ending {
  request: ShareRequest;
  kind: 'stop' | 'unsubscribe';
}

interface SectionProps {
  title: string;
  role: ShareRequestRole;
  empty: ReactNode;
  renderRow: (r: ShareRequest) => ReactNode;
}

// 섹션마다 따로 조회한다. 한쪽이 실패해도 다른 쪽은 보인다.
function Section({ title, role, empty, renderRow }: SectionProps) {
  const { data, isPending, refetch, isFetching } = useShareRequests(role, 'APPROVED');
  const headingId = `manage-${role}`;
  return (
    <section aria-labelledby={headingId} className={styles.section}>
      <h2 id={headingId} className={styles.heading}>
        {title}
      </h2>
      {isPending ? (
        <Skeleton rows={2} />
      ) : !data ? (
        <ErrorBanner onRetry={() => void refetch()} retrying={isFetching} />
      ) : data.length === 0 ? (
        empty
      ) : (
        <ul className={styles.list}>{data.map(renderRow)}</ul>
      )}
    </section>
  );
}

// SCR-15. [카테고리 변경]은 FE-16 이라 렌더하지 않는다.
export default function ManageSharesPage() {
  const modal = useShareRequestModal();
  const { data: categories } = useCategories();
  const [ending, setEnding] = useState<Ending | null>(null);

  const chipsOf = (r: ShareRequest) =>
    (r.sharedCategoryIds ?? []).flatMap((id) => {
      const name = categories?.find((c) => c.id === id)?.name;
      return name === undefined ? [] : [name];
    });

  return (
    <>
      <Section
        title="내 일정을 공유 중인 사람"
        role="owner"
        empty={<EmptyState message="내 일정을 공유 중인 사람이 없습니다." />}
        renderRow={(r) => (
          <li key={r.id} aria-label={peerLabel(r.requester)} className={styles.row}>
            <div className={styles.main}>
              <span className={styles.name}>{peerLabel(r.requester)}</span>
              <div className={styles.chips}>
                {chipsOf(r).map((name) => (
                  <span key={name} className={styles.chip}>
                    {name}
                  </span>
                ))}
              </div>
              <span className={styles.date}>{approvedOnText(r)}</span>
            </div>
            <button
              type="button"
              className={actions.danger}
              onClick={() => setEnding({ request: r, kind: 'stop' })}
            >
              공유 중지
            </button>
          </li>
        )}
      />
      <Section
        title="내가 구독 중인 사람"
        role="requester"
        empty={
          <EmptyState
            message="구독 중인 사람이 없습니다."
            action={
              <button type="button" className={actions.primary} onClick={modal.open}>
                공유 요청 보내기
              </button>
            }
          />
        }
        renderRow={(r) => (
          <li key={r.id} aria-label={peerLabel(r.owner)} className={styles.row}>
            <div className={styles.main}>
              <OwnerChip ownerId={r.owner.id} label={peerLabel(r.owner)} />
              <span className={styles.date}>{approvedOnText(r)}</span>
            </div>
            <button
              type="button"
              className={actions.danger}
              onClick={() => setEnding({ request: r, kind: 'unsubscribe' })}
            >
              구독 해지
            </button>
          </li>
        )}
      />
      {ending && <EndShareDialog {...ending} onClose={() => setEnding(null)} />}
    </>
  );
}
