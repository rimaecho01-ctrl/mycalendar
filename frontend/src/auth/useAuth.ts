import { useContext } from 'react';
import { AuthContext } from './auth-context.ts';
import type { AuthContextValue } from './auth-context.ts';

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider 안에서만 쓸 수 있습니다.');
  return value;
}
