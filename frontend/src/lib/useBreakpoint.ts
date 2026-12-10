import { useSyncExternalStore } from 'react';
import { BP_DESKTOP, BP_TABLET } from '../styles/breakpoints.ts';

export type Breakpoint = 'mobile' | 'tablet' | 'desktop';

const QUERIES = [`(width >= ${BP_DESKTOP}px)`, `(width >= ${BP_TABLET}px)`] as const;

function current(): Breakpoint {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'desktop';
  if (window.matchMedia(QUERIES[0]).matches) return 'desktop';
  return window.matchMedia(QUERIES[1]).matches ? 'tablet' : 'mobile';
}

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const lists = QUERIES.map((q) => window.matchMedia(q));
  lists.forEach((l) => l.addEventListener('change', onChange));
  return () => lists.forEach((l) => l.removeEventListener('change', onChange));
}

// 레이아웃은 CSS 가 맡고, 이 값은 FullCalendar 옵션처럼 JS 가 알아야 할 때만 쓴다.
export function useBreakpoint(): Breakpoint {
  return useSyncExternalStore(subscribe, current, () => 'desktop');
}
