import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi, type MockInstance } from 'vitest';
import { ToastProvider } from '../../components/ToastProvider';
import type { Category, CategoryDeletionImpact, ShareImpact } from '../../api/types';
import { logger } from '../../lib/logger';
import CategoriesPage from './CategoriesPage';

const STAMP = '2026-12-01T09:00:00+09:00';
const cat = (id: number, name: string, isDefault = false, sharedCount = 0): Category => ({
  id,
  name,
  isDefault,
  sharedCount,
  createdAt: STAMP,
  updatedAt: STAMP,
});
const seed = () => [cat(1, '기본', true), cat(2, '업무', false, 2), cat(3, '개인')];

type Handler = (init?: RequestInit) => Promise<Response>;
const jsonResponse = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const json =
  (status: number, body?: unknown): Handler =>
  () =>
    Promise.resolve(jsonResponse(status, body));
const serverError = (status: number, code: string) =>
  json(status, { error: { code, message: 'SERVER-MSG-XYZ', details: [] } });
function deferred() {
  let resolve!: (r: Response) => void;
  const promise = new Promise<Response>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const who = (id: number, displayName: string, email = `u${id}@example.com`) => ({
  id,
  email,
  displayName,
});
const si = (shareRequestId: number, requester: ReturnType<typeof who>): ShareImpact => ({
  shareRequestId,
  requesterId: requester.id,
  requester,
});
const impactOf = (p: Partial<CategoryDeletionImpact> = {}): CategoryDeletionImpact => ({
  categoryId: 2,
  movedScheduleCount: 0,
  autoStoppedShareRequests: [],
  narrowedShareRequests: [],
  newlyExposedShareRequests: [],
  ...p,
});
const lee = who(10, '이영희');
const park = who(11, '박민수');
const choi = who(12, '최철수');
const MOVED12 = "이 카테고리의 일정 12건은 삭제되지 않고 '기본' 카테고리로 옮겨집니다.";
const IMPACT = 'GET /categories/2/deletion-impact';
const DEL = 'DELETE /categories/2';

let server: Category[] = [];
function keyOf(input: Parameters<typeof fetch>[0], init?: RequestInit) {
  const url = new URL(String(input));
  return `${init?.method ?? 'GET'} ${url.pathname.replace('/api/v1', '')}`;
}
function stubApi(handlers: Record<string, Handler> = {}) {
  const all: Record<string, Handler> = {
    'GET /categories': () => Promise.resolve(jsonResponse(200, { items: [...server] })),
    [IMPACT]: json(200, impactOf()),
    [DEL]: () => {
      server = server.filter((c) => c.id !== 2);
      return Promise.resolve(jsonResponse(204));
    },
    ...handlers,
  };
  const fn = vi.fn<typeof fetch>((input, init) => {
    const handler = all[keyOf(input, init)];
    return handler ? handler(init) : serverError(404, 'NOT_FOUND')();
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
const callsTo = (fn: ReturnType<typeof stubApi>, key: string) =>
  fn.mock.calls.filter(([input, init]) => keyOf(input, init) === key);

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <CategoriesPage />
      </ToastProvider>
    </QueryClientProvider>,
  );
  const invalidatedKeys = () =>
    invalidate.mock.calls.map((c) => (c[0] as { queryKey: unknown }).queryKey);
  return { invalidatedKeys };
}
const rowReady = (name: string) => screen.findByText(name, { selector: 'span' });
async function openPage(handlers: Record<string, Handler> = {}) {
  server = seed();
  const fn = stubApi(handlers);
  const page = renderPage();
  await rowReady('업무');
  return { fn, ...page };
}
const rowOf = (name: string) =>
  screen.getByText(name, { selector: 'span' }).closest('li') as HTMLElement;
const rowDelete = () =>
  within(rowOf('업무')).getByRole('button', { name: '삭제' }) as HTMLButtonElement;
const toast = () => within(screen.getByRole('status', { name: '알림' }));
const clickDelete = () => fireEvent.click(rowDelete());
const dialogName = "'업무' 카테고리를 삭제할까요?";
const dialog = () => screen.findByRole('alertdialog', { name: dialogName });
const bodyOfDialog = (d: HTMLElement) =>
  document.getElementById(d.getAttribute('aria-describedby') as string) as HTMLElement;
const confirm = (d: HTMLElement) =>
  fireEvent.click(within(d).getByRole('button', { name: '삭제' }));
const cancel = (d: HTMLElement) => fireEvent.click(within(d).getByRole('button', { name: '취소' }));
const gone = () => waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());

let warn: MockInstance<typeof logger.warn>;
beforeEach(() => {
  warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  document.body.style.overflow = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('FE-05 삭제를 누르면 먼저 영향을 조회하고 삭제 요청은 확인 전에 보내지 않는다', async () => {
  const d = deferred();
  const { fn } = await openPage({ [IMPACT]: () => d.promise });
  clickDelete();
  await waitFor(() => expect(rowDelete().disabled).toBe(true));
  expect(rowDelete().getAttribute('aria-busy')).toBe('true');
  expect(callsTo(fn, IMPACT).length).toBe(1);
  expect(screen.queryByRole('alertdialog')).toBeNull();
  clickDelete();
  expect(callsTo(fn, IMPACT).length).toBe(1);
  expect(callsTo(fn, DEL).length).toBe(0);
  d.resolve(jsonResponse(200, impactOf()));
  await dialog();
  expect(callsTo(fn, DEL).length).toBe(0);
  expect(callsTo(fn, IMPACT).length).toBe(1);
});

test('D-04 / FR-05 일정도 공유도 없으면 `이 카테고리를 삭제합니다.` 한 줄만 보인다', async () => {
  await openPage();
  clickDelete();
  const d = await dialog();
  expect(bodyOfDialog(d).textContent).toBe('이 카테고리를 삭제합니다.');
  expect(within(d).queryAllByRole('listitem').length).toBe(0);
  expect(within(d).queryByRole('heading', { name: '공유에 미치는 영향' })).toBeNull();
  expect(within(d).getByRole('button', { name: '삭제' })).toBeTruthy();
  expect(within(d).getByRole('button', { name: '취소' })).toBeTruthy();
});

test('D-04 / BR-37·BR-38·F-04 영향 전체가 BE-13 응답과 일치한다', async () => {
  await openPage({
    [IMPACT]: json(
      200,
      impactOf({
        movedScheduleCount: 12,
        autoStoppedShareRequests: [si(5, lee)],
        narrowedShareRequests: [si(6, park)],
        newlyExposedShareRequests: [si(7, choi)],
      }),
    ),
  });
  clickDelete();
  const body = bodyOfDialog(await dialog());
  const items = within(body).getAllByRole('listitem');
  expect(items.map((li) => li.textContent)).toEqual([
    MOVED12,
    '이영희: 마지막 공유 카테고리여서 공유가 자동으로 중지됩니다.',
    "박민수: 공유 범위에서 '업무'가 빠집니다.",
    "최철수: '기본'을 공유 중이어서 옮겨진 일정 12건이 최철수에게 새로 보입니다.",
  ]);
  expect(
    within(body).getAllByRole('heading', { level: 3, name: '공유에 미치는 영향' }).length,
  ).toBe(1);
  const warning = body.querySelectorAll('ul[data-tone="warning"]');
  expect(warning.length).toBe(1);
  expect(within(warning[0] as HTMLElement).getAllByRole('listitem').length).toBe(1);
  expect(warning[0].textContent).toContain('최철수');
  for (const li of items) {
    expect(li.textContent?.startsWith('- ')).toBe(false);
    expect(li.textContent?.startsWith('! ')).toBe(false);
  }
});

test('D-04 해당 항목이 없으면 그 줄을 생략한다', async () => {
  await openPage({ [IMPACT]: json(200, impactOf({ movedScheduleCount: 3 })) });
  clickDelete();
  let body = bodyOfDialog(await dialog());
  expect(within(body).getAllByRole('listitem').length).toBe(1);
  expect(within(body).queryByRole('heading', { name: '공유에 미치는 영향' })).toBeNull();
  cleanup();

  await openPage({ [IMPACT]: json(200, impactOf({ narrowedShareRequests: [si(6, park)] })) });
  clickDelete();
  body = bodyOfDialog(await dialog());
  const items = within(body).getAllByRole('listitem');
  expect(items.length).toBe(1);
  expect(items[0].textContent).toBe("박민수: 공유 범위에서 '업무'가 빠집니다.");
  expect(within(body).getByRole('heading', { name: '공유에 미치는 영향' })).toBeTruthy();
  cleanup();

  await openPage({
    [IMPACT]: json(
      200,
      impactOf({ movedScheduleCount: 3, autoStoppedShareRequests: [si(5, lee)] }),
    ),
  });
  clickDelete();
  body = bodyOfDialog(await dialog());
  expect(body.querySelector('ul[data-tone="warning"]')).toBeNull();
  expect(within(body).getAllByRole('listitem').length).toBe(2);
});

test('D-04 동명이인은 이메일 앞부분을 병기한다', async () => {
  await openPage({
    [IMPACT]: json(
      200,
      impactOf({
        narrowedShareRequests: [
          si(1, who(20, '김철수', 'kim@example.com')),
          si(2, who(21, '김철수', 'park@example.com')),
        ],
      }),
    ),
  });
  clickDelete();
  const texts = within(bodyOfDialog(await dialog()))
    .getAllByRole('listitem')
    .map((li) => li.textContent);
  expect(texts[0]).toContain('김철수 (kim@…)');
  expect(texts[1]).toContain('김철수 (park@…)');
});

test('SC-04 A1 취소하면 아무것도 바뀌지 않는다', async () => {
  const { fn } = await openPage();
  clickDelete();
  cancel(await dialog());
  expect(screen.queryByRole('alertdialog')).toBeNull();
  clickDelete();
  await dialog();
  fireEvent.keyDown(document, { key: 'Escape' });
  await gone();
  expect(callsTo(fn, DEL).length).toBe(0);
  expect(screen.getByRole('status', { name: '알림' }).textContent?.trim()).toBe('');
  expect(rowOf('업무')).toBeTruthy();
});

test('SC-04 / FR-05 확인하면 삭제되고 토스트·목록 갱신·무효화가 일어난다', async () => {
  const { fn, invalidatedKeys } = await openPage();
  clickDelete();
  confirm(await dialog());
  await toast().findByText("'업무' 카테고리를 삭제했습니다.");
  expect(callsTo(fn, DEL).length).toBe(1);
  await gone();
  await waitFor(() => expect(callsTo(fn, 'GET /categories').length).toBe(2));
  await waitFor(() => expect(screen.queryByText('업무', { selector: 'span' })).toBeNull());
  const keys = invalidatedKeys();
  for (const k of [['categories'], ['schedules'], ['occurrences'], ['share-requests']]) {
    expect(keys).toContainEqual(k);
  }
});

test('FE-05 / NFR-06 삭제 실패는 다이얼로그를 유지하고 변경 없음을 알린다', async () => {
  let n = 0;
  const { fn } = await openPage({
    [DEL]: () => {
      n += 1;
      if (n === 1) return serverError(500, 'INTERNAL_ERROR')();
      server = server.filter((c) => c.id !== 2);
      return Promise.resolve(jsonResponse(204));
    },
  });
  clickDelete();
  const d = await dialog();
  confirm(d);
  const alert = await within(d).findByRole('alert');
  expect(alert.textContent).toBe('삭제하지 못했습니다. 변경된 내용은 없습니다.');
  expect(screen.getByRole('alertdialog', { name: dialogName })).toBeTruthy();
  expect(screen.getByRole('status', { name: '알림' }).textContent?.trim()).toBe('');
  expect(callsTo(fn, 'GET /categories').length).toBe(1);
  expect(rowOf('업무')).toBeTruthy();
  expect(warn).toHaveBeenCalledWith('카테고리 삭제 실패', 500, 'INTERNAL_ERROR');
  confirm(d);
  await toast().findByText("'업무' 카테고리를 삭제했습니다.");
  await gone();
  expect(callsTo(fn, DEL).length).toBe(2);
});

test('F-04 삭제 중 이미 삭제됐으면(404) 닫고 안내·재조회한다', async () => {
  const { fn } = await openPage({ [DEL]: serverError(404, 'CATEGORY_NOT_FOUND') });
  clickDelete();
  confirm(await dialog());
  await toast().findByText('이미 삭제된 카테고리입니다.');
  await gone();
  await waitFor(() => expect(callsTo(fn, 'GET /categories').length).toBe(2));
});

test("F-04 삭제 중 '기본'으로 거부(409 DEFAULT_CATEGORY_IMMUTABLE)되면 닫고 안내·재조회한다", async () => {
  const { fn } = await openPage({ [DEL]: serverError(409, 'DEFAULT_CATEGORY_IMMUTABLE') });
  clickDelete();
  confirm(await dialog());
  await toast().findByText('기본 카테고리는 이름을 바꾸거나 삭제할 수 없습니다.');
  await gone();
  await waitFor(() => expect(callsTo(fn, 'GET /categories').length).toBe(2));
});

test('FE-05 영향 조회가 실패하면 다이얼로그 없이 토스트로 알리고 다시 시도할 수 있다', async () => {
  const f500 = (await openPage({ [IMPACT]: serverError(500, 'INTERNAL_ERROR') })).fn;
  clickDelete();
  await toast().findByText('삭제 영향을 확인하지 못했습니다. 다시 시도해 주세요.');
  expect(screen.queryByRole('alertdialog')).toBeNull();
  await waitFor(() => expect(rowDelete().disabled).toBe(false));
  expect(warn).toHaveBeenCalledWith('삭제 영향 조회 실패', 500, 'INTERNAL_ERROR');
  expect(callsTo(f500, 'GET /categories').length).toBe(1);
  cleanup();

  const f404 = (await openPage({ [IMPACT]: serverError(404, 'CATEGORY_NOT_FOUND') })).fn;
  clickDelete();
  await toast().findByText('이미 삭제된 카테고리입니다.');
  await waitFor(() => expect(callsTo(f404, 'GET /categories').length).toBe(2));
  expect(screen.queryByRole('alertdialog')).toBeNull();
  cleanup();

  const f409 = (await openPage({ [IMPACT]: serverError(409, 'DEFAULT_CATEGORY_IMMUTABLE') })).fn;
  clickDelete();
  await toast().findByText('기본 카테고리는 이름을 바꾸거나 삭제할 수 없습니다.');
  await waitFor(() => expect(callsTo(f409, 'GET /categories').length).toBe(2));
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

test('FE-05 영향 조회는 클릭마다 새로 한다(캐시 안 함)', async () => {
  const { fn } = await openPage();
  clickDelete();
  cancel(await dialog());
  await gone();
  clickDelete();
  await dialog();
  expect(callsTo(fn, IMPACT).length).toBe(2);
});

test('FE-05 로그에는 카테고리 이름·서버 메시지·토큰이 없다', async () => {
  await openPage({ [IMPACT]: serverError(500, 'INTERNAL_ERROR') });
  clickDelete();
  await toast().findByText('삭제 영향을 확인하지 못했습니다. 다시 시도해 주세요.');
  cleanup();
  await openPage({ [DEL]: serverError(500, 'INTERNAL_ERROR') });
  clickDelete();
  const d = await dialog();
  confirm(d);
  await within(d).findByRole('alert');
  const logged = JSON.stringify(warn.mock.calls);
  for (const s of ['업무', 'SERVER-MSG-XYZ', 'Bearer']) expect(logged, s).not.toContain(s);
});
