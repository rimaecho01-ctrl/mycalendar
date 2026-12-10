import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi, type MockInstance } from 'vitest';
import { ToastProvider } from '../../components/ToastProvider';
import type { Category } from '../../api/types';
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
const seed = () => [cat(1, '기본', true), cat(2, '업무', false, 2), cat(3, '개인'), cat(4, 'Work')];

type Handler = (init?: RequestInit) => Promise<Response>;
const jsonResponse = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const serverError =
  (status: number, code: string, details: unknown[] = []): Handler =>
  () =>
    Promise.resolve(jsonResponse(status, { error: { code, message: 'SERVER-MSG-XYZ', details } }));
function deferred() {
  let resolve!: (r: Response) => void;
  const promise = new Promise<Response>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

let server: Category[] = [];
const bodyOf = (init?: RequestInit) => JSON.parse(init?.body as string) as { name: string };

function patchHandler(id: number): Handler {
  return (init) => {
    const row = server.find((c) => c.id === id) as Category;
    row.name = bodyOf(init).name;
    return Promise.resolve(jsonResponse(200, row));
  };
}
const defaults = (): Record<string, Handler> => ({
  'GET /categories': () => Promise.resolve(jsonResponse(200, { items: [...server] })),
  'POST /categories': (init) => {
    const created = cat(100 + server.length, bodyOf(init).name);
    server.push(created);
    return Promise.resolve(jsonResponse(201, created));
  },
  'PATCH /categories/2': patchHandler(2),
  'PATCH /categories/4': patchHandler(4),
});

function keyOf(input: Parameters<typeof fetch>[0], init?: RequestInit) {
  const url = new URL(String(input));
  return `${init?.method ?? 'GET'} ${url.pathname.replace('/api/v1', '')}`;
}
function stubApi(handlers: Record<string, Handler> = {}) {
  const all = { ...defaults(), ...handlers };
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
  return { client, invalidatedKeys };
}
const rowReady = (name: string) => screen.findByText(name, { selector: 'span' });
async function openPage(handlers: Record<string, Handler> = {}) {
  const fn = stubApi(handlers);
  const page = renderPage();
  await rowReady('업무');
  return { fn, ...page };
}

const rowOf = (name: string) =>
  screen.getByText(name, { selector: 'span' }).closest('li') as HTMLElement;
const toast = () => within(screen.getByRole('status', { name: '알림' }));
const addInput = () => screen.getByLabelText('새 카테고리') as HTMLInputElement;
const editInput = () => screen.getByRole('textbox', { name: '카테고리 이름' }) as HTMLInputElement;
const noEditInput = () => screen.queryByRole('textbox', { name: '카테고리 이름' });
const startEdit = (name: string) =>
  fireEvent.click(within(rowOf(name)).getByRole('button', { name: '이름 변경' }));
const type = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });
const addButton = () => screen.getByRole('button', { name: '추가' }) as HTMLButtonElement;
const submitAdd = () => fireEvent.click(addButton());
const save = () => fireEvent.click(screen.getByRole('button', { name: '저장' }));
const DUP = '이미 있는 카테고리 이름입니다.';
const GENERIC = '일시적인 오류가 발생했습니다.';
const FAMILY = '👨‍👩‍👧';

