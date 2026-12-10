import { API_BASE_URL } from '../config.ts';
import { logger } from '../lib/logger.ts';
import { ApiError, NETWORK_ERROR, UNKNOWN_ERROR } from './api-error.ts';
import type { ApiErrorDetail } from './api-error.ts';

export const API_PREFIX = '/api/v1';

export type QueryValue = string | number | boolean | null | undefined;
export type QueryParams = Record<string, QueryValue | readonly QueryValue[]>;

export interface HttpOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  query?: QueryParams;
  body?: unknown;
  signal?: AbortSignal;
  accessToken?: string | null;
  withCredentials?: boolean;
}

const FALLBACK_MESSAGE = '요청을 처리하지 못했습니다.';

export function buildUrl(path: string, query?: QueryParams): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    const values: readonly QueryValue[] = Array.isArray(value) ? value : [value as QueryValue];
    for (const v of values) {
      if (v !== undefined && v !== null) search.append(key, String(v));
    }
  }
  const qs = search.toString();
  return `${API_BASE_URL}${API_PREFIX}${path}${qs ? `?${qs}` : ''}`;
}

async function toApiError(response: Response): Promise<ApiError> {
  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    parsed = undefined;
  }
  const error = (parsed as { error?: Record<string, unknown> } | null | undefined)?.error;
  if (error && typeof error.code === 'string') {
    const message = typeof error.message === 'string' ? error.message : FALLBACK_MESSAGE;
    const details = Array.isArray(error.details) ? (error.details as ApiErrorDetail[]) : [];
    return new ApiError(response.status, error.code, message, details);
  }
  const code = response.status >= 500 ? 'INTERNAL_ERROR' : UNKNOWN_ERROR;
  return new ApiError(response.status, code, FALLBACK_MESSAGE, []);
}

export async function httpRequest<T>(path: string, options: HttpOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.accessToken) headers.Authorization = `Bearer ${options.accessToken}`;

  const init: RequestInit = { method, headers, signal: options.signal };
  if (options.body !== undefined) init.body = JSON.stringify(options.body);
  if (options.withCredentials) init.credentials = 'include';

  const started = Date.now();
  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.query), init);
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error;
    logger.warn(`API ${method} ${path} -> network error`);
    throw new ApiError(0, NETWORK_ERROR, '서버에 연결할 수 없습니다.', []);
  }

  if (!response.ok) {
    const apiError = await toApiError(response);
    logger.warn(`API ${method} ${path} -> ${response.status} ${apiError.code}`);
    throw apiError;
  }
  logger.debug(`API ${method} ${path} -> ${response.status} (${Date.now() - started}ms)`);

  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}
