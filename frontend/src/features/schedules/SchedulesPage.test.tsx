import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import type { Schedule } from '../../api/types';
import {
  KIM,
  KIM2,
  approvedShare,
  deferred,
  jsonResponse,
  makePage,
  makeSchedule,
  ok,
  serverError,
  stubApi,
  type StubHandler,
} from '../../test-support/api-stub';
import { currentLocation, renderApp, setupAppTestLifecycle } from '../../test-support/render-app';

setupAppTestLifecycle();

type Handlers = Parameters<typeof stubApi>[0];

// 서버 대역: 주어진 목록을 offset/limit 으로 자를 뿐 필터·정렬 규칙은 구현하지 않는다.
const pagedList =
  (all: Schedule[]): StubHandler =>
  ({ query }) => {
    const offset = Number(query.get('offset') ?? 0);
    const limit = Number(query.get('limit') ?? 50);
    return jsonResponse(200, makePage(all.slice(offset, offset + limit), all.length, offset));
  };
const shares =
  (owners: (typeof KIM)[]): StubHandler =>
  ({ query }) =>
    jsonResponse(200, {
      items: query.get('role') === 'requester' ? owners.map((o) => approvedShare(o)) : [],
    });

const mine = (id: number, title = `내 일정 ${id}`) => makeSchedule({ id, title });
const sharedBy = (id: number, owner = KIM, title = `공유 ${id}`) =>
  makeSchedule({ id, title, owner });

async function openPage(list: Schedule[] = [mine(1)], handlers: Handlers = {}, owners = [KIM]) {
  const stub = stubApi({
    'GET /schedules': pagedList(list),
    'GET /share-requests': shares(owners),
    ...handlers,
  });
  const app = renderApp('/schedules');
  await screen.findByRole('heading', { level: 1, name: '일정 목록' });
  if (owners.length > 0)
    await screen.findAllByRole('checkbox', { name: new RegExp(`^${owners[0].displayName}`) });
  return { stub, app };
}

const group = (name: string) => screen.getByRole('group', { name });
const box = (groupName: string, name: string) =>
  within(group(groupName)).getByRole('checkbox', { name }) as HTMLInputElement;
const toggle = (groupName: string, name: string) => fireEvent.click(box(groupName, name));
const lastQuery = (stub: ReturnType<typeof stubApi>) =>
  stub.last('GET /schedules')?.query as URLSearchParams;
const setDate = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const rows = () => within(screen.getByRole('list', { name: '일정 목록' })).getAllByRole('listitem');
const rowOf = (title: string) => screen.getByText(title).closest('li') as HTMLElement;
const toast = () => within(screen.getByRole('status', { name: '알림' }));
const filterToggle = (n: number) => screen.getByRole('button', { name: `필터 (${n})` });

