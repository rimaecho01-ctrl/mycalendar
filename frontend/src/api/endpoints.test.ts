import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { getSession, resetSession, setSession } from '../auth/token-store';
import { API_BASE_URL } from '../config';
import { ApiError } from './api-error';
import { logIn, logOut, refresh, signUp } from './auth';
import {
  createCategory,
  deleteCategory,
  getCategoryDeletionImpact,
  listCategories,
  renameCategory,
} from './categories';
import {
  createSchedule,
  deleteSchedule,
  getSchedule,
  listOccurrences,
  listSchedules,
  moveSchedule,
  updateSchedule,
} from './schedules';
import {
  approveShareRequest,
  cancelShareRequest,
  createShareRequest,
  listShareRequests,
  rejectShareRequest,
  replaceSharedCategories,
  stopShareRequest,
  unsubscribeShareRequest,
} from './share-requests';

const user = { id: 1, email: 'a@example.com', displayName: 'A' };
const authResult = { accessToken: 'tok-1', tokenType: 'Bearer' as const, expiresIn: 900, user };

interface Row {
  name: string;
  call: () => Promise<unknown>;
  method: string;
  path: string; // /api/v1 이후 경로와 쿼리
  body?: unknown;
  noContent?: boolean;
}

const rows: Row[] = [
  { name: 'listCategories', call: () => listCategories(), method: 'GET', path: '/categories' },
  {
    name: 'createCategory',
    call: () => createCategory({ name: '업무' }),
    method: 'POST',
    path: '/categories',
    body: { name: '업무' },
  },
  {
    name: 'renameCategory',
    call: () => renameCategory(3, { name: '개인' }),
    method: 'PATCH',
    path: '/categories/3',
    body: { name: '개인' },
  },
  {
    name: 'deleteCategory',
    call: () => deleteCategory(3),
    method: 'DELETE',
    path: '/categories/3',
    noContent: true,
  },
  {
    name: 'getCategoryDeletionImpact',
    call: () => getCategoryDeletionImpact(3),
    method: 'GET',
    path: '/categories/3/deletion-impact',
  },
  {
    name: 'listSchedules',
    call: () => listSchedules({ ownerIds: [1, 2], limit: 10, sort: 'start' }),
    method: 'GET',
    path: '/schedules?ownerIds=1&ownerIds=2&limit=10&sort=start',
  },
  { name: 'listSchedules 기본', call: () => listSchedules(), method: 'GET', path: '/schedules' },
  {
    name: 'createSchedule',
    call: () => createSchedule({ title: '회의', startDate: '2026-01-05', endDate: '2026-01-05' }),
    method: 'POST',
    path: '/schedules',
    body: { title: '회의', startDate: '2026-01-05', endDate: '2026-01-05' },
  },
  { name: 'getSchedule', call: () => getSchedule(7), method: 'GET', path: '/schedules/7' },
  {
    name: 'updateSchedule',
    call: () => updateSchedule(7, { title: '새 제목' }),
    method: 'PATCH',
    path: '/schedules/7',
    body: { title: '새 제목' },
  },
  {
    name: 'deleteSchedule',
    call: () => deleteSchedule(7),
    method: 'DELETE',
    path: '/schedules/7',
    noContent: true,
  },
  {
    name: 'moveSchedule',
    call: () =>
      moveSchedule(7, { occurrenceStartDate: '2026-01-05', targetStartDate: '2026-01-06' }),
    method: 'POST',
    path: '/schedules/7/move',
    body: { occurrenceStartDate: '2026-01-05', targetStartDate: '2026-01-06' },
  },
  {
    name: 'listOccurrences',
    call: () =>
      listOccurrences({ rangeStart: '2026-01-01', rangeEnd: '2026-01-31', categoryIds: [4, 5] }),
    method: 'GET',
    path: '/occurrences?rangeStart=2026-01-01&rangeEnd=2026-01-31&categoryIds=4&categoryIds=5',
  },
  {
    name: 'listShareRequests',
    call: () => listShareRequests({ role: 'requester', status: ['REQUESTED', 'APPROVED'] }),
    method: 'GET',
    path: '/share-requests?role=requester&status=REQUESTED&status=APPROVED',
  },
  {
    name: 'listShareRequests 상태 없음',
    call: () => listShareRequests({ role: 'owner' }),
    method: 'GET',
    path: '/share-requests?role=owner',
  },
  {
    name: 'createShareRequest',
    call: () => createShareRequest({ ownerEmail: 'o@example.com', reason: '협업' }),
    method: 'POST',
    path: '/share-requests',
    body: { ownerEmail: 'o@example.com', reason: '협업' },
  },
  {
    name: 'approveShareRequest',
    call: () => approveShareRequest(9, { sharedCategoryIds: [1, 2] }),
    method: 'POST',
    path: '/share-requests/9/approve',
    body: { sharedCategoryIds: [1, 2] },
  },
  {
    name: 'rejectShareRequest',
    call: () => rejectShareRequest(9),
    method: 'POST',
    path: '/share-requests/9/reject',
  },
  {
    name: 'cancelShareRequest',
    call: () => cancelShareRequest(9),
    method: 'POST',
    path: '/share-requests/9/cancel',
  },
  {
    name: 'stopShareRequest',
    call: () => stopShareRequest(9),
    method: 'POST',
    path: '/share-requests/9/stop',
  },
  {
    name: 'unsubscribeShareRequest',
    call: () => unsubscribeShareRequest(9),
    method: 'POST',
    path: '/share-requests/9/unsubscribe',
  },
  {
    name: 'replaceSharedCategories',
    call: () => replaceSharedCategories(9, { sharedCategoryIds: [3] }),
    method: 'PUT',
    path: '/share-requests/9/shared-categories',
    body: { sharedCategoryIds: [3] },
  },
];

