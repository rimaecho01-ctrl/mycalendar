import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import type { ShareRequest } from '../../api/types';
import {
  KIM,
  KIM2,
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

// 서버 대역: role 로 보낸/받은 목록만 가르고 상태·정렬 규칙은 구현하지 않는다.
let sent: ShareRequest[] = [];
const listing: StubHandler = ({ query }) =>
  jsonResponse(200, { items: query.get('role') === 'requester' ? sent : [] });

async function openSent(items: ShareRequest[], handlers: Handlers = {}) {
  sent = items;
  const stub = stubApi({ 'GET /share-requests': listing, ...handlers });
  const app = renderApp('/shares/sent');
  await screen.findByRole('heading', { level: 1, name: '공유' });
  return { stub, app };
}
const rowOf = (name: string) => screen.findByRole('listitem', { name });
const toast = () => within(screen.getByRole('status', { name: '알림' }));
const requesterCalls = (stub: ReturnType<typeof stubApi>) =>
  stub.calls('GET /share-requests').filter((c) => c.query.get('role') === 'requester');
const KIM_ROW = '김철수 (kim@example.com)';

describe('보낸 요청 목록', () => {
  test('FE-10 SCR-14 행에 상대 이름·이메일, 상태 배지, 사유, 요청 시각(KST)이 보이고 서버 순서를 지킨다', async () => {
    await openSent([
      makeShareRequest({ id: 1, reason: '첫째 사유', requestedAt: '2026-12-01T00:30:00Z' }),
      makeShareRequest({ id: 2, owner: KIM2, ownerId: KIM2.id, reason: '둘째 사유' }),
    ]);
    const row = await rowOf(KIM_ROW);
    expect(within(row).getByText('요청됨')).toBeTruthy();
    expect(within(row).getByText('첫째 사유')).toBeTruthy();
    expect(within(row).getByText(/2026-12-01 09:30/)).toBeTruthy();
    const items = screen.getAllByRole('listitem').filter((li) => li.textContent?.includes('사유'));
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain('첫째 사유');
    expect(items[1].textContent).toContain('둘째 사유');
  });

  test('FE-10 F-12 동명이인 두 행이 이메일로 구분된다', async () => {
    await openSent([
      makeShareRequest({ id: 1 }),
      makeShareRequest({ id: 2, owner: KIM2, ownerId: KIM2.id }),
    ]);
    expect(await rowOf('김철수 (kim@example.com)')).toBeTruthy();
    expect(await rowOf('김철수 (kim2@example.com)')).toBeTruthy();
  });

  test('FE-10 BR-42 요청됨만 [요청 취소], 승인은 공유 관리 링크, 나머지는 동작이 없다', async () => {
    const owner = (n: number) => ({
      owner: { ...KIM, id: 10 + n, email: `u${n}@example.com`, displayName: `사용자${n}` },
      ownerId: 10 + n,
    });
    await openSent([
      makeShareRequest({ id: 1, status: 'REQUESTED', ...owner(1) }),
      makeShareRequest({
        id: 2,
        status: 'APPROVED',
        decidedAt: '2026-12-02T09:00:00+09:00',
        ...owner(2),
      }),
      makeShareRequest({ id: 3, status: 'REJECTED', ...owner(3) }),
      makeShareRequest({ id: 4, status: 'CANCELLED', ...owner(4) }),
      makeShareRequest({ id: 5, status: 'STOPPED', ...owner(5) }),
      makeShareRequest({ id: 6, status: 'UNSUBSCRIBED', ...owner(6) }),
    ]);
    const label = (n: number) => `사용자${n} (u${n}@example.com)`;
    const r1 = await rowOf(label(1));
    expect(within(r1).getByRole('button', { name: '요청 취소' })).toBeTruthy();
    const r2 = await rowOf(label(2));
    expect(within(r2).getByText('승인')).toBeTruthy();
    expect(within(r2).getByRole('link', { name: '공유 관리' }).getAttribute('href')).toBe(
      '/shares/manage',
    );
    expect(within(r2).queryByRole('button')).toBeNull();
    for (const [n, text] of [
      [3, '거절'],
      [4, '취소'],
      [5, '중지'],
      [6, '구독 해지'],
    ] as const) {
      const row = await rowOf(label(n));
      expect(within(row).getByText(text)).toBeTruthy();
      expect(within(row).queryByRole('button'), text).toBeNull();
      expect(within(row).queryByRole('link'), text).toBeNull();
    }
  });
});

describe('요청 취소', () => {
  test('FE-10 FR-18 확인 없이 POST …/cancel 1회, 토스트, 재조회 후 배지가 취소', async () => {
    const { stub, app } = await openSent([makeShareRequest({ id: 7 })], {
      'POST /share-requests/7/cancel': () => {
        sent = [makeShareRequest({ id: 7, status: 'CANCELLED' })];
        return jsonResponse(200, sent[0]);
      },
    });
    const row = await rowOf(KIM_ROW);
    fireEvent.click(within(row).getByRole('button', { name: '요청 취소' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(await toast().findByText('요청을 취소했습니다.')).toBeTruthy();
    expect(stub.count('POST /share-requests/7/cancel')).toBe(1);
    await waitFor(() =>
      expect(
        within(screen.getByRole('listitem', { name: KIM_ROW })).getByText('취소'),
      ).toBeTruthy(),
    );
    expect(
      within(screen.getByRole('listitem', { name: KIM_ROW })).queryByRole('button'),
    ).toBeNull();
    expect(app.invalidatedKeys()).toContainEqual(['share-requests']);
  });

  test('FE-10 F-12 취소 409 는 이미 처리된 요청 토스트(서버 문구 아님)와 목록 재조회', async () => {
    const { stub } = await openSent([makeShareRequest({ id: 7 })], {
      'POST /share-requests/7/cancel': serverError(409, 'SHARE_REQUEST_ALREADY_PROCESSED'),
    });
    const row = await rowOf(KIM_ROW);
    const before = requesterCalls(stub).length;
    fireEvent.click(within(row).getByRole('button', { name: '요청 취소' }));
    expect(await toast().findByText('이미 처리된 요청입니다.')).toBeTruthy();
    await waitFor(() => expect(requesterCalls(stub).length).toBeGreaterThan(before));
    expect(screen.queryByText('SERVER-MSG-XYZ')).toBeNull();
  });

  test('AQ-03 취소 404 는 일반 실패 문구와 재조회', async () => {
    const { stub } = await openSent([makeShareRequest({ id: 7 })], {
      'POST /share-requests/7/cancel': serverError(404, 'SHARE_REQUEST_NOT_FOUND'),
    });
    const before = requesterCalls(stub).length;
    fireEvent.click(within(await rowOf(KIM_ROW)).getByRole('button', { name: '요청 취소' }));
    expect(await toast().findByText('처리하지 못했습니다. 변경된 내용은 없습니다.')).toBeTruthy();
    await waitFor(() => expect(requesterCalls(stub).length).toBeGreaterThan(before));
  });

  test('FE-10 취소 500 은 실패 문구, 행은 그대로 로그에는 상태·코드만', async () => {
    const { stub } = await openSent([makeShareRequest({ id: 7 })], {
      'POST /share-requests/7/cancel': serverError(500),
    });
    const before = requesterCalls(stub).length;
    fireEvent.click(within(await rowOf(KIM_ROW)).getByRole('button', { name: '요청 취소' }));
    expect(await toast().findByText('처리하지 못했습니다. 변경된 내용은 없습니다.')).toBeTruthy();
    expect(
      within(screen.getByRole('listitem', { name: KIM_ROW })).getByText('요청됨'),
    ).toBeTruthy();
    expect(requesterCalls(stub).length).toBe(before);
    expect(logSpies.warn).toHaveBeenCalled();
    expect(JSON.stringify(logSpies.warn.mock.calls)).not.toMatch(/SERVER-MSG|kim@|캘린더를/);
  });

  test('FE-10 FR-18 취소 중에는 그 행 버튼만 비활성이고 연타해도 POST 1회', async () => {
    const d = deferred();
    const { stub } = await openSent(
      [makeShareRequest({ id: 7 }), makeShareRequest({ id: 8, owner: KIM2, ownerId: KIM2.id })],
      { 'POST /share-requests/7/cancel': () => d.promise },
    );
    const row = await rowOf(KIM_ROW);
    const other = await rowOf('김철수 (kim2@example.com)');
    const button = within(row).getByRole('button', { name: '요청 취소' }) as HTMLButtonElement;
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(button.disabled).toBe(true));
    expect(
      (within(other).getByRole('button', { name: '요청 취소' }) as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(stub.count('POST /share-requests/7/cancel')).toBe(1);
    d.resolve(jsonResponse(200, makeShareRequest({ id: 7, status: 'CANCELLED' })));
    await toast().findByText('요청을 취소했습니다.');
  });
});

describe('상태·헤더', () => {
  test('FE-10 SCR-14 빈 상태 문구', async () => {
    await openSent([]);
    expect(await screen.findByText('보낸 공유 요청이 없습니다.')).toBeTruthy();
  });

  test('FE-10 SCR-14 로딩 중에는 스켈레톤 3행', async () => {
    const d = deferred();
    stubApi({ 'GET /share-requests': () => d.promise.then((r) => r.clone()) });
    renderApp('/shares/sent');
    const status = await screen.findByRole('status', { name: '불러오는 중' });
    expect(status.querySelectorAll('[aria-hidden]')).toHaveLength(3);
    d.resolve(jsonResponse(200, { items: [] }));
    await screen.findByText('보낸 공유 요청이 없습니다.');
  });

  test('FE-10 SCR-14 조회 실패는 오류 문구와 [다시 시도], 다시 시도하면 목록', async () => {
    const { stub } = await openSent([], { 'GET /share-requests': serverError(500) });
    expect(await screen.findByText('일시적인 오류가 발생했습니다.')).toBeTruthy();
    expect(logSpies.warn).toHaveBeenCalledWith('공유 요청 목록 조회 실패', 500, 'INTERNAL_ERROR');
    sent = [makeShareRequest()];
    stub.set('GET /share-requests', listing);
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await rowOf(KIM_ROW)).toBeTruthy();
  });

  test('FE-10 SCR-14 [+ 공유 요청]은 보낸 요청 탭에서만 보인다', async () => {
    stubApi();
    renderApp('/shares/received');
    await screen.findByRole('heading', { level: 1, name: '공유' });
    expect(screen.queryByRole('button', { name: '+ 공유 요청' })).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: '공유 관리' }));
    await waitFor(() => expect(currentLocation()).toBe('/shares/manage'));
    expect(screen.queryByRole('button', { name: '+ 공유 요청' })).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: '보낸 요청' }));
    expect(await screen.findByRole('button', { name: '+ 공유 요청' })).toBeTruthy();
  });
});
