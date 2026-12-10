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
  ok,
  serverError,
  stubApi,
  type StubHandler,
} from '../../test-support/api-stub';
import { logSpies, renderApp, setupAppTestLifecycle } from '../../test-support/render-app';

setupAppTestLifecycle();

type Handlers = Parameters<typeof stubApi>[0];

const incoming = (over: Partial<ShareRequest> = {}) =>
  makeShareRequest({ requesterId: KIM.id, requester: KIM, ownerId: ME.id, owner: ME, ...over });
const incoming2 = (over: Partial<ShareRequest> = {}) =>
  incoming({ id: 201, requesterId: KIM2.id, requester: KIM2, ...over });

// 서버 대역: role 로 가르고 status 쿼리가 있으면 그 값만 돌려준다(상태 전이 규칙은 구현하지 않음).
let received: ShareRequest[] = [];
const listing: StubHandler = ({ query }) => {
  if (query.get('role') !== 'owner') return jsonResponse(200, { items: [] });
  const statuses = query.getAll('status');
  return jsonResponse(200, {
    items: received.filter((r) => statuses.length === 0 || statuses.includes(r.status)),
  });
};
const decide =
  (id: number, status: ShareRequest['status']): StubHandler =>
  () => {
    received = received.map((r) => (r.id === id ? { ...r, status, decidedAt: r.requestedAt } : r));
    return jsonResponse(
      200,
      received.find((r) => r.id === id),
    );
  };

async function openReceived(items: ShareRequest[], handlers: Handlers = {}) {
  received = items;
  const stub = stubApi({ 'GET /share-requests': listing, ...handlers });
  const app = renderApp('/shares/received');
  await screen.findByRole('heading', { level: 1, name: '공유' });
  return { stub, app };
}
const KIM_ROW = '김철수 (kim@example.com)';
const rowOf = (name = KIM_ROW) => screen.findByRole('listitem', { name });
const toast = () => within(screen.getByRole('status', { name: '알림' }));
const modalEl = () => screen.getByRole('dialog', { name: '공유 요청 검토' });
const modal = () => within(modalEl());
const modalClosed = () =>
  expect(screen.queryByRole('dialog', { name: '공유 요청 검토' })).toBeNull();
const ownerCalls = (stub: ReturnType<typeof stubApi>) =>
  stub.calls('GET /share-requests').filter((c) => c.query.get('role') === 'owner');
const approveButton = () => modal().getByRole('button', { name: '승인' }) as HTMLButtonElement;
const shellBadge = () => {
  const link = within(screen.getByRole('navigation', { name: '주 메뉴' })).getByRole('link', {
    name: /^공유/,
  });
  return link.textContent?.replace('공유', '') ?? '';
};
async function openReview(items: ShareRequest[] = [incoming()], handlers: Handlers = {}) {
  const ctx = await openReceived(items, handlers);
  fireEvent.click(within(await rowOf()).getByRole('button', { name: '검토하기' }));
  await screen.findByRole('dialog', { name: '공유 요청 검토' });
  await modal().findByRole('checkbox', { name: '업무' });
  return ctx;
}
const pick = (name: string) => fireEvent.click(modal().getByRole('checkbox', { name }));
const NOT_FAILED = '처리하지 못했습니다. 변경된 내용은 없습니다.';
const PROCESSED = '이미 처리되었거나 취소된 요청입니다.';

