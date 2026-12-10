import type { CategoryDeletionImpact, ShareImpact } from '../../api/types.ts';
import { findDuplicateNames, ownerLabel } from '../../lib/owner-label.ts';

export const NO_IMPACT_MESSAGE = '이 카테고리를 삭제합니다.';
export const SHARE_IMPACT_HEADING = '공유에 미치는 영향';

export interface ImpactLine {
  key: string;
  tone: 'normal' | 'warning';
  text: string;
}
export interface DeletionImpactView {
  moved: string | null;
  sharing: ImpactLine[];
  isEmpty: boolean;
}

// D-04 문구의 유일한 생성처. 접두(`- `, `! `)는 표기일 뿐이라 붙이지 않는다.
export function buildDeletionImpact(
  impact: CategoryDeletionImpact,
  categoryName: string,
): DeletionImpactView {
  const n = impact.movedScheduleCount;
  const hasMoved = Number.isInteger(n) && n > 0;
  const moved = hasMoved
    ? `이 카테고리의 일정 ${n}건은 삭제되지 않고 '기본' 카테고리로 옮겨집니다.`
    : null;

  const all: ShareImpact[] = [
    ...impact.autoStoppedShareRequests,
    ...impact.narrowedShareRequests,
    ...impact.newlyExposedShareRequests,
  ];
  const people = [...new Map(all.map((s) => [s.requesterId, s.requester])).values()];
  const dup = findDuplicateNames(people);
  const who = (s: ShareImpact) => ownerLabel(s.requester, dup.has(s.requester.displayName));

  const sharing: ImpactLine[] = [
    ...impact.autoStoppedShareRequests.map((s) => ({
      key: `auto-${s.shareRequestId}`,
      tone: 'normal' as const,
      text: `${who(s)}: 마지막 공유 카테고리여서 공유가 자동으로 중지됩니다.`,
    })),
    ...impact.narrowedShareRequests.map((s) => ({
      key: `narrow-${s.shareRequestId}`,
      tone: 'normal' as const,
      text: `${who(s)}: 공유 범위에서 '${categoryName}'가 빠집니다.`,
    })),
    // 옮겨진 일정이 없으면 새로 보일 것도 없다.
    ...(hasMoved
      ? impact.newlyExposedShareRequests.map((s) => ({
          key: `exposed-${s.shareRequestId}`,
          tone: 'warning' as const,
          text: `${who(s)}: '기본'을 공유 중이어서 옮겨진 일정 ${n}건이 ${who(s)}에게 새로 보입니다.`,
        }))
      : []),
  ];

  return { moved, sharing, isEmpty: moved === null && sharing.length === 0 };
}
