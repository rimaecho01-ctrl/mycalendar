const DEV_DEFAULT = 'http://localhost:3000';

export function resolveApiBaseUrl(raw: string | undefined, isDev: boolean): string {
  const value = raw?.trim().replace(/\/+$/, '');
  if (value) return value;
  if (isDev) return DEV_DEFAULT;
  throw new Error('VITE_API_BASE_URL이 설정되지 않았습니다.');
}

export const API_BASE_URL: string = resolveApiBaseUrl(
  import.meta.env.VITE_API_BASE_URL,
  import.meta.env.DEV,
);
