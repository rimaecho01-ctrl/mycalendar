import { describe, expect, it } from 'vitest';
import { classifyDeletionImpact } from '../../src/modules/categories/deletion-impact.ts';

const CAT = 10;
const DEF = 1;
const OTHER = 20;
const share = (id: number, categoryIds: number[]) => ({
  shareRequestId: id,
  requesterId: id * 100,
  requesterEmail: `u${id}@example.com`,
  requesterDisplayName: `U${id}`,
  categoryIds,
});
const ids = (a: { shareRequestId: number }[]) => a.map((x) => x.shareRequestId);

describe('classifyDeletionImpact', () => {
  it('BE-13 이 카테고리만 공유한 공유는 autoStopped다', () => {
    const r = classifyDeletionImpact([share(1, [CAT])], CAT, DEF, 0);
    expect(ids(r.autoStoppedShareRequests)).toEqual([1]);
    expect(r.narrowedShareRequests).toEqual([]);
    expect(r.newlyExposedShareRequests).toEqual([]);
  });

  it('BE-13 이 카테고리와 다른 카테고리를 같이 공유한 공유는 narrowed다', () => {
    const r = classifyDeletionImpact([share(2, [CAT, OTHER])], CAT, DEF, 5);
    expect(ids(r.narrowedShareRequests)).toEqual([2]);
    expect(r.autoStoppedShareRequests).toEqual([]);
    expect(r.newlyExposedShareRequests).toEqual([]);
  });

  it('BE-13 이 카테고리와 기본을 둘 다 가진 공유는 narrowed이고 newlyExposed가 아니다', () => {
    const r = classifyDeletionImpact([share(3, [CAT, DEF])], CAT, DEF, 5);
    expect(ids(r.narrowedShareRequests)).toEqual([3]);
    expect(r.newlyExposedShareRequests).toEqual([]);
  });

  it('BE-13 기본만 있고 이 카테고리가 없는 공유는 이동 일정이 있을 때 newlyExposed다', () => {
    const r = classifyDeletionImpact([share(4, [DEF])], CAT, DEF, 2);
    expect(ids(r.newlyExposedShareRequests)).toEqual([4]);
  });

  it('BE-13 이동 일정이 0건이면 newlyExposed는 비어 있다', () => {
    expect(
      classifyDeletionImpact([share(4, [DEF])], CAT, DEF, 0).newlyExposedShareRequests,
    ).toEqual([]);
  });

  it('BE-13 이 카테고리·기본 모두 없는 공유는 어디에도 속하지 않는다', () => {
    const r = classifyDeletionImpact([share(5, [OTHER])], CAT, DEF, 3);
    expect(r).toMatchObject({
      autoStoppedShareRequests: [],
      narrowedShareRequests: [],
      newlyExposedShareRequests: [],
    });
  });

  it('BE-13 세 배열은 겹치지 않고 shareRequestId 오름차순이며 원소는 요청자 정보를 가진다', () => {
    const shares = [
      share(9, [DEF]),
      share(7, [CAT, OTHER]),
      share(8, [CAT]),
      share(3, [CAT, OTHER]),
      share(6, [DEF]),
      share(5, [OTHER]),
      share(2, [CAT]),
    ];
    const r = classifyDeletionImpact(shares, CAT, DEF, 4);
    expect(ids(r.autoStoppedShareRequests)).toEqual([2, 8]);
    expect(ids(r.narrowedShareRequests)).toEqual([3, 7]);
    expect(ids(r.newlyExposedShareRequests)).toEqual([6, 9]);
    expect(r.autoStoppedShareRequests[0]).toEqual({
      shareRequestId: 2,
      requesterId: 200,
      requester: { id: 200, email: 'u2@example.com', displayName: 'U2' },
    });
  });
});