let warn: MockInstance<typeof logger.warn>;
beforeEach(() => {
  server = seed();
  warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  document.body.style.overflow = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const expectNoLeak = (...extra: string[]) => {
  const logged = JSON.stringify(warn.mock.calls);
  for (const s of ['SERVER-MSG-XYZ', 'Bearer', ...extra]) expect(logged, s).not.toContain(s);
};

test('FE-05 로딩 중에는 스켈레톤을 보이고 끝나면 행을 보인다', async () => {
  const d = deferred();
  stubApi({ 'GET /categories': () => d.promise });
  renderPage();
  expect(screen.getByRole('status', { name: '불러오는 중' })).toBeTruthy();
  expect(addInput()).toBeTruthy();
  expect(screen.getAllByRole('heading', { level: 1 }).length).toBe(1);
  expect(screen.getByRole('heading', { level: 1, name: '카테고리 관리' })).toBeTruthy();
  d.resolve(jsonResponse(200, { items: server }));
  await rowReady('업무');
  expect(screen.queryByRole('status', { name: '불러오는 중' })).toBeNull();
});

test('W-10 목록은 서버 순서 그대로 기본 → 일반 행을 보이고 공유 배지는 sharedCount>0 일 때만', async () => {
  await openPage();
  const list = screen.getByRole('list', { name: '카테고리 목록' });
  const rows = within(list).getAllByRole('listitem');
  expect(rows.length).toBe(4);
  ['기본', '업무', '개인', 'Work'].forEach((name, i) =>
    expect(rows[i].textContent).toContain(name),
  );
  expect(within(rowOf('업무')).getByText('공유 중 (2명)')).toBeTruthy();
  expect(within(rowOf('개인')).queryByText(/공유 중/)).toBeNull();
  expect(rowOf('업무').querySelector('[aria-hidden="true"]')?.textContent).toBe('업');
});

test('W-10 서버가 순서를 바꿔 주면 그 순서 그대로 보인다', async () => {
  server = [cat(1, '기본', true), cat(3, '개인'), cat(2, '업무', false, 2), cat(4, 'Work')];
  stubApi();
  renderPage();
  await rowReady('업무');
  const rows = within(screen.getByRole('list', { name: '카테고리 목록' })).getAllByRole('listitem');
  ['기본', '개인', '업무', 'Work'].forEach((name, i) =>
    expect(rows[i].textContent).toContain(name),
  );
});

test("BR-05 '기본' 행에는 이름 변경·삭제 버튼이 없다", async () => {
  await openPage();
  const base = rowOf('기본');
  expect(within(base).queryAllByRole('button').length).toBe(0);
  expect(within(base).getByText('기본 카테고리 · 이름 변경·삭제 불가')).toBeTruthy();
  const work = within(rowOf('업무'));
  expect(work.getByRole('button', { name: '이름 변경' })).toBeTruthy();
  expect(work.getByRole('button', { name: '삭제' })).toBeTruthy();
  expect(work.getByRole('button', { name: '업무 메뉴' })).toBeTruthy();
  expect(screen.getAllByRole('button', { name: '이름 변경' }).length).toBe(3);
});

test("W-10 '기본'이 공유 중이면 기본 행에도 배지만 보이고 버튼은 없다", async () => {
  server = [cat(1, '기본', true, 1), cat(2, '업무')];
  await openPage();
  const base = within(rowOf('기본'));
  expect(base.getByText('공유 중 (1명)')).toBeTruthy();
  expect(base.queryAllByRole('button').length).toBe(0);
});

test("FE-05 '기본'만 있으면 빈 상태 문구를 보이고 일반 카테고리가 있으면 숨긴다", async () => {
  const msg = '카테고리를 추가해 일정을 분류해 보세요.';
  server = [cat(1, '기본', true)];
  stubApi();
  renderPage();
  await rowReady('기본');
  expect(screen.getByText(msg)).toBeTruthy();
  cleanup();
  server = [cat(1, '기본', true), cat(2, '업무')];
  stubApi();
  renderPage();
  await rowReady('업무');
  expect(screen.queryByText(msg)).toBeNull();
});

test('FE-05 목록 조회 실패는 배너와 다시 시도로 처리하고 로그에는 status·code 만 남긴다', async () => {
  let n = 0;
  const fn = stubApi({
    'GET /categories': () => {
      n += 1;
      return n === 1
        ? serverError(500, 'INTERNAL_ERROR')()
        : Promise.resolve(jsonResponse(200, { items: server }));
    },
  });
  renderPage();
  const alert = await screen.findByRole('alert');
  expect(within(alert).getByText(GENERIC)).toBeTruthy();
  expect(addInput()).toBeTruthy();
  expect(warn).toHaveBeenCalledWith('카테고리 목록 조회 실패', 500, 'INTERNAL_ERROR');
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await rowReady('업무');
  expect(callsTo(fn, 'GET /categories').length).toBe(2);
  expect(screen.queryByRole('alert')).toBeNull();
  expectNoLeak('업무');
});

test('FE-05 목록 조회가 네트워크 오류여도 배너를 보이고 로그에 민감 정보가 없다', async () => {
  stubApi({ 'GET /categories': () => Promise.reject(new TypeError('Failed to fetch')) });
  renderPage();
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(warn.mock.calls.some((c) => c[0] === '카테고리 목록 조회 실패')).toBe(true);
  expectNoLeak('Failed to fetch');
});

test('SC-03 추가 입력은 0/20 카운터를 보이고 공백을 뺀 글자 수를 센다', async () => {
  await openPage();
  expect(screen.getByText('0/20')).toBeTruthy();
  type(addInput(), '업무2');
  expect(screen.getByText('3/20')).toBeTruthy();
  type(addInput(), '  업무2  ');
  expect(screen.getByText('3/20')).toBeTruthy();
  type(addInput(), '가'.repeat(21));
  expect(screen.getByText('21/20').getAttribute('data-over')).toBe('true');
});

test('FR-04 / SC-03 카테고리를 추가하면 저장·초기화·토스트·목록 갱신', async () => {
  const { fn, invalidatedKeys } = await openPage();
  type(addInput(), '  회의  ');
  submitAdd();
  await toast().findByText("'회의' 카테고리를 추가했습니다.");
  const posts = callsTo(fn, 'POST /categories');
  expect(posts.length).toBe(1);
  expect(bodyOf(posts[0][1])).toEqual({ name: '회의' });
  expect(addInput().value).toBe('');
  expect(screen.getByText('0/20')).toBeTruthy();
  await rowReady('회의');
  expect(callsTo(fn, 'GET /categories').length).toBe(2);
  expect(invalidatedKeys()).toContainEqual(['categories']);
});

test('BR-47 빈 이름·공백만이면 문구를 입력 아래 보이고 요청하지 않는다', async () => {
  const { fn } = await openPage();
  type(addInput(), '   ');
  submitAdd();
  const msg = screen.getByText('카테고리 이름을 입력해 주세요.');
  expect(addInput().getAttribute('aria-invalid')).toBe('true');
  expect(addInput().getAttribute('aria-describedby')).toBe(msg.id);
  expect(msg.getAttribute('role')).toBeNull();
  expect(document.activeElement).toBe(addInput());
  expect(callsTo(fn, 'POST /categories').length).toBe(0);
});

test('BR-47 21자는 문구, 20자(앞뒤 공백 별도)는 통과', async () => {
  const { fn } = await openPage();
  type(addInput(), '가'.repeat(21));
  submitAdd();
  screen.getByText('카테고리 이름은 20자 이하로 입력해 주세요.');
  expect(callsTo(fn, 'POST /categories').length).toBe(0);
  type(addInput(), ` ${'나'.repeat(20)} `);
  submitAdd();
  await waitFor(() => expect(callsTo(fn, 'POST /categories').length).toBe(1));
  expect(bodyOf(callsTo(fn, 'POST /categories')[0][1]).name).toBe('나'.repeat(20));
});

test('BR-47 글자 수는 그래핌 기준이다', async () => {
  const { fn } = await openPage();
  type(addInput(), FAMILY.repeat(21));
  submitAdd();
  screen.getByText('카테고리 이름은 20자 이하로 입력해 주세요.');
  expect(callsTo(fn, 'POST /categories').length).toBe(0);
  type(addInput(), FAMILY.repeat(20));
  submitAdd();
  await waitFor(() => expect(callsTo(fn, 'POST /categories').length).toBe(1));
});

test("BR-07 이미 있는 이름(공백·대소문자 무시, '기본' 포함)은 문구를 보이고 요청하지 않는다", async () => {
  for (const value of ['업무', ' 업무 ', 'work', '기본']) {
    server = seed();
    const { fn } = await openPage();
    type(addInput(), value);
    submitAdd();
    const msg = screen.getByText(DUP);
    expect(addInput().getAttribute('aria-describedby')).toBe(msg.id);
    expect(callsTo(fn, 'POST /categories').length, value).toBe(0);
    cleanup();
  }
});

test('BR-07 첫 글자만 같은 이름은 허용한다', async () => {
  const { fn } = await openPage();
  type(addInput(), '업체');
  submitAdd();
  await waitFor(() => expect(callsTo(fn, 'POST /categories').length).toBe(1));
});

test('BR-07 서버 409 CATEGORY_NAME_DUPLICATE 도 같은 문구를 입력 아래에 보인다', async () => {
  const { fn } = await openPage({
    'POST /categories': serverError(409, 'CATEGORY_NAME_DUPLICATE'),
  });
  type(addInput(), '신규');
  submitAdd();
  const msg = await screen.findByText(DUP);
  expect(callsTo(fn, 'POST /categories').length).toBe(1);
  expect(addInput().value).toBe('신규');
  expect(addInput().getAttribute('aria-describedby')).toBe(msg.id);
  await waitFor(() => expect(document.activeElement).toBe(addInput()));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(addButton().disabled).toBe(false);
  expect(screen.getByRole('status', { name: '알림' }).textContent?.trim()).toBe('');
});

test('FE-05 서버 400 name 필드 오류는 값 길이 기준 문구로, 길이가 정상이면 배너로 처리한다', async () => {
  await openPage({
    'POST /categories': serverError(400, 'VALIDATION_FAILED', [{ field: 'name', reason: 'BLANK' }]),
  });
  type(addInput(), '신규');
  submitAdd();
  const alert = await screen.findByRole('alert');
  expect(within(alert).getByText(GENERIC)).toBeTruthy();
  expect(screen.queryByText(DUP)).toBeNull();
  expect(screen.queryByText('카테고리 이름을 입력해 주세요.')).toBeNull();
  expect(addInput().value).toBe('신규');
});

test('FE-05 서버 500·네트워크 오류는 상단 배너로 알리고 입력값을 유지한다', async () => {
  let n = 0;
  const third = deferred();
  await openPage({
    'POST /categories': () => {
      n += 1;
      if (n === 1) return serverError(500, 'INTERNAL_ERROR')();
      if (n === 2) return Promise.reject(new TypeError('Failed to fetch'));
      return third.promise;
    },
  });
  type(addInput(), '신규');
  submitAdd();
  const alert = await screen.findByRole('alert');
  expect(within(alert).getByText(GENERIC)).toBeTruthy();
  expect(addInput().value).toBe('신규');
  expect(addButton().disabled).toBe(false);
  expect(warn).toHaveBeenCalledWith('카테고리 추가 실패', 500, 'INTERNAL_ERROR');
  // 네트워크 오류
  submitAdd();
  await waitFor(() =>
    expect(warn.mock.calls.filter((c) => c[0] === '카테고리 추가 실패').length).toBe(2),
  );
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(addInput().value).toBe('신규');
  // 다음 제출 시작 시 배너가 사라진다
  submitAdd();
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  third.resolve(
    jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: 'x', details: [] } }),
  );
  await screen.findByRole('alert');
  expectNoLeak('신규', 'Failed to fetch');
});