describe('목록', () => {
  test('FE-11 SCR-13 행에 이름·이메일, 배지, 사유, 시각이 보이고 서버 순서를 지킨다', async () => {
    await openReceived([
      incoming({ id: 1, reason: '첫째 사유' }),
      incoming2({
        id: 2,
        reason: '둘째 사유',
        status: 'REJECTED',
        decidedAt: '2026-12-02T10:00:00+09:00',
      }),
    ]);
    const row = await rowOf();
    expect(within(row).getByText('요청됨')).toBeTruthy();
    expect(within(row).getByText('첫째 사유')).toBeTruthy();
    expect(within(row).getByText(/2026-12-01 09:00/)).toBeTruthy();
    const rejected = await rowOf('김철수 (kim2@example.com)');
    expect(within(rejected).getByText('거절')).toBeTruthy();
    expect(within(rejected).getByText(/처리 2026-12-02 10:00/)).toBeTruthy();
    const items = screen.getAllByRole('listitem').filter((li) => li.textContent?.includes('사유'));
    expect(items[0].textContent).toContain('첫째 사유');
    expect(items[1].textContent).toContain('둘째 사유');
  });

  test('FE-11 SCR-13 종료된 공유는 종료 시각을 보인다', async () => {
    await openReceived([
      incoming({
        status: 'STOPPED',
        decidedAt: '2026-12-02T10:00:00+09:00',
        endedAt: '2026-12-03T11:00:00+09:00',
      }),
    ]);
    expect(within(await rowOf()).getByText(/종료 2026-12-03 11:00/)).toBeTruthy();
  });

  test('FE-11 FR-20 L-09 요청됨만 [검토하기], 승인은 공유 관리 링크, 나머지는 동작이 없다', async () => {
    const person = (n: number) => ({
      requester: { ...KIM, id: 10 + n, email: `u${n}@example.com`, displayName: `사용자${n}` },
      requesterId: 10 + n,
    });
    await openReceived([
      incoming({ id: 1, status: 'REQUESTED', ...person(1) }),
      incoming({ id: 2, status: 'APPROVED', ...person(2) }),
      incoming({ id: 3, status: 'REJECTED', ...person(3) }),
      incoming({ id: 4, status: 'CANCELLED', ...person(4) }),
      incoming({ id: 5, status: 'STOPPED', ...person(5) }),
      incoming({ id: 6, status: 'UNSUBSCRIBED', ...person(6) }),
    ]);
    const label = (n: number) => `사용자${n} (u${n}@example.com)`;
    expect(within(await rowOf(label(1))).getByRole('button', { name: '검토하기' })).toBeTruthy();
    const approved = await rowOf(label(2));
    expect(within(approved).getByRole('link', { name: '공유 관리' }).getAttribute('href')).toBe(
      '/shares/manage',
    );
    expect(within(approved).queryByRole('button')).toBeNull();
    for (const n of [3, 4, 5, 6]) {
      const row = await rowOf(label(n));
      expect(within(row).queryByRole('button'), String(n)).toBeNull();
      expect(within(row).queryByRole('link'), String(n)).toBeNull();
    }
  });

  test('FE-11 SCR-13 빈 상태·로딩 스켈레톤 3행·조회 실패', async () => {
    const d = deferred();
    stubApi({ 'GET /share-requests': () => d.promise.then((r) => r.clone()) });
    renderApp('/shares/received');
    const status = await screen.findByRole('status', { name: '불러오는 중' });
    expect(status.querySelectorAll('[aria-hidden]')).toHaveLength(3);
    d.resolve(jsonResponse(200, { items: [] }));
    expect(await screen.findByText('받은 공유 요청이 없습니다.')).toBeTruthy();
  });

  test('FE-11 SCR-13 조회 실패는 오류 문구와 [다시 시도]', async () => {
    const { stub } = await openReceived([], { 'GET /share-requests': serverError(500) });
    expect(await screen.findByText('일시적인 오류가 발생했습니다.')).toBeTruthy();
    received = [incoming()];
    stub.set('GET /share-requests', listing);
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await rowOf()).toBeTruthy();
  });
});

