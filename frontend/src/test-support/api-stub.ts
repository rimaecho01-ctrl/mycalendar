import { vi } from 'vitest';
import type {
  Category,
  Id,
  Occurrence,
  Schedule,
  SchedulePage,
  ShareRequest,
  UserSummary,
} from '../api/types';

// fetch 경계 스텁(T-03). 도메인 규칙은 구현하지 않고, 테스트가 준 값을 그대로 돌려준다.
export interface StubCall {
  key: string;
  url: URL;
  query: URLSearchParams;
  body: unknown;
}
export type StubHandler = (call: StubCall) => Response | Promise<Response>;

export const STAMP = '2026-12-01T09:00:00+09:00';

export const jsonResponse = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
export const ok =
  (body: unknown, status = 200): StubHandler =>
  () =>
    jsonResponse(status, body);
export const serverError =
  (status: number, code = 'INTERNAL_ERROR', details: unknown[] = []): StubHandler =>
  () =>
    jsonResponse(status, { error: { code, message: 'SERVER-MSG-XYZ', details } });
export const validationFailed = (details: { field: string; reason: string }[]): StubHandler =>
  serverError(400, 'VALIDATION_FAILED', details);

export function deferred() {
  let resolve!: (r: Response) => void;
  const promise = new Promise<Response>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

// ---- 픽스처 ----
export const ME: UserSummary = { id: 1, email: 'a@example.com', displayName: 'A' };
export const KIM: UserSummary = { id: 2, email: 'kim@example.com', displayName: '김철수' };
export const KIM2: UserSummary = { id: 3, email: 'kim2@example.com', displayName: '김철수' };

export const category = (id: Id, name: string, isDefault = false): Category => ({
  id,
  name,
  isDefault,
  sharedCount: 0,
  createdAt: STAMP,
  updatedAt: STAMP,
});
export const DEFAULT_CATEGORIES = [category(1, '기본', true), category(2, '업무')];

export function makeSchedule(over: Partial<Schedule> = {}): Schedule {
  const owner = over.owner ?? ME;
  const mine = owner.id === ME.id;
  return {
    id: 10,
    ownerId: owner.id,
    owner,
    isReadOnly: !mine,
    categoryId: mine ? 1 : null,
    categoryName: mine ? '기본' : null,
    title: '팀 회의',
    description: null,
    startDate: '2026-12-08',
    startTime: '09:00',
    endDate: '2026-12-08',
    endTime: '18:00',
    completed: false,
    progressStatus: 'NOT_STARTED',
    recurrence: null,
    createdAt: STAMP,
    updatedAt: STAMP,
    ...over,
  };
}
export const makeOccurrence = (over: Partial<Schedule> = {}, date: Partial<Occurrence> = {}) => {
  const schedule = makeSchedule(over);
  return {
    startDate: schedule.startDate,
    startTime: schedule.startTime,
    endDate: schedule.endDate,
    endTime: schedule.endTime,
    ...date,
    schedule,
  } satisfies Occurrence;
};
export const makePage = (
  items: Schedule[],
  totalCount = items.length,
  offset = 0,
): SchedulePage => ({
  items,
  page: { limit: 50, offset, totalCount },
});
export const approvedShare = (owner: UserSummary, id = 100 + owner.id): ShareRequest => ({
  id,
  requesterId: ME.id,
  requester: ME,
  ownerId: owner.id,
  owner,
  reason: '협업',
  status: 'APPROVED',
  sharedCategoryIds: null,
  requestedAt: STAMP,
  decidedAt: STAMP,
  endedAt: null,
});

// ---- 스텁 ----
const defaults = (): Record<string, StubHandler> => ({
  'GET /categories': ok({ items: DEFAULT_CATEGORIES }),
  'GET /schedules': ok(makePage([])),
  'GET /occurrences': ok({ items: [] }),
  'GET /share-requests': ok({ items: [] }),
  'POST /auth/logout': () => jsonResponse(204),
});

export function keyOf(input: Parameters<typeof fetch>[0], init?: RequestInit): string {
  const url = new URL(String(input));
  return `${init?.method ?? 'GET'} ${url.pathname.replace('/api/v1', '')}`;
}

export type ApiStub = ReturnType<typeof stubApi>;

// 키는 'METHOD /경로'(쿼리 제외). 정의하지 않은 키는 404 NOT_FOUND.
export function stubApi(handlers: Record<string, StubHandler> = {}) {
  const all: Record<string, StubHandler> = { ...defaults(), ...handlers };
  const fn = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input));
    const key = keyOf(input, init);
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    const handler = all[key] ?? serverError(404, 'NOT_FOUND');
    return handler({ key, url, query: url.searchParams, body });
  });
  vi.stubGlobal('fetch', fn);
  const calls = (key: string): StubCall[] =>
    fn.mock.calls
      .filter(([input, init]) => keyOf(input, init) === key)
      .map(([input, init]) => {
        const url = new URL(String(input));
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
        return { key, url, query: url.searchParams, body };
      });
  return {
    fn,
    calls,
    count: (key: string) => calls(key).length,
    last: (key: string) => calls(key).at(-1),
    // 이후 호출의 응답을 바꾼다.
    set: (key: string, handler: StubHandler) => {
      all[key] = handler;
    },
  };
}

// 기본은 ME→KIM 보낸 요청. 받은 요청은 {requesterId: KIM.id, requester: KIM, ownerId: ME.id, owner: ME} 로 덮는다.
export const makeShareRequest = (over: Partial<ShareRequest> = {}): ShareRequest => ({
  id: 200,
  requesterId: ME.id,
  requester: ME,
  ownerId: KIM.id,
  owner: KIM,
  reason: '캘린더를 함께 보고 싶어요.',
  status: 'REQUESTED',
  sharedCategoryIds: null,
  requestedAt: STAMP,
  decidedAt: null,
  endedAt: null,
  ...over,
});
