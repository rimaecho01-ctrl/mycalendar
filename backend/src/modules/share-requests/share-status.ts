// 공유 상태 전이 표(도메인 5.2). 순수 함수: db·express·AppError를 모른다(L-04).
export type ShareStatus =
  'REQUESTED' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'STOPPED' | 'UNSUBSCRIBED';
export type ShareAction = 'approve' | 'reject' | 'cancel' | 'stop' | 'unsubscribe' | 'change';
export type ShareActorRole = 'requester' | 'owner' | 'system';

export const SHARE_STATUSES: readonly ShareStatus[] = [
  'REQUESTED',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
  'STOPPED',
  'UNSUBSCRIBED',
];

// ACTOR: 그 동작을 할 수 없는 주체(서비스가 404), STATE: 현재 상태에서 불가(서비스가 409)
export class ShareTransitionError extends Error {
  readonly reason: 'ACTOR' | 'STATE';
  constructor(reason: 'ACTOR' | 'STATE') {
    super(`share transition rejected: ${reason}`);
    this.name = 'ShareTransitionError';
    this.reason = reason;
  }
}

const ACTION_ACTORS: Record<ShareAction, readonly ShareActorRole[]> = {
  approve: ['owner'],
  reject: ['owner'],
  change: ['owner'],
  cancel: ['requester'],
  unsubscribe: ['requester'],
  stop: ['owner', 'system'],
};

// 현재 상태 -> 동작 -> 다음 상태 (주체는 ACTION_ACTORS가 정함)
const TRANSITIONS: Partial<Record<ShareStatus, Partial<Record<ShareAction, ShareStatus>>>> = {
  REQUESTED: { approve: 'APPROVED', reject: 'REJECTED', cancel: 'CANCELLED' },
  APPROVED: { change: 'APPROVED', stop: 'STOPPED', unsubscribe: 'UNSUBSCRIBED' },
};

export function assertTransition(
  status: ShareStatus,
  action: ShareAction,
  actorRole: ShareActorRole,
): ShareStatus {
  if (!ACTION_ACTORS[action].includes(actorRole)) throw new ShareTransitionError('ACTOR');
  const next = TRANSITIONS[status]?.[action];
  if (!next) throw new ShareTransitionError('STATE');
  return next;
}
