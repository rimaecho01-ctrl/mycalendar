export interface LoginRedirectState {
  from: string;
}

export function buildLoginRedirectState(location: {
  pathname: string;
  search: string;
  hash: string;
}): LoginRedirectState {
  return { from: `${location.pathname}${location.search}${location.hash}` };
}

// 열린 리다이렉트를 막기 위해 앱 내부 경로만 허용한다.
export function getReturnPath(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from;
  if (typeof from !== 'string' || !from.startsWith('/') || from.startsWith('//')) return '/';
  if (/^\/login(?:[/?#]|$)/.test(from)) return '/';
  return from;
}