describe('필터 요청', () => {
  test('FE-08 BR-31 초기엔 소유자·카테고리가 모두 체크, 진행 상태·기간은 비어 있다', async () => {
    await openPage();
    await within(group('카테고리')).findByRole('checkbox', { name: '업무' });
    for (const n of ['나', '김철수']) expect(box('소유자', n).checked, n).toBe(true);
    for (const n of ['기본', '업무']) expect(box('카테고리', n).checked, n).toBe(true);
    for (const n of ['시작 전', '진행 중', '완료', '기한 초과'])
      expect(box('진행 상태', n).checked, n).toBe(false);
    expect((screen.getByLabelText('기간 시작일') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('기간 종료일') as HTMLInputElement).value).toBe('');
    expect(screen.getByText('내 일정에만 적용')).toBeTruthy();
    expect(filterToggle(0)).toBeTruthy();
  });

  test('FE-08 BR-33 초기 요청에 ownerIds·categoryIds·progressStatuses·기간이 없고 기본 정렬·limit 50', async () => {
    const { stub } = await openPage();
    await within(group('카테고리')).findByRole('checkbox', { name: '업무' });
    const calls = stub.calls('GET /schedules');
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) {
      for (const k of ['ownerIds', 'categoryIds', 'progressStatuses', 'rangeStart', 'rangeEnd'])
        expect(c.query.has(k), k).toBe(false);
      expect(c.query.get('sort')).toBe('start');
      expect(c.query.get('direction')).toBe('asc');
      expect(c.query.get('limit')).toBe('50');
      expect(c.query.get('offset')).toBe('0');
    }
  });

  test('FE-08 BR-26 소유자 후보는 나 + APPROVED 구독 상대만(요청 쿼리 포함)', async () => {
    const { stub } = await openPage();
    const call = stub.calls('GET /share-requests').find((c) => c.query.get('role') === 'requester');
    expect(call?.query.getAll('status')).toEqual(['APPROVED']);
    const labels = within(group('소유자'))
      .getAllByRole('checkbox')
      .map((c) => c.closest('label')?.textContent);
    expect(labels).toEqual(['나', '김철수']);
  });

  test('FE-08 BR-26 구독이 해지되면 다시 조회할 때 후보에서 사라진다', async () => {
    const { stub, app } = await openPage();
    stub.set('GET /share-requests', shares([]));
    await act(async () => {
      await app.client.invalidateQueries({ queryKey: ['share-requests'] });
    });
    await waitFor(() =>
      expect(within(group('소유자')).queryByRole('checkbox', { name: '김철수' })).toBeNull(),
    );
    expect(box('소유자', '나')).toBeTruthy();
  });

  test('FE-08 BR-31 소유자 일부 체크 → ownerIds 에 내 id 포함', async () => {
    const { stub } = await openPage();
    toggle('소유자', '김철수');
    await waitFor(() => expect(lastQuery(stub).getAll('ownerIds')).toEqual(['1']));
    expect(lastQuery(stub).has('categoryIds')).toBe(false);
    expect(filterToggle(1)).toBeTruthy();
  });

  test('FE-08 BR-32 카테고리 일부 체크 → categoryIds 만 보내고 소유자는 그대로', async () => {
    const { stub } = await openPage();
    await within(group('카테고리')).findByRole('checkbox', { name: '업무' });
    toggle('카테고리', '업무');
    await waitFor(() => expect(lastQuery(stub).getAll('categoryIds')).toEqual(['1']));
    expect(lastQuery(stub).has('ownerIds')).toBe(false);
  });

  test('FE-08 BR-32 카테고리를 모두 해제하면 내 id 가 ownerIds 에서 빠진다', async () => {
    const { stub } = await openPage();
    await within(group('카테고리')).findByRole('checkbox', { name: '업무' });
    toggle('카테고리', '기본');
    toggle('카테고리', '업무');
    await waitFor(() => expect(lastQuery(stub).getAll('ownerIds')).toEqual(['2']));
  });

  test('FE-08 BR-31 소유자를 모두 해제하면 호출하지 않고 안내를 보인다', async () => {
    const { stub } = await openPage();
    toggle('소유자', '나');
    await waitFor(() => expect(lastQuery(stub).getAll('ownerIds')).toEqual(['2']));
    const before = stub.count('GET /schedules');
    toggle('소유자', '김철수');
    expect(await screen.findByText('조건에 맞는 일정이 없습니다.')).toBeTruthy();
    expect(stub.count('GET /schedules')).toBe(before);
  });

  test('FE-08 BR-28 W-03 기간을 한쪽만 고르면 안내 문구, 기간은 보내지 않는다', async () => {
    const { stub } = await openPage();
    setDate('기간 시작일', '2026-12-01');
    expect(await screen.findByText('시작일과 종료일을 모두 선택해 주세요.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    for (const c of stub.calls('GET /schedules')) {
      expect(c.query.has('rangeStart')).toBe(false);
      expect(c.query.has('rangeEnd')).toBe(false);
    }
  });

  test('FE-08 W-03 시작이 종료보다 늦으면 문구, 기간은 보내지 않는다', async () => {
    const { stub } = await openPage();
    setDate('기간 시작일', '2026-12-31');
    setDate('기간 종료일', '2026-12-01');
    expect(await screen.findByText('시작일이 종료일보다 늦을 수 없습니다.')).toBeTruthy();
    for (const c of stub.calls('GET /schedules')) expect(c.query.has('rangeStart')).toBe(false);
  });

  test('FE-08 BR-28 기간을 둘 다 고르면 rangeStart·rangeEnd 를 보낸다', async () => {
    const { stub } = await openPage();
    setDate('기간 시작일', '2026-12-01');
    setDate('기간 종료일', '2026-12-31');
    await waitFor(() => expect(lastQuery(stub).get('rangeStart')).toBe('2026-12-01'));
    expect(lastQuery(stub).get('rangeEnd')).toBe('2026-12-31');
    expect(screen.queryByText('시작일과 종료일을 모두 선택해 주세요.')).toBeNull();
  });

  test('FE-08 BR-33 진행 상태를 체크하면 progressStatuses 키를 반복해서 보낸다', async () => {
    const { stub } = await openPage();
    toggle('진행 상태', '진행 중');
    toggle('진행 상태', '완료');
    await waitFor(() => expect(lastQuery(stub).getAll('progressStatuses').length).toBe(2));
    expect([...lastQuery(stub).getAll('progressStatuses')].sort()).toEqual(['DONE', 'IN_PROGRESS']);
  });

  test('FE-08 BR-29 정렬 기준·방향을 바꾸면 sort·direction 을 보내고 첫 페이지부터 다시 조회', async () => {
    const all = Array.from({ length: 60 }, (_, i) => mine(i + 1));
    const { stub } = await openPage(all);
    await screen.findByText('총 60건');
    fireEvent.click(screen.getByRole('button', { name: '더 보기' }));
    await waitFor(() => expect(rows().length).toBe(60));

    fireEvent.change(screen.getByLabelText('정렬 기준'), { target: { value: 'end' } });
    await waitFor(() => expect(lastQuery(stub).get('sort')).toBe('end'));
    expect(lastQuery(stub).get('offset')).toBe('0');
    fireEvent.change(screen.getByLabelText('정렬 방향'), { target: { value: 'desc' } });
    await waitFor(() => expect(lastQuery(stub).get('direction')).toBe('desc'));
    expect(lastQuery(stub).get('sort')).toBe('end');
    expect(lastQuery(stub).get('offset')).toBe('0');
  });

  test('FE-08 필터 활성 개수가 [필터 (n)] 에 반영된다', async () => {
    await openPage();
    expect(filterToggle(0)).toBeTruthy();
    toggle('소유자', '김철수');
    expect(filterToggle(1)).toBeTruthy();
    toggle('진행 상태', '완료');
    expect(filterToggle(2)).toBeTruthy();
    setDate('기간 시작일', '2026-12-01');
    setDate('기간 종료일', '2026-12-31');
    expect(filterToggle(3)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: '필터 초기화' })[0]);
    expect(filterToggle(0)).toBeTruthy();
    expect(box('소유자', '김철수').checked).toBe(true);
    expect(box('진행 상태', '완료').checked).toBe(false);
  });

  test('FE-08 SCR-04 필터 토글은 aria-expanded 로 접힘 상태를 알린다', async () => {
    await openPage();
    const button = filterToggle(0);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
  });

  test('FE-08 W-07 재마운트하면 필터가 초기화된다', async () => {
    await openPage();
    toggle('진행 상태', '진행 중');
    expect(filterToggle(1)).toBeTruthy();
    const nav = screen.getByRole('navigation', { name: '주 메뉴' });
    fireEvent.click(within(nav).getByRole('link', { name: '카테고리' }));
    await screen.findByRole('heading', { level: 1, name: '카테고리 관리' });
    fireEvent.click(within(nav).getByRole('link', { name: '일정 목록' }));
    await screen.findByRole('heading', { level: 1, name: '일정 목록' });
    expect(filterToggle(0)).toBeTruthy();
    expect(box('진행 상태', '진행 중').checked).toBe(false);
  });
});

