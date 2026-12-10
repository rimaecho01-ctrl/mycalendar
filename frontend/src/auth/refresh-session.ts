import { refresh } from '../api/auth.ts';
import { isApiError } from '../api/api-error.ts';
import type { AuthResult } from '../api/types.ts';
import { logger } from '../lib/logger.ts';
import { clearSession, getSession, setSession } from './token-store.ts';

export const REFRESH_LOCK_NAME = 'mycalendar-refresh';

export interface LockProvider {
  request<T>(name: string, callback: () => Promise<T>): Promise<T>;
}
export interface RefreshDeps {
  callRefresh: () => Promise<AuthResult>;
  getLocks: () => LockProvider | undefined;
  onSuccess: (result: AuthResult) => void;
  onFailure: () => void;
}

export function createRefreshSession(deps: RefreshDeps): {
  refreshAccessToken: () => Promise<string>;
} {
  let inFlight: Promise<string> | null = null;

  async function attempt(): Promise<string> {
    logger.info('토큰 갱신 시도');
    let result: AuthResult;
    try {
      try {
        result = await deps.callRefresh();
      } catch (error) {
        // 다른 탭이 방금 회전시킨 토큰일 수 있어 유예 재시도를 1회 한다.
        if (!isApiError(error, 'REFRESH_TOKEN_INVALID') || error.status !== 401) throw error;
        logger.info('토큰 갱신 유예 재시도');
        result = await deps.callRefresh();
      }
    } catch (error) {
      if (isApiError(error) && error.status === 401) {
        logger.warn(`토큰 갱신 실패 ${error.status} ${error.code}`);
        deps.onFailure();
      }
      throw error;
    }
    deps.onSuccess(result);
    logger.debug('토큰 갱신 성공');
    return result.accessToken;
  }

  function refreshAccessToken(): Promise<string> {
    if (!inFlight) {
      const locks = deps.getLocks();
      const run = locks ? locks.request(REFRESH_LOCK_NAME, attempt) : attempt();
      inFlight = run.finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  }

  return { refreshAccessToken };
}

export const { refreshAccessToken } = createRefreshSession({
  callRefresh: refresh,
  getLocks: () =>
    typeof navigator !== 'undefined' && navigator.locks
      ? { request: (name, callback) => navigator.locks.request(name, callback) }
      : undefined,
  onSuccess: setSession,
  onFailure: () =>
    clearSession(getSession().status === 'authenticated' ? 'expired' : 'restore-failed'),
});
