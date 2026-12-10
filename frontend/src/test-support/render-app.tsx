import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, vi, type MockInstance } from 'vitest';
import { logger } from '../lib/logger';
import { MemoryRouter, useLocation } from 'react-router';
import App from '../App';
import { AuthProvider } from '../auth/AuthProvider';
import { resetSession, setSession } from '../auth/token-store';
import { ME } from './api-stub';

function LocationProbe() {
  const { pathname, search, state } = useLocation();
  return (
    <>
      <p data-testid="loc">{`${pathname}${search}`}</p>
      <p data-testid="loc-state">{JSON.stringify(state)}</p>
    </>
  );
}

// 세션을 주입하고 앱 전체(셸·모달 호스트 포함)를 주어진 경로로 연다.
export function renderApp(entry = '/schedules') {
  resetSession();
  setSession({ accessToken: 'tok-1', tokenType: 'Bearer', expiresIn: 900, user: ME });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = spyInvalidate(client);
  const view = render(
    <MemoryRouter initialEntries={[entry]}>
      <QueryClientProvider client={client}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </QueryClientProvider>
      <LocationProbe />
    </MemoryRouter>,
  );
  return { ...view, client, invalidatedKeys: invalidate };
}

// invalidateQueries 호출 키 목록을 돌려주는 함수를 만든다(스파이는 호출 시점에 평가).
function spyInvalidate(client: QueryClient) {
  const calls: unknown[] = [];
  const original = client.invalidateQueries.bind(client);
  client.invalidateQueries = ((filters?: { queryKey?: unknown }) => {
    calls.push(filters?.queryKey);
    return original(filters as never);
  }) as typeof client.invalidateQueries;
  return () => [...calls];
}

export const currentLocation = () =>
  (document.querySelector('[data-testid="loc"]') as HTMLElement).textContent as string;
export const currentState = () =>
  JSON.parse(
    (document.querySelector('[data-testid="loc-state"]') as HTMLElement).textContent as string,
  );

export const logSpies = {} as {
  warn: MockInstance<typeof logger.warn>;
  debug: MockInstance<typeof logger.debug>;
};

// dom 테스트 파일 최상단에서 한 번 호출한다: 세션·fetch 스텁·타이머·로거를 매 테스트 초기화한다.
export function setupAppTestLifecycle() {
  beforeEach(() => {
    logSpies.warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    logSpies.debug = vi.spyOn(logger, 'debug').mockImplementation(() => {});
  });
  afterEach(() => {
    cleanup();
    resetSession();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.style.overflow = '';
  });
}

// Date 만 고정한다(setTimeout 은 그대로라 waitFor·쿼리가 정상 동작, T-04).
export function freezeNow(iso: string) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(iso));
}

// jsdom 에는 matchMedia 가 없다. 폭만 보고 `(width >= N px)`·`(width < N px)` 조건을 판정하는 대역.
export function stubViewport(width: number) {
  const matches = (query: string) => {
    const m = /\(width\s*(>=|<=|>|<)\s*(\d+)px\)/.exec(query);
    if (!m) return false;
    const n = Number(m[2]);
    return { '>=': width >= n, '<=': width <= n, '>': width > n, '<': width < n }[m[1] as '>='];
  };
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: matches(query),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  }));
}

// FullCalendar 등이 ResizeObserver 를 요구할 때를 대비한 무동작 대역.
if (!('ResizeObserver' in globalThis)) {
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
