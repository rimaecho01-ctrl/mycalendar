import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import type { ShareRequest } from '../../api/types';
import {
  KIM,
  KIM2,
  ME,
  deferred,
  jsonResponse,
  makeShareRequest,
  serverError,
  stubApi,
  type StubHandler,
} from '../../test-support/api-stub';
import {
  currentLocation,
  logSpies,
  renderApp,
  setupAppTestLifecycle,
} from '../../test-support/render-app';

setupAppTestLifecycle();

type Handlers = Parameters<typeof stubApi>[0];

const DECIDED = '2026-12-02T10:00:00+09:00';
// 내 일정을 보는 사람(내가 소유자)
const sharing = (over: Partial<ShareRequest> = {}) =>
  makeShareRequest({
    id: 300,
    requesterId: KIM.id,
    requester: KIM,
    ownerId: ME.id,
    owner: ME,
    status: 'APPROVED',
    decidedAt: DECIDED,
    sharedCategoryIds: [2],
    ...over,
  });
// 내가 구독 중인 사람
const subscribed = (over: Partial<ShareRequest> = {}) =>
  makeShareRequest({ id: 400, status: 'APPROVED', decidedAt: DECIDED, ...over });

// 서버 대역: role 로 두 목록을 가를 뿐이다. 중지·해지는 해당 항목을 목록에서 빼 준다(결과는 서버가 정한 값).
let owners: ShareRequest[] = [];
let subs: ShareRequest[] = [];
const listing: StubHandler = ({ query }) =>
  jsonResponse(200, { items: query.get('role') === 'owner' ? owners : subs });
const removeFrom =
  (which: 'owners' | 'subs', id: number, status: ShareRequest['status']): StubHandler =>
  () => {
    const gone = (which === 'owners' ? owners : subs).find((r) => r.id === id) as ShareRequest;
    if (which === 'owners') owners = owners.filter((r) => r.id !== id);
    else subs = subs.filter((r) => r.id !== id);
    return jsonResponse(200, { ...gone, status, endedAt: DECIDED });
  };

async function openManage(
  o: ShareRequest[],
  s: ShareRequest[],
  handlers: Handlers = {},
  entry = '/shares/manage',
) {
  owners = o;
  subs = s;
  const stub = stubApi({ 'GET /share-requests': listing, ...handlers });
  const app = renderApp(entry);
  await screen.findByRole('heading', { level: 1, name: '공유' });
  return { stub, app };
}
const OWNER_REGION = '내 일정을 공유 중인 사람';
const SUB_REGION = '내가 구독 중인 사람';
const region = (name: string) => within(screen.getByRole('region', { name }));
const KIM_ROW = '김철수 (kim@example.com)';
const rowIn = (name: string, label = KIM_ROW) =>
  region(name).findByRole('listitem', { name: label });
const toast = () => within(screen.getByRole('status', { name: '알림' }));
const FAILED = '처리하지 못했습니다. 변경된 내용은 없습니다.';
const ENDED = '이미 끝난 공유입니다.';

