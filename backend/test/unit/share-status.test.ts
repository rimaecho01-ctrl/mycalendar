import { describe, expect, it } from 'vitest';
import {
  assertTransition,
  SHARE_STATUSES,
  ShareTransitionError,
  type ShareAction,
  type ShareActorRole,
  type ShareStatus,
} from '../../src/modules/share-requests/share-status.ts';

// 구현 표와 독립된 정답 표(도메인 5.2).
const STATUSES: ShareStatus[] = [
  'REQUESTED',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
  'STOPPED',
  'UNSUBSCRIBED',
];
const ACTIONS: ShareAction[] = ['approve', 'reject', 'cancel', 'stop', 'unsubscribe', 'change'];
const ACTORS: ShareActorRole[] = ['requester', 'owner', 'system'];

const ALLOWED: [ShareStatus, ShareAction, ShareActorRole, ShareStatus][] = [
  ['REQUESTED', 'approve', 'owner', 'APPROVED'],
  ['REQUESTED', 'reject', 'owner', 'REJECTED'],
  ['REQUESTED', 'cancel', 'requester', 'CANCELLED'],
  ['APPROVED', 'change', 'owner', 'APPROVED'],
  ['APPROVED', 'stop', 'owner', 'STOPPED'],
  ['APPROVED', 'stop', 'system', 'STOPPED'],
  ['APPROVED', 'unsubscribe', 'requester', 'UNSUBSCRIBED'],
];
const ACTION_ACTORS: Record<ShareAction, ShareActorRole[]> = {
  approve: ['owner'],
  reject: ['owner'],
  change: ['owner'],
  cancel: ['requester'],
  unsubscribe: ['requester'],
  stop: ['owner', 'system'],
};

const all = STATUSES.flatMap((s) => ACTIONS.flatMap((a) => ACTORS.map((r) => [s, a, r] as const)));
const next = (s: string, a: string, r: string) =>
  ALLOWED.find((x) => x[0] === s && x[1] === a && x[2] === r)?.[3];

describe('share-status', () => {
  it('BE-08 assertTransition 허용 7건은 다음 상태를 반환한다', () => {
    expect(ALLOWED).toHaveLength(7);
    for (const [s, a, r, n] of ALLOWED) expect(assertTransition(s, a, r)).toBe(n);
  });

  it('BE-08 assertTransition 108조합 중 허용 7건 외 101건은 거부된다', () => {
    expect(all).toHaveLength(108);
    const denied = all.filter(([s, a, r]) => next(s, a, r) === undefined);
    expect(denied).toHaveLength(101);
  });

  it('BE-08 SHARE_STATUSES는 6개 상태다', () => {
    expect([...SHARE_STATUSES].sort()).toEqual([...STATUSES].sort());
  });

  it.each(all)('BE-08 %s + %s + %s', (s, a, r) => {
    const n = next(s, a, r);
    if (n) {
      expect(assertTransition(s, a, r)).toBe(n);
      return;
    }
    const expected = ACTION_ACTORS[a].includes(r) ? 'STATE' : 'ACTOR';
    let err: unknown;
    try {
      assertTransition(s, a, r);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(ShareTransitionError);
    expect((err as ShareTransitionError).reason).toBe(expected);
  });

  it('BE-08 종료 4상태는 모든 동작·주체에서 거부된다', () => {
    for (const s of ['REJECTED', 'CANCELLED', 'STOPPED', 'UNSUBSCRIBED'] as const)
      for (const a of ACTIONS)
        for (const r of ACTORS)
          expect(() => assertTransition(s, a, r)).toThrow(ShareTransitionError);
  });
});
