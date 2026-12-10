import type { ApprovedShare } from '../share-requests/share-requests.repo.ts';

export type ImpactedShare = {
  shareRequestId: number;
  requesterId: number;
  requester: { id: number; email: string; displayName: string };
};

export type DeletionImpact = {
  categoryId: number;
  movedScheduleCount: number;
  autoStoppedShareRequests: ImpactedShare[];
  narrowedShareRequests: ImpactedShare[];
  newlyExposedShareRequests: ImpactedShare[];
};

const toImpacted = (s: ApprovedShare): ImpactedShare => ({
  shareRequestId: s.shareRequestId,
  requesterId: s.requesterId,
  requester: { id: s.requesterId, email: s.requesterEmail, displayName: s.requesterDisplayName },
});

/** 대상은 APPROVED 공유. 세 배열은 겹치지 않고 shareRequestId 오름차순. */
export function classifyDeletionImpact(
  shares: ApprovedShare[],
  categoryId: number,
  defaultCategoryId: number,
  movedCount: number,
): DeletionImpact {
  const sorted = [...shares].sort((a, b) => a.shareRequestId - b.shareRequestId);
  const has = (s: ApprovedShare, id: number) => s.categoryIds.includes(id);
  const withThis = sorted.filter((s) => has(s, categoryId));
  return {
    categoryId,
    movedScheduleCount: movedCount,
    autoStoppedShareRequests: withThis.filter((s) => s.categoryIds.length === 1).map(toImpacted),
    narrowedShareRequests: withThis.filter((s) => s.categoryIds.length > 1).map(toImpacted),
    newlyExposedShareRequests:
      movedCount > 0
        ? sorted.filter((s) => has(s, defaultCategoryId) && !has(s, categoryId)).map(toImpacted)
        : [],
  };
}