describe('목록 표시', () => {
  test('FE-08 W-02 총 건수, limit 50, [더 보기]가 offset 50 으로 붙고 마지막이면 사라진다', async () => {
    const all = Array.from({ length: 120 }, (_, i) => mine(i + 1));
    const { stub } = await openPage(all);
    expect(await screen.findByText('총 120건')).toBeTruthy();
    expect(rows().length).toBe(50);
    expect(stub.calls('GET /schedules')[0].query.get('limit')).toBe('50');

    fireEvent.click(screen.getByRole('button', { name: '더 보기' }));
    await waitFor(() => expect(rows().length).toBe(100));
    expect(lastQuery(stub).get('offset')).toBe('50');
    expect(rows()[50].textContent).toContain('내 일정 51');

    fireEvent.click(screen.getByRole('button', { name: '더 보기' }));
    await waitFor(() => expect(rows().length).toBe(120));
    expect(lastQuery(stub).get('offset')).toBe('100');
    expect(screen.queryByRole('button', { name: '더 보기' })).toBeNull();
  });

  test('FE-08 W-02 50건 이하면 [더 보기] 가 없다', async () => {
    await openPage([mine(1), mine(2)]);
    expect(await screen.findByText('총 2건')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '더 보기' })).toBeNull();
  });

  test('FE-08 FR-09 공유 행: 소유자 칩·(읽기 전용)·완료 체크박스 없음', async () => {
    await openPage([sharedBy(7, KIM, '공유 회의')]);
    const row = rowOf('공유 회의');
    expect(within(row).getByText('김철수')).toBeTruthy();
    expect(within(row).getByText('(읽기 전용)')).toBeTruthy();
    expect(within(row).queryByRole('checkbox')).toBeNull();
  });

  test('FE-08 BR-19 내 일정 행: 카테고리 아이콘(첫 글자)·완료 체크박스·소유자 칩 없음', async () => {
    await openPage([makeSchedule({ id: 1, title: '내 회의', categoryName: '업무' })]);
    const row = rowOf('내 회의');
    expect(within(row).getByRole('checkbox', { name: '내 회의 완료' })).toBeTruthy();
    expect(row.querySelector('[aria-hidden="true"]')?.textContent).toBe('업');
    expect(within(row).queryByText('(읽기 전용)')).toBeNull();
  });

  test('FE-08 FR-09 진행 상태 배지는 서버가 준 값 그대로(계산하지 않음)', async () => {
    // 기한이 지났는데 서버는 NOT_STARTED 라고 준 일정: 화면은 서버 값을 따른다.
    await openPage([
      makeSchedule({
        id: 1,
        title: '지난 일정',
        startDate: '2020-01-01',
        endDate: '2020-01-01',
        progressStatus: 'NOT_STARTED',
      }),
    ]);
    expect(within(rowOf('지난 일정')).getByText('시작 전')).toBeTruthy();
  });

  test('FE-08 SCR-04 행 본문 버튼의 이름은 제목·기간·배지', async () => {
    await openPage([makeSchedule({ id: 1, title: '회의', progressStatus: 'IN_PROGRESS' })]);
    expect(screen.getByRole('button', { name: '회의 12-08(화) 09:00~18:00 진행 중' })).toBeTruthy();
  });

  test('FE-08 F-12 동명이인은 필터와 행에서 이메일 앞부분을 병기한다', async () => {
    await openPage([sharedBy(7, KIM2, '둘째 김 회의'), sharedBy(8, KIM, '첫째 김 회의')], {}, [
      KIM,
      KIM2,
    ]);
    expect(box('소유자', '김철수 (kim@…)')).toBeTruthy();
    expect(box('소유자', '김철수 (kim2@…)')).toBeTruthy();
    expect(within(rowOf('둘째 김 회의')).getByText('김철수 (kim2@…)')).toBeTruthy();
    expect(within(rowOf('첫째 김 회의')).getByText('김철수 (kim@…)')).toBeTruthy();
  });

  test('FE-08 SCR-04 동명이인이 아니면 이름만 보인다', async () => {
    await openPage([sharedBy(7, KIM, '공유 회의')]);
    expect(within(rowOf('공유 회의')).getByText('김철수')).toBeTruthy();
  });

  test('FE-08 SCR-04 긴 제목은 전체가 이름·title 로 남고(잘림은 CSS) 한 줄 말줄임 대상이다', async () => {
    const long = '아주 긴 제목 '.repeat(20).trim();
    await openPage([makeSchedule({ id: 1, title: long })]);
    const el = screen.getByText(long);
    expect(el.getAttribute('title')).toBe(long);
    expect(screen.getByRole('button', { name: new RegExp(long) })).toBeTruthy();
  });

  test('FE-08 SCR-04 행을 누르면 ?schedule=id 상세 모달이 열린다', async () => {
    await openPage([mine(1, '회의')], { 'GET /schedules/1': ok(mine(1, '회의')) });
    fireEvent.click(screen.getByRole('button', { name: /^회의/ }));
    expect(await screen.findByRole('dialog', { name: '일정 상세' })).toBeTruthy();
    expect(currentLocation()).toBe('/schedules?schedule=1');
  });
});