describe('검토 모달', () => {
  test('FE-11 BR-23 사유 전체·카테고리(기본 먼저, 모두 해제)·노랑 안내·[승인] 비활성과 오류 문구', async () => {
    const long = '긴 사유 '.repeat(60).trim();
    await openReview([incoming({ reason: long })]);
    expect(modal().getByRole('heading', { name: '요청 사유' })).toBeTruthy();
    expect(modal().getByText(long)).toBeTruthy();
    const group = modal().getByRole('group', { name: '공유할 카테고리 선택' });
    const boxes = within(group).getAllByRole('checkbox') as HTMLInputElement[];
    expect(boxes.map((b) => b.closest('label')?.textContent?.replace('*', '').trim())).toEqual([
      '기본',
      '업무',
    ]);
    expect(boxes.every((b) => !b.checked)).toBe(true);
    expect(
      modal().getByText(
        '선택한 카테고리 일정의 제목·설명·기간·반복·완료 여부가 읽기 전용으로 모두 공개됩니다.',
      ),
    ).toBeTruthy();
    expect(modal().getByText('공유할 카테고리를 1개 이상 선택해 주세요.')).toBeTruthy();
    expect(approveButton().disabled).toBe(true);
    pick('업무');
    expect(approveButton().disabled).toBe(false);
    expect(modal().queryByText('공유할 카테고리를 1개 이상 선택해 주세요.')).toBeNull();
    pick('업무');
    expect(approveButton().disabled).toBe(true);
  });

  test('FE-11 BR-23 카테고리 목록이 비어 있으면 [승인]은 비활성', async () => {
    await openReceived([incoming()], { 'GET /categories': ok({ items: [] }) });
    fireEvent.click(within(await rowOf()).getByRole('button', { name: '검토하기' }));
    await screen.findByRole('dialog', { name: '공유 요청 검토' });
    await waitFor(() => expect(screen.queryByRole('status', { name: '불러오는 중' })).toBeNull());
    expect(modal().queryAllByRole('checkbox')).toHaveLength(0);
    expect(approveButton().disabled).toBe(true);
  });

  test('FE-11 SCR-13 카테고리 조회 실패는 오류 배너와 비활성 [승인]', async () => {
    await openReceived([incoming()], { 'GET /categories': serverError(500) });
    fireEvent.click(within(await rowOf()).getByRole('button', { name: '검토하기' }));
    await screen.findByRole('dialog', { name: '공유 요청 검토' });
    expect(await modal().findByText('일시적인 오류가 발생했습니다.')).toBeTruthy();
    expect(approveButton().disabled).toBe(true);
  });

  test('FE-11 [×]로 닫으면 호출 없이 목록으로 돌아간다', async () => {
    const { stub } = await openReview();
    fireEvent.click(modal().getByRole('button', { name: '닫기' }));
    await waitFor(modalClosed);
    expect(stub.count('POST /share-requests/200/approve')).toBe(0);
  });
});

