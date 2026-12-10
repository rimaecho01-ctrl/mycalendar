import { httpRequest } from './http.ts';
import type { AuthResult, LogInInput, SignUpInput } from './types.ts';

// 인증 API는 쿠키(refresh)만 쓰고 Bearer·갱신 재시도는 하지 않는다.
export const signUp = (input: SignUpInput) =>
  httpRequest<AuthResult>('/auth/signup', { method: 'POST', body: input, withCredentials: true });

export const logIn = (input: LogInInput) =>
  httpRequest<AuthResult>('/auth/login', { method: 'POST', body: input, withCredentials: true });

export const refresh = () =>
  httpRequest<AuthResult>('/auth/refresh', { method: 'POST', withCredentials: true });

export const logOut = () =>
  httpRequest<void>('/auth/logout', { method: 'POST', withCredentials: true });