describe('완료 체크', () => {
  test('FE-08 FR-09 체크는 낙관적으로 바로 반영되고 처리 중 같은 행 체크박스는 비활성', async () => {
    const d = deferred();
    const { stub } = await openPage([mine(1, '첫째'), mine(2, '둘째')], {
      'PATCH /schedules/1': () => d.promise,
    });
    const first = screen.getByRole('checkbox', { name: '첫째 완료' }) as HTMLInputElement;
    fireEvent.click(first);
    await waitFor(() => expect(first.checked).toBe(true));
    await waitFor(() => expect(first.disabled).toBe(true));
    expect((screen.getByRole('checkbox', { name: '둘째 완료' }) as HTMLInputElement).disabled).toBe(
      false,
    );
    expect(within(rowOf('첫째')).getByText('시작 전')).toBeTruthy(); // 배지는 서버 값이 올 때까지 그대로
    expect(stub.count('PATCH /schedules/1')).toBe(1);
    expect(stub.last('PATCH /schedules/1')?.body).toEqual({ completed: true });
    fireEvent.click(first);
    expect(stub.count('PATCH /schedules/1')).toBe(1);

    await act(async () => d.resolve(jsonResponse(200, mine(1, '첫째'))));
    await waitFor(() => expect(first.disabled).toBe(false));
  });

  test('FE-08 FR-09 실패하면 체크가 되돌아가고 토스트', async () => {
    const { stub } = await openPage([mine(1, '첫째')], { 'PATCH /schedules/1': serverError(500) });
    const first = screen.getByRole('checkbox', { name: '첫째 완료' }) as HTMLInputElement;
    fireEvent.click(first);
    await waitFor(() => expect(stub.count('PATCH /schedules/1')).toBe(1));
    await waitFor(() => expect(first.checked).toBe(false));
    expect(await toast().findByText('완료 표시를 저장하지 못했습니다.')).toBeTruthy();
  });

  test('FE-08 FR-09 성공하면 서버가 다시 준 값(배지)으로 갱신된다', async () => {
    let current = mine(1, '첫째');
    await openPage([current], {
      'GET /schedules': () => jsonResponse(200, makePage([current])),
      'PATCH /schedules/1': () => {
        current = { ...current, completed: true, progressStatus: 'OVERDUE' };
        return jsonResponse(200, current);
      },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: '첫째 완료' }));
    await waitFor(() => expect(within(rowOf('첫째')).getByText('기한 초과')).toBeTruthy());
    expect((screen.getByRole('checkbox', { name: '첫째 완료' }) as HTMLInputElement).checked).toBe(
      true,
    );
  });
});