describe('표시', () => {
  test('FE-11 SCR-15 두 섹션이 각 role·APPROVED 요청으로 채워지고 행에 이름·이메일·승인일이 보인다', async () => {
    const { stub } = await openManage([sharing()], [subscribed({ owner: KIM2, ownerId: KIM2.id })]);
    const own = await rowIn(OWNER_REGION);
    expect(within(own).getByText('승인 2026-12-02')).toBeTruthy();
    const sub = await rowIn(SUB_REGION, '김철수 (kim2@example.com)');
    expect(within(sub).getByText('승인 2026-12-02')).toBeTruthy();
    const queries = stub
      .calls('GET /share-requests')
      .map((c) => `${c.query.get('role')}:${c.query.getAll('status')}`);
    expect(queries).toContain('owner:APPROVED');
    expect(queries).toContain('requester:APPROVED');
  });

  test('FE-11 SCR-15 공유 카테고리 칩은 sharedCategoryIds 를 카테고리 이름으로 보이고 없는 id 는 건너뛴다', async () => {
    await openManage([sharing({ sharedCategoryIds: [2, 99, 1] })], [subscribed()]);
    const own = await rowIn(OWNER_REGION);
    expect(within(own).getByText('업무')).toBeTruthy();
    expect(within(own).getByText('기본')).toBeTruthy();
    expect(own.textContent).not.toContain('99');
  });

  test('FE-11 SCR-15 W-09 구독 행에는 카테고리를 보이지 않고 소유자 색 점이 있다', async () => {
    await openManage([], [subscribed({ sharedCategoryIds: [1, 2] })]);
    const sub = await rowIn(SUB_REGION);
    expect(within(sub).queryByText('업무')).toBeNull();
    expect(within(sub).queryByText('기본')).toBeNull();
    const chip = within(sub).getByText(KIM_ROW);
    expect(chip.getAttribute('style') ?? '').toContain(`--owner`);
    expect(chip.getAttribute('style') ?? '').toContain(`--owner-${KIM.id}`);
  });

  test('FE-11 FR-22 [카테고리 변경] 버튼은 없다(FE-16 전까지)', async () => {
    await openManage([sharing()], [subscribed()]);
    await rowIn(OWNER_REGION);
    await rowIn(SUB_REGION);
    expect(screen.queryByRole('button', { name: '카테고리 변경' })).toBeNull();
  });

  test('FE-11 F-12 동명이인 두 구독 행이 이메일로 구분된다', async () => {
    await openManage(
      [],
      [subscribed({ id: 1 }), subscribed({ id: 2, owner: KIM2, ownerId: KIM2.id })],
    );
    expect(await rowIn(SUB_REGION, '김철수 (kim@example.com)')).toBeTruthy();
    expect(await rowIn(SUB_REGION, '김철수 (kim2@example.com)')).toBeTruthy();
  });

  test('FE-11 SCR-15 카테고리 조회가 실패해도 칩만 생략하고 행은 보인다', async () => {
    await openManage([sharing()], [], { 'GET /categories': serverError(500) });
    const own = await rowIn(OWNER_REGION);
    expect(within(own).queryByText('업무')).toBeNull();
    expect(within(own).getByRole('button', { name: '공유 중지' })).toBeTruthy();
  });
});

describe('빈 상태·로딩·오류', () => {
  test('FE-11 SCR-15 두 빈 상태 문구', async () => {
    await openManage([], []);
    expect(
      await region(OWNER_REGION).findByText('내 일정을 공유 중인 사람이 없습니다.'),
    ).toBeTruthy();
    expect(await region(SUB_REGION).findByText('구독 중인 사람이 없습니다.')).toBeTruthy();
    expect(region(OWNER_REGION).queryByRole('button', { name: '공유 요청 보내기' })).toBeNull();
  });

  test('FE-11 SCR-15 구독 빈 상태의 [공유 요청 보내기]는 공유 요청 모달을 연다', async () => {
    await openManage([], []);
    fireEvent.click(await region(SUB_REGION).findByRole('button', { name: '공유 요청 보내기' }));
    await screen.findByRole('dialog', { name: '공유 요청 보내기' });
    expect(currentLocation()).toBe('/shares/manage?share=new');
  });

  test('FE-11 SCR-15 섹션별 스켈레톤 2행', async () => {
    const d = deferred();
    stubApi({ 'GET /share-requests': () => d.promise.then((r) => r.clone()) });
    renderApp('/shares/manage');
    const skeletons = await screen.findAllByRole('status', { name: '불러오는 중' });
    expect(skeletons).toHaveLength(2);
    for (const s of skeletons) expect(s.querySelectorAll('[aria-hidden]')).toHaveLength(2);
    d.resolve(jsonResponse(200, { items: [] }));
    await region(SUB_REGION).findByText('구독 중인 사람이 없습니다.');
  });

  test('FE-11 SCR-15 한쪽 조회가 실패해도 다른 쪽은 보이고 [다시 시도]로 복구한다', async () => {
    owners = [sharing()];
    subs = [];
    const stub = stubApi({
      'GET /share-requests': (call) =>
        call.query.get('role') === 'requester' ? serverError(500)(call) : listing(call),
    });
    renderApp('/shares/manage');
    expect(await rowIn(OWNER_REGION)).toBeTruthy();
    expect(await region(SUB_REGION).findByText('일시적인 오류가 발생했습니다.')).toBeTruthy();
    expect(logSpies.warn).toHaveBeenCalledWith('공유 요청 목록 조회 실패', 500, 'INTERNAL_ERROR');
    subs = [subscribed()];
    stub.set('GET /share-requests', listing);
    fireEvent.click(region(SUB_REGION).getByRole('button', { name: '다시 시도' }));
    expect(await rowIn(SUB_REGION)).toBeTruthy();
  });
});

