import { createContext } from 'react';
import type { LogInInput, SignUpInput } from '../api/types.ts';
import type { SessionState } from './token-store.ts';

export interface AuthContextValue {
  session: SessionState;
  login(input: LogInInput): Promise<void>;
  signUp(input: SignUpInput): Promise<void>;
  logout(): Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
