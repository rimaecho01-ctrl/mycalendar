import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { logIn, logOut, signUp as signUpApi } from '../api/auth.ts';
import type { LogInInput, SignUpInput } from '../api/types.ts';
import FullScreenSpinner from '../components/FullScreenSpinner.tsx';
import { logger } from '../lib/logger.ts';
import { AuthContext } from './auth-context.ts';
import type { AuthContextValue } from './auth-context.ts';
import { restoreSession } from './restore-session.ts';
import { clearSession, getSession, setSession, subscribeSession } from './token-store.ts';

export function AuthProvider({ children }: { children: ReactNode }) {
  const session = useSyncExternalStore(subscribeSession, getSession);
  const queryClient = useQueryClient();

  useEffect(() => {
    void restoreSession();
  }, []);

  useEffect(() => {
    if (session.status === 'unauthenticated') queryClient.clear();
  }, [session.status, queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      login: async (input: LogInInput) => setSession(await logIn(input)),
      signUp: async (input: SignUpInput) => setSession(await signUpApi(input)),
      logout: async () => {
        try {
          await logOut();
        } catch {
          logger.warn('로그아웃 서버 호출에 실패했습니다.');
        }
        clearSession('logout');
      },
    }),
    [session],
  );

  return (
    <AuthContext value={value}>
      {session.status === 'restoring' ? <FullScreenSpinner /> : children}
    </AuthContext>
  );
}
