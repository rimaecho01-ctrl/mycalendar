import { clearSession, getSession } from './token-store.ts';
import { refreshAccessToken } from './refresh-session.ts';

export async function restoreSession(): Promise<void> {
  if (getSession().status !== 'restoring') return;
  try {
    await refreshAccessToken();
  } catch {
    // 실패 사유는 아래에서 로그아웃 상태로 정리한다.
  }
  if (getSession().status === 'restoring') clearSession('restore-failed');
}
