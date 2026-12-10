import { useQuery } from '@tanstack/react-query';
import { listShareRequests } from '../../api/share-requests.ts';
import type { UserSummary } from '../../api/types.ts';
import { useAuth } from '../../auth/useAuth.ts';
import type { FilterOwner } from '../../components/FilterPanel.tsx';
import { findDuplicateNames, ownerLabel } from '../../lib/owner-label.ts';
import { APPROVED_OWNERS_KEY, useLogQueryError } from './schedules-query.ts';

export const MINE_LABEL = '나';

// 소유자 후보 = 나 + 승인된 구독 상대(BR-26). FE-11 은 구독 해지·중지 뒤 ['share-requests'] 를 무효화해야 한다.
// 조회에 실패하면 '나'만 보인다.
export function useFilterOwners() {
  const { session } = useAuth();
  const myId = session.user?.id ?? 0;
  const query = useQuery({
    queryKey: APPROVED_OWNERS_KEY,
    queryFn: () => listShareRequests({ role: 'requester', status: ['APPROVED'] }),
    select: (d) => d.items.flatMap((r) => (r.owner ? [r.owner] : [])), // 구조가 어긋난 응답에도 화면이 죽지 않게
    retry: false,
  });
  useLogQueryError('소유자 후보 조회 실패', query.error, query.errorUpdatedAt);

  const shared: UserSummary[] = query.data ?? [];
  const duplicated = findDuplicateNames(shared);
  const labelOf = (owner: UserSummary): string =>
    ownerLabel(owner, duplicated.has(owner.displayName));
  const owners: FilterOwner[] = [
    { id: myId, label: MINE_LABEL, isMine: true },
    ...shared.map((o) => ({ id: o.id, label: labelOf(o), isMine: false })),
  ];
  return { owners, labelOf, myId };
}