describe('공유 중지 (D-05)', () => {
  const openStop = async (handlers: Handlers = {}) => {
    const ctx = await openManage([sharing()], [], handlers);
    fireEvent.click(within(await rowIn(OWNER_REGION)).getByRole('button', { name: '공유 중지' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: '김철수님과의 공유를 중지할까요?',
    });
    return { ...ctx, dialog: within(dialog) };
  };

  test('FE-11 D-05 문구와 버튼, 취소하면 POST 0회', async () => {
    const { stub, dialog } = await openStop();
    expect(
      dialog.getByText(
        '김철수님은 더 이상 내 일정을 볼 수 없습니다. 중지한 공유는 다시 열 수 없고, 상대가 새로 요청해야 합니다.',
      ),
    ).toBeTruthy();
    fireEvent.click(dialog.getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(stub.count('POST /share-requests/300/stop')).toBe(0);
    expect(screen.getByRole('listitem', { name: KIM_ROW })).toBeTruthy();
  });

  test('FE-11 BR-26 확인하면 POST …/stop, 행이 사라지고 토스트·무효화', async () => {
    const { stub, app, dialog } = await openStop({
      'POST /share-requests/300/stop': removeFrom('owners', 300, 'STOPPED'),
    });
    fireEvent.click(dialog.getByRole('button', { name: '공유 중지' }));
    expect(await toast().findByText('공유를 중지했습니다.')).toBeTruthy();
    expect(stub.count('POST /share-requests/300/stop')).toBe(1);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(
      await region(OWNER_REGION).findByText('내 일정을 공유 중인 사람이 없습니다.'),
    ).toBeTruthy();
    const keys = app.invalidatedKeys();
    for (const k of [['share-requests'], ['schedules'], ['occurrences'], ['categories']])
      expect(keys).toContainEqual(k);
  });

  test('FE-11 SCR-09 중지 500 은 다이얼로그 유지와 실패 문구, 행 그대로', async () => {
    const { dialog } = await openStop({ 'POST /share-requests/300/stop': serverError(500) });
    fireEvent.click(dialog.getByRole('button', { name: '공유 중지' }));
    expect(await dialog.findByText(FAILED)).toBeTruthy();
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(JSON.stringify(logSpies.warn.mock.calls)).not.toMatch(/SERVER-MSG|kim@/);
  });

  test('FE-11 SCR-15 중지 409 는 이미 끝난 공유 토스트(서버 문구 아님), 재조회, 다이얼로그 닫힘', async () => {
    const { stub, dialog } = await openStop({
      'POST /share-requests/300/stop': serverError(409, 'SHARE_REQUEST_ALREADY_PROCESSED'),
    });
    const before = stub.count('GET /share-requests');
    fireEvent.click(dialog.getByRole('button', { name: '공유 중지' }));
    expect(await toast().findByText(ENDED)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(stub.count('GET /share-requests')).toBeGreaterThan(before));
    expect(screen.queryByText('SERVER-MSG-XYZ')).toBeNull();
  });

  test('FE-11 SCR-15 중지 404 SHARE_REQUEST_NOT_FOUND 도 이미 끝난 공유', async () => {
    const { dialog } = await openStop({
      'POST /share-requests/300/stop': serverError(404, 'SHARE_REQUEST_NOT_FOUND'),
    });
    fireEvent.click(dialog.getByRole('button', { name: '공유 중지' }));
    expect(await toast().findByText(ENDED)).toBeTruthy();
  });

  test('FE-11 NFR-06 확인 중에는 버튼이 비활성이고 연타해도 POST 1회', async () => {
    const d = deferred();
    const { stub, dialog } = await openStop({ 'POST /share-requests/300/stop': () => d.promise });
    const confirm = dialog.getByRole('button', { name: '공유 중지' }) as HTMLButtonElement;
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(confirm.disabled).toBe(true));
    expect(stub.count('POST /share-requests/300/stop')).toBe(1);
    d.resolve(jsonResponse(200, sharing({ status: 'STOPPED' })));
    await toast().findByText('공유를 중지했습니다.');
  });
});

describe('구독 해지', () => {
  const openUnsub = async (handlers: Handlers = {}, entry?: string) => {
    const ctx = await openManage([], [subscribed()], handlers, entry);
    fireEvent.click(within(await rowIn(SUB_REGION)).getByRole('button', { name: '구독 해지' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: '김철수님의 일정 구독을 해지할까요?',
    });
    return { ...ctx, dialog: within(dialog) };
  };

  test('FE-11 D-05 문구와 버튼, 취소하면 POST 0회', async () => {
    const { stub, dialog } = await openUnsub();
    expect(
      dialog.getByText(
        '김철수님의 일정이 내 목록과 캘린더에서 사라집니다. 다시 보려면 새로 요청해야 합니다.',
      ),
    ).toBeTruthy();
    fireEvent.click(dialog.getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(stub.count('POST /share-requests/400/unsubscribe')).toBe(0);
  });

  test('FE-11 BR-26 확인하면 POST …/unsubscribe, 행이 사라지고 토스트·무효화', async () => {
    const { stub, app, dialog } = await openUnsub({
      'POST /share-requests/400/unsubscribe': removeFrom('subs', 400, 'UNSUBSCRIBED'),
    });
    fireEvent.click(dialog.getByRole('button', { name: '구독 해지' }));
    expect(await toast().findByText('구독을 해지했습니다.')).toBeTruthy();
    expect(stub.count('POST /share-requests/400/unsubscribe')).toBe(1);
    expect(await region(SUB_REGION).findByText('구독 중인 사람이 없습니다.')).toBeTruthy();
    const keys = app.invalidatedKeys();
    for (const k of [['share-requests'], ['schedules'], ['occurrences'], ['categories']])
      expect(keys).toContainEqual(k);
  });

  test('FE-11 SCR-09 해지 500 은 다이얼로그 유지와 실패 문구, 행 그대로', async () => {
    const { dialog } = await openUnsub({
      'POST /share-requests/400/unsubscribe': serverError(500),
    });
    fireEvent.click(dialog.getByRole('button', { name: '구독 해지' }));
    expect(await dialog.findByText(FAILED)).toBeTruthy();
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(screen.getByRole('listitem', { name: KIM_ROW })).toBeTruthy();
  });

  test('FE-11 SCR-15 해지 409 는 이미 끝난 공유 토스트와 재조회, 다이얼로그 닫힘', async () => {
    const { dialog } = await openUnsub({
      'POST /share-requests/400/unsubscribe': serverError(409, 'SHARE_REQUEST_ALREADY_PROCESSED'),
    });
    fireEvent.click(dialog.getByRole('button', { name: '구독 해지' }));
    expect(await toast().findByText(ENDED)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  test('FE-11 NFR-06 해지 확인 연타해도 POST 1회', async () => {
    const d = deferred();
    const { stub, dialog } = await openUnsub({
      'POST /share-requests/400/unsubscribe': () => d.promise,
    });
    const confirm = dialog.getByRole('button', { name: '구독 해지' }) as HTMLButtonElement;
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(confirm.disabled).toBe(true));
    expect(stub.count('POST /share-requests/400/unsubscribe')).toBe(1);
    d.resolve(jsonResponse(200, subscribed({ status: 'UNSUBSCRIBED' })));
    await toast().findByText('구독을 해지했습니다.');
  });

  test('FE-08 BR-26 해지하면 같은 캐시를 쓰는 일정 목록의 소유자 필터 후보에서 사라진다', async () => {
    owners = [];
    subs = [subscribed()];
    stubApi({
      'GET /share-requests': listing,
      'POST /share-requests/400/unsubscribe': removeFrom('subs', 400, 'UNSUBSCRIBED'),
    });
    renderApp('/schedules');
    const filter = () => within(screen.getByRole('group', { name: '소유자' }));
    await filter().findByRole('checkbox', { name: '김철수' });

    const main = within(screen.getByRole('navigation', { name: '주 메뉴' }));
    fireEvent.click(main.getByRole('link', { name: /^공유/ }));
    fireEvent.click(await screen.findByRole('link', { name: '공유 관리' }));
    fireEvent.click(within(await rowIn(SUB_REGION)).getByRole('button', { name: '구독 해지' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: '김철수님의 일정 구독을 해지할까요?',
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '구독 해지' }));
    await toast().findByText('구독을 해지했습니다.');

    fireEvent.click(main.getByRole('link', { name: '일정 목록' }));
    await screen.findByRole('heading', { level: 1, name: '일정 목록' });
    await waitFor(() => expect(filter().queryByRole('checkbox', { name: '김철수' })).toBeNull());
    expect(filter().getByRole('checkbox', { name: '나' })).toBeTruthy();
  });
});