test('FE-05 추가 처리 중에는 버튼이 비활성이고 중복 제출되지 않는다', async () => {
  const d = deferred();
  const { fn } = await openPage({ 'POST /categories': () => d.promise });
  type(addInput(), '신규');
  submitAdd();
  await waitFor(() => expect(addButton().disabled).toBe(true));
  submitAdd();
  fireEvent.submit(screen.getByRole('form', { name: '카테고리 추가' }));
  expect(callsTo(fn, 'POST /categories').length).toBe(1);
  expect(addButton().getAttribute('aria-busy')).toBe('true');
  d.resolve(jsonResponse(201, cat(50, '신규')));
  await waitFor(() => expect(addButton().disabled).toBe(false));
});

test('SC-03 [이름 변경]을 누르면 인라인 입력으로 바뀌고 입력에 포커스된다', async () => {
  await openPage();
  startEdit('업무');
  expect(editInput().value).toBe('업무');
  expect(document.activeElement).toBe(editInput());
  expect(screen.getByText('2/20')).toBeTruthy();
  const row = editInput().closest('li') as HTMLElement;
  expect(within(row).getByRole('button', { name: '저장' })).toBeTruthy();
  expect(within(row).getByRole('button', { name: '취소' })).toBeTruthy();
  expect(within(row).queryByRole('button', { name: '이름 변경' })).toBeNull();
  expect(within(row).queryByRole('button', { name: '삭제' })).toBeNull();
  expect(within(rowOf('개인')).getByRole('button', { name: '이름 변경' })).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('SC-03 / FR-04 이름을 바꿔 저장하면 반영된다', async () => {
  const { fn, invalidatedKeys } = await openPage();
  startEdit('업무');
  type(editInput(), '프로젝트');
  save();
  await toast().findByText('카테고리 이름을 변경했습니다.');
  const patches = callsTo(fn, 'PATCH /categories/2');
  expect(patches.length).toBe(1);
  expect(bodyOf(patches[0][1])).toEqual({ name: '프로젝트' });
  expect(noEditInput()).toBeNull();
  await rowReady('프로젝트');
  expect(callsTo(fn, 'GET /categories').length).toBe(2);
  const keys = invalidatedKeys();
  for (const k of [['categories'], ['schedules'], ['occurrences']]) expect(keys).toContainEqual(k);
});

test('FR-04 Enter(폼 제출)는 저장, Esc·취소 버튼은 취소다', async () => {
  const { fn } = await openPage();
  startEdit('업무');
  type(editInput(), '프로젝트');
  fireEvent.submit(screen.getByRole('form', { name: '카테고리 이름 변경' }));
  await rowReady('프로젝트');
  expect(callsTo(fn, 'PATCH /categories/2').length).toBe(1);
  startEdit('프로젝트');
  type(editInput(), '다른이름');
  fireEvent.keyDown(editInput(), { key: 'Escape' });
  expect(noEditInput()).toBeNull();
  expect(rowOf('프로젝트')).toBeTruthy();
  startEdit('프로젝트');
  type(editInput(), '다른이름');
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(noEditInput()).toBeNull();
  expect(rowOf('프로젝트')).toBeTruthy();
  expect(callsTo(fn, 'PATCH /categories/2').length).toBe(1);
});

test('FR-04 Esc 는 IME 조합 중에는 무시한다', async () => {
  await openPage();
  startEdit('업무');
  fireEvent.keyDown(editInput(), { key: 'Escape', isComposing: true });
  expect(editInput()).toBeTruthy();
});

test('BR-07 값이 그대로면 저장 없이 닫는다', async () => {
  const { fn } = await openPage();
  for (const value of ['업무', ' 업무 ']) {
    startEdit('업무');
    type(editInput(), value);
    save();
    expect(noEditInput()).toBeNull();
  }
  expect(callsTo(fn, 'PATCH /categories/2').length).toBe(0);
  expect(screen.getByRole('status', { name: '알림' }).textContent?.trim()).toBe('');
});

test('BR-07 이름 변경도 중복이면 인라인 문구, 자기 이름의 대소문자 변경은 허용', async () => {
  for (const value of ['work', '기본', '개인']) {
    server = seed();
    const { fn } = await openPage();
    startEdit('업무');
    type(editInput(), value);
    save();
    const msg = screen.getByText(DUP);
    expect(editInput().getAttribute('aria-describedby')).toBe(msg.id);
    expect(editInput().getAttribute('aria-invalid')).toBe('true');
    expect(callsTo(fn, 'PATCH /categories/2').length, value).toBe(0);
    cleanup();
  }
  server = seed();
  const { fn } = await openPage();
  startEdit('Work');
  type(editInput(), 'work');
  save();
  await waitFor(() => expect(callsTo(fn, 'PATCH /categories/4').length).toBe(1));
  expect(bodyOf(callsTo(fn, 'PATCH /categories/4')[0][1])).toEqual({ name: 'work' });
});

test('BR-47 이름 변경 빈 값·21자는 인라인 문구', async () => {
  const { fn } = await openPage();
  startEdit('업무');
  type(editInput(), '   ');
  save();
  screen.getByText('카테고리 이름을 입력해 주세요.');
  type(editInput(), '가'.repeat(21));
  save();
  screen.getByText('카테고리 이름은 20자 이하로 입력해 주세요.');
  expect(callsTo(fn, 'PATCH /categories/2').length).toBe(0);
  expect(editInput()).toBeTruthy();
});

test('BR-07 이름 변경 서버 409 CATEGORY_NAME_DUPLICATE 는 같은 문구를 입력 아래에 보인다', async () => {
  await openPage({ 'PATCH /categories/2': serverError(409, 'CATEGORY_NAME_DUPLICATE') });
  startEdit('업무');
  type(editInput(), '신규');
  save();
  const msg = await screen.findByText(DUP);
  expect(editInput().value).toBe('신규');
  expect(editInput().getAttribute('aria-describedby')).toBe(msg.id);
  await waitFor(() => expect(document.activeElement).toBe(editInput()));
  expect(screen.queryByRole('alert')).toBeNull();
});

test('F-04 이름 변경 서버 500 은 인라인 배너로 알리고 편집을 유지한다', async () => {
  await openPage({ 'PATCH /categories/2': serverError(500, 'INTERNAL_ERROR') });
  startEdit('업무');
  type(editInput(), '신규');
  save();
  const row = editInput().closest('li') as HTMLElement;
  expect(await within(row).findByRole('alert')).toBeTruthy();
  expect(within(row).getByText(GENERIC)).toBeTruthy();
  expect(editInput().value).toBe('신규');
  expect(warn).toHaveBeenCalledWith('카테고리 이름 변경 실패', 500, 'INTERNAL_ERROR');
  expectNoLeak('신규', '업무');
});

test('F-04 이름 변경 중 404 CATEGORY_NOT_FOUND 는 닫고 안내·재조회한다', async () => {
  const { fn } = await openPage({ 'PATCH /categories/2': serverError(404, 'CATEGORY_NOT_FOUND') });
  startEdit('업무');
  type(editInput(), '신규');
  save();
  await toast().findByText('이미 삭제된 카테고리입니다.');
  expect(noEditInput()).toBeNull();
  await waitFor(() => expect(callsTo(fn, 'GET /categories').length).toBe(2));
});

test('F-04 이름 변경 중 409 DEFAULT_CATEGORY_IMMUTABLE 은 닫고 안내·재조회한다', async () => {
  const { fn } = await openPage({
    'PATCH /categories/2': serverError(409, 'DEFAULT_CATEGORY_IMMUTABLE'),
  });
  startEdit('업무');
  type(editInput(), '신규');
  save();
  await toast().findByText('기본 카테고리는 이름을 바꾸거나 삭제할 수 없습니다.');
  expect(noEditInput()).toBeNull();
  await waitFor(() => expect(callsTo(fn, 'GET /categories').length).toBe(2));
});

test('FE-05 편집은 한 번에 한 행만', async () => {
  await openPage();
  startEdit('업무');
  startEdit('개인');
  const inputs = screen.getAllByRole('textbox', { name: '카테고리 이름' }) as HTMLInputElement[];
  expect(inputs.length).toBe(1);
  expect(inputs[0].value).toBe('개인');
});

test('FE-05 이름 변경 처리 중에는 저장 중복·취소·Esc 가 무시된다', async () => {
  const d = deferred();
  const { fn } = await openPage({ 'PATCH /categories/2': () => d.promise });
  startEdit('업무');
  type(editInput(), '프로젝트');
  const saveBtn = () => screen.getByRole('button', { name: '저장' }) as HTMLButtonElement;
  save();
  await waitFor(() => expect(saveBtn().disabled).toBe(true));
  save();
  fireEvent.submit(screen.getByRole('form', { name: '카테고리 이름 변경' }));
  expect(callsTo(fn, 'PATCH /categories/2').length).toBe(1);
  expect(saveBtn().getAttribute('aria-busy')).toBe('true');
  expect((screen.getByRole('button', { name: '취소' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.keyDown(editInput(), { key: 'Escape' });
  expect(editInput()).toBeTruthy();
  const row = server.find((c) => c.id === 2) as Category;
  row.name = '프로젝트';
  d.resolve(jsonResponse(200, row));
  await waitFor(() => expect(noEditInput()).toBeNull());
});