function stubFetch(make: () => Response) {
  const fn = vi.fn(async () => make());
  vi.stubGlobal('fetch', fn);
  return fn;
}
const call0 = (fn: ReturnType<typeof stubFetch>) =>
  fn.mock.calls[0] as unknown as [string, RequestInit];

beforeEach(() => {
  resetSession();
  setSession(authResult);
});
afterEach(() => {
  resetSession();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

for (const row of rows) {
  test(`FE-02 ${row.name}은 ${row.method} ${row.path} 를 호출한다`, async () => {
    const fn = stubFetch(() =>
      row.noContent
        ? new Response(null, { status: 204 })
        : new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }),
    );
    await row.call();
    const [url, init] = call0(fn);
    expect(url).toBe(`${API_BASE_URL}/api/v1${row.path}`);
    expect(init.method ?? 'GET').toBe(row.method);
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer tok-1');
    if (row.body === undefined) expect(init.body ?? undefined).toBeUndefined();
    else expect(JSON.parse(String(init.body))).toEqual(row.body);
  });
}

test('FE-02 삭제 함수는 204 응답에 undefined를 돌려준다', async () => {
  stubFetch(() => new Response(null, { status: 204 }));
  await expect(deleteCategory(1)).resolves.toBeUndefined();
  await expect(deleteSchedule(1)).resolves.toBeUndefined();
});

test('FE-02 인증 4개 함수는 credentials include, Bearer 없음, clientType 없음으로 호출한다', async () => {
  const body = () =>
    new Response(JSON.stringify(authResult), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  const cases: { run: () => Promise<unknown>; path: string; hasBody: boolean }[] = [
    {
      run: () => signUp({ email: 'a@example.com', password: 'pw-1', displayName: 'A' }),
      path: '/auth/signup',
      hasBody: true,
    },
    {
      run: () => logIn({ email: 'a@example.com', password: 'pw-1' }),
      path: '/auth/login',
      hasBody: true,
    },
    { run: () => refresh(), path: '/auth/refresh', hasBody: false },
  ];
  for (const c of cases) {
    const fn = stubFetch(body);
    await c.run();
    const [url, init] = call0(fn);
    expect(url).toBe(`${API_BASE_URL}/api/v1${c.path}`);
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(new Headers(init.headers).get('Authorization')).toBeNull();
    if (c.hasBody) expect(String(init.body)).not.toContain('clientType');
    else expect(init.body ?? undefined).toBeUndefined();
  }
  const fn = stubFetch(() => new Response(null, { status: 204 }));
  await expect(logOut()).resolves.toBeUndefined();
  const [url, init] = call0(fn);
  expect(url).toBe(`${API_BASE_URL}/api/v1/auth/logout`);
  expect(init.method).toBe('POST');
  expect(init.credentials).toBe('include');
  expect(new Headers(init.headers).get('Authorization')).toBeNull();
});

test('FE-02 인증 함수는 세션을 저장하지 않는다', async () => {
  resetSession();
  stubFetch(
    () =>
      new Response(JSON.stringify(authResult), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  await logIn({ email: 'a@example.com', password: 'pw-1' });
  expect(getSession().status).toBe('restoring');
});

test('AQ-05 logIn 429는 LOGIN_LOCKED와 details[0].lockedUntil을 돌려준다', async () => {
  stubFetch(
    () =>
      new Response(
        JSON.stringify({
          error: {
            code: 'LOGIN_LOCKED',
            message: 'm',
            details: [{ reason: 'LOGIN_LOCKED', lockedUntil: '2026-01-01T09:05:00+09:00' }],
          },
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } },
      ),
  );
  const error = await logIn({ email: 'a@example.com', password: 'x' }).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect((error as ApiError).code).toBe('LOGIN_LOCKED');
  expect((error as ApiError).details[0].lockedUntil).toBe('2026-01-01T09:05:00+09:00');
});

test('AQ-01 logIn 401 INVALID_CREDENTIALS는 갱신을 시도하지 않는다', async () => {
  const fn = stubFetch(
    () =>
      new Response(
        JSON.stringify({ error: { code: 'INVALID_CREDENTIALS', message: 'm', details: [] } }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ),
  );
  await expect(logIn({ email: 'a@example.com', password: 'x' })).rejects.toMatchObject({
    status: 401,
    code: 'INVALID_CREDENTIALS',
  });
  expect(fn).toHaveBeenCalledTimes(1);
  expect(getSession().status).toBe('authenticated');
});

test('FE-09 FR-14 회차 조회 파라미터에는 진행 상태 필터가 없다(서버 UNKNOWN_FIELD)', () => {
  // 타입 수준 검증: 호출하지 않고 typecheck 로만 확인한다.
  const withStatuses = {
    rangeStart: '2026-12-01',
    rangeEnd: '2026-12-31',
    progressStatuses: ['DONE'],
  } as const;
  const neverCalled = () =>
    listOccurrences(
      // @ts-expect-error progressStatuses 는 회차 조회 파라미터가 아니다
      { ...withStatuses, progressStatuses: ['DONE'] },
    );
  const listOk = () => listSchedules({ progressStatuses: ['DONE'] });
  expect(typeof neverCalled).toBe('function');
  expect(typeof listOk).toBe('function');
});
