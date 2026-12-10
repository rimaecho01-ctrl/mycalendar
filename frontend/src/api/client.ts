import { refreshAccessToken } from '../auth/refresh-session.ts';
import { getAccessToken } from '../auth/token-store.ts';
import { logger } from '../lib/logger.ts';
import { isApiError } from './api-error.ts';
import { httpRequest } from './http.ts';
import type { QueryParams } from './http.ts';

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  query?: QueryParams;
  body?: unknown;
  signal?: AbortSignal;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const usedToken = getAccessToken();
  try {
    return await httpRequest<T>(path, { ...options, accessToken: usedToken });
  } catch (error) {
    if (!isApiError(error) || error.status !== 401) throw error;
    // 다른 요청이 이미 갱신했으면 현재 토큰으로 재시도만 한다.
    const current = getAccessToken();
    const token = current !== usedToken ? current : await refreshAccessToken();
    logger.debug(`API ${options.method ?? 'GET'} ${path} 재시도`);
    return httpRequest<T>(path, { ...options, accessToken: token });
  }
}