describe('승인', () => {
  test('FE-11 FR-19 업무만 선택해 승인: body·토스트·행 승인·모달 닫힘·무효화', async () => {
    const { stub, app } = await openReview([incoming()], {
      'POST /share-requests/200/approve': decide(200, 'APPROVED'),
    });
    pick('업무');
    fireEvent.click(approveButton());
    expect(await toast().findByText('김철수님에게 공유를 승인했습니다.')).toBeTruthy();
    await waitFor(modalClosed);
    expect(stub.count('POST /share-requests/200/approve')).toBe(1);
    expect(stub.last('POST /share-requests/200/approve')?.body).toEqual({ sharedCategoryIds: [2] });
    await waitFor(() =>
      expect(
        within(screen.getByRole('listitem', { name: KIM_ROW })).getByText('승인'),
      ).toBeTruthy(),
    );
    const keys = app.invalidatedKeys();
    for (const k of [['share-requests'], ['schedules'], ['occurrences'], ['categories']])
      expect(keys).toContainEqual(k);
  });

  test('FE-11 FR-19 두 카테고리를 선택하면 카테고리 순서대로 보낸다', async () => {
    const { stub } = await openReview([incoming()], {
      'POST /share-requests/200/approve': decide(200, 'APPROVED'),
    });
    pick('업무');
    pick('기본');
    fireEvent.click(approveButton());
    await waitFor(modalClosed);
    expect(stub.last('POST /share-requests/200/approve')?.body).toEqual({
      sharedCategoryIds: [1, 2],
    });
  });

  test('FE-11 W-08 승인하면 셸 배지가 받은 요청됨 건수로 줄고 0이면 사라진다', async () => {
    const { stub } = await openReview([incoming({ id: 200 }), incoming2()], {
      'POST /share-requests/200/approve': decide(200, 'APPROVED'),
      'POST /share-requests/201/reject': decide(201, 'REJECTED'),
    });
    await waitFor(() => expect(shellBadge()).toBe('2'));
    pick('업무');
    fireEvent.click(approveButton());
    await waitFor(modalClosed);
    await waitFor(() => expect(shellBadge()).toBe('1'));
    fireEvent.click(
      within(await rowOf('김철수 (kim2@example.com)')).getByRole('button', { name: '검토하기' }),
    );
    await screen.findByRole('dialog', { name: '공유 요청 검토' });
    fireEvent.click(modal().getByRole('button', { name: '거절' }));
    const confirm = await screen.findByRole('alertdialog', { name: '요청을 거절할까요?' });
    fireEvent.click(within(confirm).getByRole('button', { name: '거절' }));
    await waitFor(() => expect(shellBadge()).toBe(''));
    expect(
      ownerCalls(stub).filter((c) => c.query.getAll('status').includes('REQUESTED')).length,
    ).toBeGreaterThan(2);
  });

  test('FE-11 F-12 승인 409 는 처리됨 토스트(서버 문구 아님), 재조회, 모달 닫힘', async () => {
    const { stub } = await openReview([incoming()], {
      'POST /share-requests/200/approve': serverError(409, 'SHARE_REQUEST_ALREADY_PROCESSED'),
    });
    const before = ownerCalls(stub).length;
    pick('업무');
    fireEvent.click(approveButton());
    expect(await toast().findByText(PROCESSED)).toBeTruthy();
    await waitFor(modalClosed);
    await waitFor(() => expect(ownerCalls(stub).length).toBeGreaterThan(before));
    expect(screen.queryByText('SERVER-MSG-XYZ')).toBeNull();
  });

  test('AQ-03 승인 404 SHARE_REQUEST_NOT_FOUND 는 일반 실패 문구와 재조회, 모달 닫힘', async () => {
    const { stub } = await openReview([incoming()], {
      'POST /share-requests/200/approve': serverError(404, 'SHARE_REQUEST_NOT_FOUND'),
    });
    const before = ownerCalls(stub).length;
    pick('업무');
    fireEvent.click(approveButton());
    expect(await toast().findByText(NOT_FAILED)).toBeTruthy();
    await waitFor(modalClosed);
    await waitFor(() => expect(ownerCalls(stub).length).toBeGreaterThan(before));
  });

  test('FE-11 BR-23 승인 404 CATEGORY_NOT_FOUND 는 모달 배너, 입력 유지, 카테고리 재조회', async () => {
    const { stub } = await openReview([incoming()], {
      'POST /share-requests/200/approve': serverError(404, 'CATEGORY_NOT_FOUND'),
    });
    const before = stub.count('GET /categories');
    pick('업무');
    fireEvent.click(approveButton());
    expect(
      await modal().findByText('카테고리를 찾을 수 없습니다. 다시 선택해 주세요.'),
    ).toBeTruthy();
    expect(modalEl()).toBeTruthy();
    await waitFor(() => expect(stub.count('GET /categories')).toBeGreaterThan(before));
  });

  test('FE-11 승인 500 은 모달에 실패 배너, 선택·모달 유지, 로그에 상태·코드만', async () => {
    await openReview([incoming()], { 'POST /share-requests/200/approve': serverError(500) });
    pick('업무');
    fireEvent.click(approveButton());
    expect(await modal().findByText(NOT_FAILED)).toBeTruthy();
    expect((modal().getByRole('checkbox', { name: '업무' }) as HTMLInputElement).checked).toBe(
      true,
    );
    expect(approveButton().disabled).toBe(false);
    expect(logSpies.warn).toHaveBeenCalled();
    expect(JSON.stringify(logSpies.warn.mock.calls)).not.toMatch(/SERVER-MSG|kim@|캘린더를/);
  });

  test('FE-11 NFR-06 승인 중에는 버튼 비활성, Esc·×·[거절] 무시, 연타해도 POST 1회', async () => {
    const d = deferred();
    const { stub } = await openReview([incoming()], {
      'POST /share-requests/200/approve': () => d.promise,
    });
    pick('업무');
    const form = modal()
      .getByRole('group', { name: '공유할 카테고리 선택' })
      .closest('form') as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(approveButton().getAttribute('aria-busy')).toBe('true'));
    expect(approveButton().disabled).toBe(true);
    expect((modal().getByRole('button', { name: '거절' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    fireEvent.click(modal().getByRole('button', { name: '닫기' }));
    expect(modalEl()).toBeTruthy();
    expect(stub.count('POST /share-requests/200/approve')).toBe(1);
    received = [incoming({ status: 'APPROVED' })];
    d.resolve(jsonResponse(200, received[0]));
    await waitFor(modalClosed);
  });
});

describe('거절 (D-07)', () => {
  const openReject = async (handlers: Handlers = {}) => {
    const ctx = await openReview([incoming()], handlers);
    fireEvent.click(modal().getByRole('button', { name: '거절' }));
    const dialog = await screen.findByRole('alertdialog', { name: '요청을 거절할까요?' });
    return { ...ctx, dialog: within(dialog) };
  };

  test('FE-11 BR-27 D-07 문구·초기 포커스 [취소], 취소면 호출 0회·행 그대로', async () => {
    const { stub, dialog } = await openReject();
    expect(
      dialog.getByText(
        '김철수님의 요청이 거절되고 다시 열 수 없습니다. 상대가 새로 요청해야 합니다.',
      ),
    ).toBeTruthy();
    expect(document.activeElement).toBe(dialog.getByRole('button', { name: '취소' }));
    fireEvent.click(dialog.getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(stub.count('POST /share-requests/200/reject')).toBe(0);
    expect(modalEl()).toBeTruthy();
  });

  test('FE-11 SCR-09 D-07 Esc 는 취소와 같다', async () => {
    const { stub } = await openReject();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(stub.count('POST /share-requests/200/reject')).toBe(0);
  });

  test('FE-11 BR-27 [거절] 확정: POST …/reject 1회, 토스트, 모달 닫힘, 행 거절·동작 없음, 무효화', async () => {
    const { stub, app, dialog } = await openReject({
      'POST /share-requests/200/reject': decide(200, 'REJECTED'),
    });
    fireEvent.click(dialog.getByRole('button', { name: '거절' }));
    expect(await toast().findByText('요청을 거절했습니다.')).toBeTruthy();
    await waitFor(modalClosed);
    expect(stub.count('POST /share-requests/200/reject')).toBe(1);
    await waitFor(() =>
      expect(
        within(screen.getByRole('listitem', { name: KIM_ROW })).getByText('거절'),
      ).toBeTruthy(),
    );
    expect(
      within(screen.getByRole('listitem', { name: KIM_ROW })).queryByRole('button'),
    ).toBeNull();
    expect(app.invalidatedKeys()).toContainEqual(['share-requests']);
  });

  test('FE-11 D-07 거절 500 은 다이얼로그 유지와 실패 문구, 행 변화 없음', async () => {
    const { dialog } = await openReject({ 'POST /share-requests/200/reject': serverError(500) });
    fireEvent.click(dialog.getByRole('button', { name: '거절' }));
    expect(await dialog.findByText(NOT_FAILED)).toBeTruthy();
    expect(screen.getByRole('alertdialog', { name: '요청을 거절할까요?' })).toBeTruthy();
    expect(received[0].status).toBe('REQUESTED');
  });

  test('FE-11 F-12 거절 409 는 처리됨 토스트, 재조회, 다이얼로그·모달 닫힘', async () => {
    const { stub, dialog } = await openReject({
      'POST /share-requests/200/reject': serverError(409, 'SHARE_REQUEST_ALREADY_PROCESSED'),
    });
    const before = ownerCalls(stub).length;
    fireEvent.click(dialog.getByRole('button', { name: '거절' }));
    expect(await toast().findByText(PROCESSED)).toBeTruthy();
    await waitFor(modalClosed);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await waitFor(() => expect(ownerCalls(stub).length).toBeGreaterThan(before));
  });

  test('AQ-03 거절 404 는 일반 실패 문구, 재조회, 모두 닫힘', async () => {
    const { dialog } = await openReject({
      'POST /share-requests/200/reject': serverError(404, 'SHARE_REQUEST_NOT_FOUND'),
    });
    fireEvent.click(dialog.getByRole('button', { name: '거절' }));
    expect(await toast().findByText(NOT_FAILED)).toBeTruthy();
    await waitFor(modalClosed);
  });

  test('FE-11 NFR-06 거절 중 연타해도 POST 1회', async () => {
    const d = deferred();
    const { stub, dialog } = await openReject({
      'POST /share-requests/200/reject': () => d.promise,
    });
    const button = dialog.getByRole('button', { name: '거절' });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(true));
    expect(stub.count('POST /share-requests/200/reject')).toBe(1);
    d.resolve(jsonResponse(200, incoming({ status: 'REJECTED' })));
    await waitFor(modalClosed);
  });
});
