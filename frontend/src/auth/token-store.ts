import type { AuthResult, UserSummary } from '../api/types.ts';

export type SessionStatus = 'restoring' | 'authenticated' | 'unauthenticated';
export interface SessionState {
  readonly status: SessionStatus;
  readonly user: UserSummary | null;
  readonly expired: boolean;
}
export type ClearReason = 'expired' | 'restore-failed' | 'logout';

const INITIAL: SessionState = { status: 'restoring', user: null, expired: false };

// 토큰은 모듈 변수(메모리)에만 둔다.
let accessToken: string | null = null;
let session: SessionState = INITIAL;
const listeners = new Set<() => void>();

function update(next: SessionState): void {
  const same =
    next.status === session.status &&
    next.user === session.user &&
    next.expired === session.expired;
  session = same ? session : next;
  if (!same) [...listeners].forEach((listener) => listener());
}

export const getAccessToken = (): string | null => accessToken;
export const getSession = (): SessionState => session;

export function subscribeSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setSession(result: AuthResult): void {
  accessToken = result.accessToken;
  update({ status: 'authenticated', user: result.user, expired: false });
}

export function clearSession(reason: ClearReason): void {
  accessToken = null;
  update({ status: 'unauthenticated', user: null, expired: reason === 'expired' });
}

export function resetSession(): void {
  accessToken = null;
  update(INITIAL);
}