describe('빈 상태·로딩·오류', () => {
  test('FE-08 SCR-04 로딩 중에는 스켈레톤 5행', async () => {
    const d = deferred();
    stubApi({ 'GET /schedules': () => d.promise });
    renderApp('/schedules');
    const sk = await screen.findByRole('status', { name: '불러오는 중' });
    expect(sk.children.length).toBe(5);
    await act(async () => d.resolve(jsonResponse(200, makePage([mine(1)]))));
    await screen.findByText('내 일정 1');
    expect(screen.queryByRole('status', { name: '불러오는 중' })).toBeNull();
  });

  test('FE-08 SCR-04 조회 실패 → 오류 문구 + [다시 시도]', async () => {
    const stub = stubApi({ 'GET /schedules': serverError(500) });
    renderApp('/schedules');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('일시적인 오류가 발생했습니다.');
    stub.set('GET /schedules', pagedList([mine(1)]));
    fireEvent.click(within(alert).getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('내 일정 1')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('FE-08 빈 상태 A: 일정이 없고 필터도 없으면 [+ 첫 일정 등록]이 등록 모달을 연다', async () => {
    await openPage([]);
    expect(await screen.findByText('아직 일정이 없습니다.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '+ 첫 일정 등록' }));
    expect(await screen.findByRole('dialog', { name: '일정 등록' })).toBeTruthy();
    expect(currentLocation()).toBe('/schedules?schedule=new');
  });

  test('FE-08 빈 상태 B: 필터 때문에 0건이면 [필터 초기화]가 필터를 되돌린다', async () => {
    const { stub } = await openPage([]);
    await screen.findByText('아직 일정이 없습니다.');
    toggle('진행 상태', '진행 중');
    expect(await screen.findByText('조건에 맞는 일정이 없습니다.')).toBeTruthy();
    expect(screen.queryByText('아직 일정이 없습니다.')).toBeNull();
    const buttons = screen.getAllByRole('button', { name: '필터 초기화' });
    fireEvent.click(buttons[buttons.length - 1]);
    expect(await screen.findByText('아직 일정이 없습니다.')).toBeTruthy();
    expect(box('진행 상태', '진행 중').checked).toBe(false);
    expect(filterToggle(0)).toBeTruthy();
    await waitFor(() => expect(lastQuery(stub).has('progressStatuses')).toBe(false));
  });

  test('FE-08 조회 실패 시 서버 메시지·토큰을 화면에 노출하지 않는다', async () => {
    stubApi({ 'GET /schedules': serverError(500) });
    renderApp('/schedules');
    await screen.findByRole('alert');
    expect(document.body.textContent).not.toContain('SERVER-MSG-XYZ');
  });
});

describe('반복 일정 행', () => {
  const daily = (id = 1) =>
    makeSchedule({ id, title: '매일 점검', recurrence: { frequency: 'DAILY', until: null } });

  test('FE-13 BR-14 매일 반복 1건은 행 1개에 칩 ↻ 매일, 단건 행엔 칩이 없다', async () => {
    await openPage([daily(1), mine(2, '단건')]);
    expect(rows().length).toBe(2);
    expect(within(rowOf('매일 점검')).getByText('↻ 매일')).toBeTruthy();
    expect(within(rowOf('단건')).queryByText(/↻/)).toBeNull();
  });

  test('FE-13 BR-14 반복 행 본문 버튼 이름은 끝에 반복 매일, 단건 이름은 그대로', async () => {
    await openPage([
      daily(1),
      makeSchedule({ id: 2, title: '회의', progressStatus: 'IN_PROGRESS' }),
    ]);
    expect(
      screen.getByRole('button', { name: '매일 점검 12-08(화) 09:00~18:00 시작 전 반복 매일' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: '회의 12-08(화) 09:00~18:00 진행 중' })).toBeTruthy();
  });
});
