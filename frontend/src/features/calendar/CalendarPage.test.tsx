import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import type { Schedule } from '../../api/types';
import {
  KIM,
  approvedShare,
  deferred,
  jsonResponse,
  makeOccurrence,
  makeSchedule,
  ok,
  serverError,
  stubApi,
  type StubHandler,
} from '../../test-support/api-stub';
import {
  currentLocation,
  freezeNow,
  logSpies,
  renderApp,
  stubViewport,
  setupAppTestLifecycle,
} from '../../test-support/render-app';

setupAppTestLifecycle();

const NOW = '2026-12-10T10:00:00+09:00';
type Handlers = Parameters<typeof stubApi>[0];
type Occ = ReturnType<typeof makeOccurrence>;

const shares =
  (owners: (typeof KIM)[]): StubHandler =>
  ({ query }) =>
    jsonResponse(200, {
      items: query.get('role') === 'requester' ? owners.map((o) => approvedShare(o)) : [],
    });
const occurrences =
  (items: Occ[]): StubHandler =>
  () =>
    jsonResponse(200, { items });

async function openCalendar(items: Occ[] = [], handlers: Handlers = {}, owners = [KIM]) {
  freezeNow(NOW);
  const stub = stubApi({
    'GET /occurrences': occurrences(items),
    'GET /share-requests': shares(owners),
    ...handlers,
  });
  const app = renderApp('/calendar');
  await screen.findByRole('heading', { level: 1, name: '캘린더' });
  return { stub, app };
}

const lastQuery = (stub: ReturnType<typeof stubApi>) =>
  stub.last('GET /occurrences')?.query as URLSearchParams;
const eventOf = (title: string) => screen.getByText(title).closest('.fc-event') as HTMLElement;
const cell = (date: string) => document.querySelector(`[data-date="${date}"]`) as HTMLElement;
const month = (text: RegExp) => screen.getByText(text);
const toolbarButton = (name: RegExp | string) => screen.getByRole('button', { name });
// FullCalendar 의 dateClick 은 포인터 시퀀스로 판정한다.
function clickCell(date: string) {
  const el = cell(date);
  fireEvent.mouseDown(el);
  fireEvent.mouseUp(el);
  fireEvent.click(el);
}

const mineOcc = (over: Partial<Schedule> = {}) =>
  makeOccurrence({ id: 10, title: '팀 회의', ...over });
const sharedOcc = (over: Partial<Schedule> = {}) =>
  makeOccurrence({ id: 20, title: '공유 회의', owner: KIM, ...over });

describe('데스크톱 월 격자', () => {
  test('FE-09 FR-14 첫 요청은 현재 월 6주 범위이고 진행 상태·소유자·카테고리 필터가 없다', async () => {
    const { stub } = await openCalendar([mineOcc()]);
    expect(await screen.findByText('팀 회의')).toBeTruthy();
    const call = stub.calls('GET /occurrences')[0];
    expect(call.query.get('rangeStart')).toBe('2026-11-29');
    expect(call.query.get('rangeEnd')).toBe('2027-01-09');
    for (const c of stub.calls('GET /occurrences')) {
      for (const k of ['progressStatuses', 'ownerIds', 'categoryIds'])
        expect(c.query.has(k), k).toBe(false);
    }
    expect(month(/2026년 12월/)).toBeTruthy();
  });

  test('FE-09 FR-14 서버 응답을 그대로 그린다(건수·제목)', async () => {
    await openCalendar([
      mineOcc({ id: 1, title: '하나' }),
      mineOcc({ id: 2, title: '둘', startDate: '2026-12-09', endDate: '2026-12-09' }),
    ]);
    expect(await screen.findByText('하나')).toBeTruthy();
    expect(screen.getByText('둘')).toBeTruthy();
  });

  test('FE-09 SCR-05 요일 머리줄은 일월화수목금토 순서', async () => {
    await openCalendar();
    const heads = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(heads).toEqual(['일', '월', '화', '수', '목', '금', '토']);
  });

  test('FE-09 FR-14 [다음]·[이전]·[오늘]이 월 표시와 요청 범위를 바꾼다', async () => {
    const { stub } = await openCalendar();
    fireEvent.click(toolbarButton(/다음/));
    await waitFor(() => expect(lastQuery(stub).get('rangeStart')).toBe('2026-12-27'));
    expect(lastQuery(stub).get('rangeEnd')).toBe('2027-02-06');
    expect(month(/2027년 1월/)).toBeTruthy();

    fireEvent.click(toolbarButton(/이전/));
    fireEvent.click(toolbarButton(/이전/));
    await waitFor(() => expect(lastQuery(stub).get('rangeStart')).toBe('2026-11-01'));
    expect(lastQuery(stub).get('rangeEnd')).toBe('2026-12-12');
    expect(month(/2026년 11월/)).toBeTruthy();

    fireEvent.click(toolbarButton('오늘'));
    await waitFor(() => expect(lastQuery(stub).get('rangeStart')).toBe('2026-11-29'));
    expect(month(/2026년 12월/)).toBeTruthy();
  });

  test('FE-09 F-09 [다음]으로 연 경계를 넘어도 격자가 새 달 날짜를 그린다', async () => {
    await openCalendar();
    fireEvent.click(toolbarButton(/다음/));
    await waitFor(() => expect(cell('2027-01-15')).toBeTruthy());
    expect(cell('2026-12-27')).toBeTruthy();
  });

  test('FE-09 BR-19 내 일정은 카테고리 첫 글자 + 제목, 공유 일정은 소유자 이름 + 제목', async () => {
    await openCalendar([mineOcc({ categoryName: '업무' }), sharedOcc()]);
    await screen.findByText('팀 회의');
    expect(eventOf('팀 회의').textContent).toContain('업');
    expect(eventOf('공유 회의').textContent).toContain('김철수');
    expect(eventOf('팀 회의').textContent).not.toContain('김철수');
  });

  test('FE-09 BR-19 시간 일정은 HH:mm 접두, 종일은 접두 없음', async () => {
    await openCalendar([
      mineOcc({ id: 1, title: '시간 일정', startTime: '09:30', endTime: '10:30' }),
      mineOcc({ id: 2, title: '종일 일정', startTime: null, endTime: null }),
    ]);
    await screen.findByText('시간 일정');
    expect(eventOf('시간 일정').textContent).toContain('09:30');
    expect(eventOf('종일 일정').textContent).not.toMatch(/\d{2}:\d{2}/);
  });

  test('FE-09 BR-14 회차의 시간은 일정이 아닌 회차 값을 쓴다', async () => {
    await openCalendar([
      makeOccurrence(
        { id: 1, title: '반복', startTime: '09:00', endTime: '10:00' },
        { startDate: '2026-12-09', endDate: '2026-12-09', startTime: '14:00', endTime: '15:00' },
      ),
    ]);
    await screen.findByText('반복');
    expect(eventOf('반복').textContent).toContain('14:00');
    expect(eventOf('반복').textContent).not.toContain('09:00');
  });

  test('FE-09 BR-19 완료된 일정은 완료 표시(취소선 대상)가 붙는다', async () => {
    await openCalendar([
      mineOcc({ id: 1, title: '끝난 일', completed: true, progressStatus: 'DONE' }),
      mineOcc({ id: 2, title: '할 일' }),
    ]);
    await screen.findByText('끝난 일');
    expect(eventOf('끝난 일').querySelector('[data-completed]')).toBeTruthy();
    expect(eventOf('할 일').querySelector('[data-completed]')).toBeNull();
  });

  test('FE-09 BR-31 체크를 모두 끄면 호출하지 않고 안내 문구, 격자는 유지', async () => {
    const { stub } = await openCalendar([mineOcc()]);
    await screen.findByText('팀 회의');
    fireEvent.click(
      within(screen.getByRole('group', { name: '소유자' })).getByRole('checkbox', {
        name: '김철수',
      }),
    );
    await waitFor(() => expect(lastQuery(stub).getAll('ownerIds')).toEqual(['1']));
    const before = stub.count('GET /occurrences');
    fireEvent.click(
      within(screen.getByRole('group', { name: '소유자' })).getByRole('checkbox', { name: '나' }),
    );
    expect(await screen.findByText('선택한 항목이 없어 표시할 일정이 없습니다.')).toBeTruthy();
    expect(stub.count('GET /occurrences')).toBe(before);
    expect(screen.getAllByRole('columnheader').length).toBe(7);
    expect(screen.queryByText('팀 회의')).toBeNull();
  });

  test('FE-09 BR-32 카테고리를 모두 해제하면 내 id 가 ownerIds 에서 빠진다', async () => {
    const { stub } = await openCalendar([mineOcc()]);
    await screen.findByText('팀 회의');
    const cats = () => screen.getByRole('group', { name: '카테고리' });
    fireEvent.click(await within(cats()).findByRole('checkbox', { name: '기본' }));
    fireEvent.click(within(cats()).getByRole('checkbox', { name: '업무' }));
    await waitFor(() => expect(lastQuery(stub).getAll('ownerIds')).toEqual(['2']));
  });

  test('FE-09 W-07 캘린더에는 진행 상태·기간 필터가 없다', async () => {
    await openCalendar();
    await screen.findByRole('group', { name: '소유자' });
    expect(screen.queryByRole('group', { name: '진행 상태' })).toBeNull();
    expect(screen.queryByLabelText('기간 시작일')).toBeNull();
    expect(screen.getByText('내 일정에만 적용')).toBeTruthy();
  });

  test('FE-09 W-07 캘린더 필터는 목록 필터와 상태를 공유하지 않는다', async () => {
    await openCalendar();
    const owners = () => screen.getByRole('group', { name: '소유자' });
    fireEvent.click(await within(owners()).findByRole('checkbox', { name: '김철수' }));
    expect(screen.getByRole('button', { name: '필터 (1)' })).toBeTruthy();

    const nav = screen.getByRole('navigation', { name: '주 메뉴' });
    fireEvent.click(within(nav).getByRole('link', { name: '일정 목록' }));
    await screen.findByRole('heading', { level: 1, name: '일정 목록' });
    const listOwners = await within(screen.getByRole('group', { name: '소유자' })).findByRole(
      'checkbox',
      { name: '김철수' },
    );
    expect((listOwners as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole('button', { name: '필터 (0)' })).toBeTruthy();
  });

  test('FE-09 SCR-05 이동 중에도 요일 머리줄이 유지되고 로딩 표시가 나온다', async () => {
    const second = deferred();
    let calls = 0;
    const { stub } = await openCalendar([], {
      'GET /occurrences': () => {
        calls += 1;
        return calls === 1 ? jsonResponse(200, { items: [] }) : second.promise;
      },
    });
    await waitFor(() => expect(calls).toBe(1));
    fireEvent.click(toolbarButton(/다음/));
    expect(await screen.findByRole('progressbar')).toBeTruthy();
    expect(screen.getAllByRole('columnheader').length).toBe(7);
    expect(stub.count('GET /occurrences')).toBe(2);
    await act(async () => second.resolve(jsonResponse(200, { items: [] })));
    await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull());
  });

  test('FE-09 SCR-05 조회 실패 → 오류 배너 + [다시 시도], 격자 틀은 유지', async () => {
    const { stub } = await openCalendar([], { 'GET /occurrences': serverError(500) });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('일시적인 오류가 발생했습니다.');
    expect(screen.getAllByRole('columnheader').length).toBe(7);
    stub.set('GET /occurrences', occurrences([mineOcc()]));
    fireEvent.click(within(alert).getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('팀 회의')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('FE-09 SCR-05 이벤트를 누르면 상세 모달이 열린다', async () => {
    await openCalendar([mineOcc()], { 'GET /schedules/10': ok(makeSchedule({ id: 10 })) });
    await screen.findByText('팀 회의');
    fireEvent.click(eventOf('팀 회의'));
    expect(await screen.findByRole('dialog', { name: '일정 상세' })).toBeTruthy();
    expect(currentLocation()).toBe('/calendar?schedule=10');
  });

  test('FE-09 SCR-05 빈 날짜 칸을 누르면 그 날짜가 채워진 등록 모달이 열린다', async () => {
    await openCalendar();
    clickCell('2026-12-12');
    const dialog = await screen.findByRole('dialog', { name: '일정 등록' });
    expect((within(dialog).getByLabelText('시작 날짜') as HTMLInputElement).value).toBe(
      '2026-12-12',
    );
    expect((within(dialog).getByLabelText('종료 날짜') as HTMLInputElement).value).toBe(
      '2026-12-12',
    );
    expect(currentLocation()).toBe('/calendar?schedule=new&date=2026-12-12');
  });

  test('FE-09 SCR-05 툴바 [+ 일정 등록]은 오늘 날짜로 등록 모달을 연다', async () => {
    await openCalendar();
    const buttons = screen.getAllByRole('button', { name: '+ 일정 등록' });
    fireEvent.click(buttons[buttons.length - 1]);
    const dialog = await screen.findByRole('dialog', { name: '일정 등록' });
    expect((within(dialog).getByLabelText('시작 날짜') as HTMLInputElement).value).toBe(
      '2026-12-10',
    );
  });

  test('FE-09 SCR-05 오늘 칸이 구분되어 있다(날짜 칸에 오늘 표시)', async () => {
    await openCalendar();
    expect(cell('2026-12-10').className).toMatch(/today/);
  });

  test('FE-14 FR-15 월 뷰 오늘 강조는 KST 기준이다(KST 00:30 = UTC 전날에도 12-10 칸)', async () => {
    freezeNow('2026-12-10T00:30:00+09:00');
    stubApi({ 'GET /occurrences': occurrences([]), 'GET /share-requests': shares([KIM]) });
    renderApp('/calendar');
    await screen.findByRole('heading', { level: 1, name: '캘린더' });
    expect(cell('2026-12-10').className).toMatch(/today/);
    expect(cell('2026-12-09').className).not.toMatch(/today/);
  });

  test('FE-14 SCR-06 데스크톱 도구 줄: [월][주][일](월이 선택됨)과 이전 달·다음 달', async () => {
    await openCalendar();
    const group = screen.getByRole('group', { name: '보기 전환' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['월', '주', '일']);
    expect(within(group).getByRole('button', { name: '월' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(within(group).getByRole('button', { name: '주' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(within(group).getByRole('button', { name: '일' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(toolbarButton('이전 달')).toBeTruthy();
    expect(toolbarButton('다음 달')).toBeTruthy();
  });

  test('FE-09 SCR-05 한 날짜에 4건 이상이면 +n개 가 나온다(레이아웃 의존)', async () => {
    const same = { startDate: '2026-12-08', endDate: '2026-12-08' };
    await openCalendar(
      Array.from({ length: 5 }, (_, i) => mineOcc({ id: i + 1, title: `일정${i + 1}`, ...same })),
    );
    await screen.findByText('일정1');
    expect(await screen.findByText('+2개')).toBeTruthy();
  });
});

describe('모바일', () => {
  const on = (date: string) => ({ startDate: date, endDate: date });

  async function openMobile(items: Occ[] = [], handlers: Handlers = {}) {
    stubViewport(375);
    return openCalendar(items, handlers);
  }

  test('FE-09 SCR-05 모바일 날짜를 고르면 그날 ScheduleRow 목록(아이콘·소유자 칩)과 건수를 보인다', async () => {
    await openMobile([
      mineOcc({ id: 1, title: '주간 보고', categoryName: '업무', ...on('2026-12-08') }),
      sharedOcc({ id: 2, title: '팀 회의', ...on('2026-12-08') }),
      mineOcc({ id: 3, title: '다른 날', ...on('2026-12-09') }),
    ]);
    clickCell('2026-12-08');
    const list = await screen.findByRole('region', { name: '선택한 날짜의 일정' });
    expect(within(list).getByRole('heading', { name: '12월 8일 (화)' })).toBeTruthy();
    const rows = within(list).getAllByRole('listitem');
    expect(rows.length).toBe(2);
    expect(within(rows[0]).getByRole('checkbox', { name: '주간 보고 완료' })).toBeTruthy();
    expect(rows[0].querySelector('[aria-hidden="true"]')?.textContent).toBe('업');
    expect(within(rows[1]).getByText('김철수')).toBeTruthy();
    expect(within(rows[1]).getByText('(읽기 전용)')).toBeTruthy();
    expect(within(rows[1]).queryByRole('checkbox')).toBeNull();
    expect(screen.getByText(/2건/)).toBeTruthy();
    expect(screen.queryByText('다른 날')).toBeNull();
  });

  test('FE-09 SCR-05 모바일 격자 칸에는 제목을 쓰지 않는다(점만)', async () => {
    await openMobile([mineOcc({ title: '칸에 안 보임', ...on('2026-12-08') })]);
    await waitFor(() => expect(cell('2026-12-08')).toBeTruthy());
    expect(cell('2026-12-08').textContent).not.toContain('칸에 안 보임');
  });

  test('FE-09 SCR-05 모바일 초기 선택일은 오늘이고 일정 없는 날은 안내와 [+ 이 날짜에 일정 등록]', async () => {
    await openMobile();
    expect(await screen.findByText('이 날은 일정이 없습니다.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '+ 이 날짜에 일정 등록' }));
    const dialog = await screen.findByRole('dialog', { name: '일정 등록' });
    expect((within(dialog).getByLabelText('시작 날짜') as HTMLInputElement).value).toBe(
      '2026-12-10',
    );
  });

  test('FE-09 SCR-05 모바일에서 다른 날짜를 고른 뒤 등록하면 그 날짜로 채워진다', async () => {
    await openMobile();
    clickCell('2026-12-15');
    await screen.findByText('이 날은 일정이 없습니다.');
    fireEvent.click(screen.getByRole('button', { name: '+ 이 날짜에 일정 등록' }));
    const dialog = await screen.findByRole('dialog', { name: '일정 등록' });
    expect((within(dialog).getByLabelText('시작 날짜') as HTMLInputElement).value).toBe(
      '2026-12-15',
    );
  });

  test('FE-09 SCR-05 모바일에서 행을 누르면 상세 모달이 열린다', async () => {
    await openMobile([mineOcc({ id: 10, title: '회의', ...on('2026-12-10') })], {
      'GET /schedules/10': ok(makeSchedule({ id: 10 })),
    });
    fireEvent.click(await screen.findByRole('button', { name: /^회의/ }));
    expect(await screen.findByRole('dialog', { name: '일정 상세' })).toBeTruthy();
  });

  test('FE-09 SCR-05 모바일에서 달을 넘기면 선택일이 새 달 안으로 옮겨진다', async () => {
    await openMobile();
    fireEvent.click(toolbarButton(/다음/));
    await screen.findByText(/2027년 1월/);
    await screen.findByText('이 날은 일정이 없습니다.');
    fireEvent.click(screen.getByRole('button', { name: '+ 이 날짜에 일정 등록' }));
    const dialog = await screen.findByRole('dialog', { name: '일정 등록' });
    expect((within(dialog).getByLabelText('시작 날짜') as HTMLInputElement).value).toMatch(
      /^2027-01-/,
    );
  });
});

const title = (text: string) => screen.getByRole('heading', { level: 2, name: text });
const viewButton = (name: string) =>
  within(screen.getByRole('group', { name: '보기 전환' })).getByRole('button', { name });
const rangeOf = (stub: ReturnType<typeof stubApi>) => [
  lastQuery(stub).get('rangeStart'),
  lastQuery(stub).get('rangeEnd'),
];
async function toView(name: '주' | '일', items: Occ[] = [], handlers: Handlers = {}) {
  const r = await openCalendar(items, handlers);
  fireEvent.click(viewButton(name));
  return r;
}

describe('주 뷰', () => {
  test('FE-14 SCR-06 [주] → 제목·요청 범위가 그 주이고 이전 주/다음 주 이름, 누르면 ±7일로 재요청', async () => {
    const { stub } = await toView('주');
    expect(title('12.06 ~ 12.12')).toBeTruthy();
    expect(viewButton('주').getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => expect(rangeOf(stub)).toEqual(['2026-12-06', '2026-12-12']));
    expect((await screen.findAllByRole('columnheader')).map((h) => h.textContent?.trim())).toEqual([
      '6 일',
      '7 월',
      '8 화',
      '9 수',
      '10 목',
      '11 금',
      '12 토',
    ]);

    fireEvent.click(toolbarButton('다음 주'));
    await waitFor(() => expect(rangeOf(stub)).toEqual(['2026-12-13', '2026-12-19']));
    expect(title('12.13 ~ 12.19')).toBeTruthy();
    fireEvent.click(toolbarButton('이전 주'));
    fireEvent.click(toolbarButton('이전 주'));
    await waitFor(() => expect(rangeOf(stub)).toEqual(['2026-11-29', '2026-12-05']));
    expect(title('11.29 ~ 12.05')).toBeTruthy();
    fireEvent.click(toolbarButton('오늘'));
    await waitFor(() => expect(rangeOf(stub)).toEqual(['2026-12-06', '2026-12-12']));
    expect(logSpies.debug).toHaveBeenCalledWith('캘린더 뷰 전환', 'week');
  });

  test('FE-14 FR-15 해를 넘기는 주는 제목에 해를 쓰지 않고 연 경계 범위로 요청한다', async () => {
    const { stub } = await toView('주');
    for (let i = 0; i < 3; i += 1) fireEvent.click(toolbarButton('다음 주'));
    await waitFor(() => expect(rangeOf(stub)).toEqual(['2026-12-27', '2027-01-02']));
    expect(title('12.27 ~ 01.02')).toBeTruthy();
  });

  test('FE-14 BR-14 SCR-06 종일 일정은 종일 영역, 시간 일정은 시간 영역에 있다', async () => {
    await toView('주', [
      mineOcc({
        id: 1,
        title: '병원',
        startDate: '2026-12-09',
        endDate: '2026-12-09',
        startTime: null,
        endTime: null,
      }),
      mineOcc({
        id: 2,
        title: '회의A',
        startDate: '2026-12-09',
        endDate: '2026-12-09',
        startTime: '10:00',
        endTime: '11:00',
      }),
    ]);
    await screen.findByText('회의A');
    expect(eventOf('회의A').closest('.fc-timegrid-body')).toBeTruthy();
    expect(eventOf('회의A').classList.contains('fc-timegrid-event')).toBe(true);
    expect(eventOf('병원').classList.contains('fc-timegrid-event')).toBe(false);
  });

  test('FE-14 SCR-06 시간 라벨은 00:00~23:00 24시간제', async () => {
    await toView('주');
    const labels = [...document.querySelectorAll('.fc-timegrid-slot-label')]
      .map((e) => e.textContent?.trim())
      .filter(Boolean);
    expect(labels[0]).toBe('00:00');
    expect(labels.at(-1)).toBe('23:00');
    expect(labels.length).toBe(24);
  });

  test('FE-14 BR-14 매일 반복 회차 7개(서버 응답)가 주 뷰 7열에 모두 보인다', async () => {
    const days = Array.from({ length: 7 }, (_, i) => `2026-12-${String(6 + i).padStart(2, '0')}`);
    await toView(
      '주',
      days.map((d) =>
        mineOcc({
          id: 1,
          title: '매일 점검',
          startDate: d,
          endDate: d,
          recurrence: { frequency: 'DAILY', until: null },
        }),
      ),
    );
    await waitFor(() => expect(screen.getAllByText('매일 점검').length).toBe(7));
  });

  test('FE-14 BR-19 블록: 내 일정 카테고리 첫 글자, 공유는 소유자 이름, 완료 취소선 대상', async () => {
    await toView('주', [
      mineOcc({
        id: 1,
        title: '팀 회의',
        categoryName: '업무',
        completed: true,
        progressStatus: 'DONE',
        startDate: '2026-12-09',
        endDate: '2026-12-09',
        startTime: '10:00',
        endTime: '11:00',
      }),
      sharedOcc({
        id: 2,
        title: '공유 회의',
        startDate: '2026-12-09',
        endDate: '2026-12-09',
        startTime: '13:00',
        endTime: '14:00',
      }),
    ]);
    await screen.findByText('팀 회의');
    expect(eventOf('팀 회의').textContent).toContain('업');
    expect(eventOf('팀 회의').textContent).toContain('10:00~11:00');
    expect(eventOf('팀 회의').querySelector('[data-completed]')).toBeTruthy();
    expect(eventOf('공유 회의').textContent).toContain('김철수');
  });

  test('FE-14 SCR-06 블록을 누르면 상세 모달(?schedule=id)', async () => {
    await toView('주', [mineOcc({ id: 10, startDate: '2026-12-09', endDate: '2026-12-09' })], {
      'GET /schedules/10': ok(makeSchedule({ id: 10 })),
    });
    await screen.findByText('팀 회의');
    fireEvent.click(eventOf('팀 회의'));
    expect(await screen.findByRole('dialog', { name: '일정 상세' })).toBeTruthy();
    expect(currentLocation()).toBe('/calendar?schedule=10');
  });

  test('FE-14 SCR-06 필터가 주 뷰 요청에 반영되고 모두 끄면 호출 없이 안내 문구', async () => {
    const { stub } = await toView('주', [mineOcc()]);
    await waitFor(() => expect(stub.count('GET /occurrences')).toBeGreaterThan(1));
    const owners = () => screen.getByRole('group', { name: '소유자' });
    fireEvent.click(within(owners()).getByRole('checkbox', { name: '김철수' }));
    await waitFor(() => expect(lastQuery(stub).getAll('ownerIds')).toEqual(['1']));
    expect(rangeOf(stub)).toEqual(['2026-12-06', '2026-12-12']);
    const before = stub.count('GET /occurrences');
    fireEvent.click(within(owners()).getByRole('checkbox', { name: '나' }));
    expect(await screen.findByText('선택한 항목이 없어 표시할 일정이 없습니다.')).toBeTruthy();
    expect(stub.count('GET /occurrences')).toBe(before);
  });

  test('FE-14 SCR-06 로딩 중 progressbar, 조회 실패 시 배너와 [다시 시도]', async () => {
    const second = deferred();
    let calls = 0;
    const { stub } = await openCalendar([], {
      'GET /occurrences': () => {
        calls += 1;
        return calls === 1 ? jsonResponse(200, { items: [] }) : second.promise;
      },
    });
    await waitFor(() => expect(calls).toBe(1));
    fireEvent.click(viewButton('주'));
    expect(await screen.findByRole('progressbar')).toBeTruthy();
    await act(async () =>
      second.resolve(
        jsonResponse(500, { error: { code: 'INTERNAL_ERROR', message: 'x', details: [] } }),
      ),
    );
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('일시적인 오류가 발생했습니다.');
    stub.set(
      'GET /occurrences',
      occurrences([mineOcc({ startDate: '2026-12-09', endDate: '2026-12-09' })]),
    );
    fireEvent.click(within(alert).getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('팀 회의')).toBeTruthy();
  });
});

describe('일 뷰', () => {
  test('FE-14 SCR-06 [일] → 제목·요청 범위 하루, 이전 날/다음 날 ±1일, 요일 머리글 없음', async () => {
    const { stub } = await toView('일');
    expect(title('2026년 12월 10일 (목)')).toBeTruthy();
    await waitFor(() => expect(rangeOf(stub)).toEqual(['2026-12-10', '2026-12-10']));
    expect(screen.queryAllByRole('columnheader').length).toBe(0);
    fireEvent.click(toolbarButton('다음 날'));
    await waitFor(() => expect(rangeOf(stub)).toEqual(['2026-12-11', '2026-12-11']));
    expect(title('2026년 12월 11일 (금)')).toBeTruthy();
    fireEvent.click(toolbarButton('이전 날'));
    fireEvent.click(toolbarButton('이전 날'));
    await waitFor(() => expect(rangeOf(stub)).toEqual(['2026-12-09', '2026-12-09']));
    expect(title('2026년 12월 9일 (수)')).toBeTruthy();
  });

  test('FE-14 BR-14 반복 회차가 일 뷰 시간 축에 보인다', async () => {
    await toView('일', [
      mineOcc({
        id: 1,
        title: '매일 점검',
        startDate: '2026-12-10',
        endDate: '2026-12-10',
        recurrence: { frequency: 'DAILY', until: null },
      }),
    ]);
    await screen.findByText('매일 점검');
    expect(eventOf('매일 점검').closest('.fc-timegrid-body')).toBeTruthy();
  });

  test('FE-14 ST-10 뷰를 바꿔도 날짜가 유지된다(주 다음 주 → 월/일)', async () => {
    const { stub } = await toView('주');
    fireEvent.click(toolbarButton('다음 주'));
    await waitFor(() => expect(rangeOf(stub)).toEqual(['2026-12-13', '2026-12-19']));
    fireEvent.click(viewButton('일'));
    expect(title('2026년 12월 17일 (목)')).toBeTruthy();
    await waitFor(() => expect(rangeOf(stub)).toEqual(['2026-12-17', '2026-12-17']));
    fireEvent.click(viewButton('주'));
    await waitFor(() => expect(rangeOf(stub)).toEqual(['2026-12-13', '2026-12-19']));
    fireEvent.click(viewButton('월'));
    expect(title('2026년 12월')).toBeTruthy();
    await waitFor(() => expect(rangeOf(stub)).toEqual(['2026-11-29', '2027-01-09']));
    expect(viewButton('월').getAttribute('aria-pressed')).toBe('true');
  });

  test('FE-14 ST-10 [오늘]은 일 뷰에서 오늘로 돌아온다', async () => {
    const { stub } = await toView('일');
    fireEvent.click(toolbarButton('다음 날'));
    await waitFor(() => expect(rangeOf(stub)).toEqual(['2026-12-11', '2026-12-11']));
    fireEvent.click(toolbarButton('오늘'));
    await waitFor(() => expect(rangeOf(stub)).toEqual(['2026-12-10', '2026-12-10']));
    expect(title('2026년 12월 10일 (목)')).toBeTruthy();
  });

  test('FE-14 SCR-06 [+ 일정 등록]은 주/일 뷰에서도 오늘 날짜로 열린다', async () => {
    await toView('일');
    const buttons = screen.getAllByRole('button', { name: '+ 일정 등록' });
    fireEvent.click(buttons[buttons.length - 1]);
    const dialog = await screen.findByRole('dialog', { name: '일정 등록' });
    expect((within(dialog).getByLabelText('시작 날짜') as HTMLInputElement).value).toBe(
      '2026-12-10',
    );
  });
});

describe('모바일 도구 줄·일 뷰(WeekStrip)', () => {
  const on = (date: string) => ({ startDate: date, endDate: date });
  async function openMobileDay(items: Occ[] = [], handlers: Handlers = {}) {
    stubViewport(360);
    const r = await openCalendar(items, handlers);
    fireEvent.click(viewButton('일'));
    return r;
  }
  const strip = () => screen.getByRole('group', { name: '주 날짜 막대' });

  test('FE-14 SCR-06 W-05 모바일 도구 줄은 [월][일]만 있고 [주]는 없다', async () => {
    stubViewport(360);
    await openCalendar();
    const group = screen.getByRole('group', { name: '보기 전환' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['월', '일']);
    expect(within(group).queryByRole('button', { name: '주' })).toBeNull();
  });

  test('FE-14 W-05 일 뷰: 막대 7칸·선택일 aria-pressed·점·아래 제목, 조회는 그 주 7일', async () => {
    const { stub } = await openMobileDay([
      mineOcc({ id: 1, ...on('2026-12-08') }),
      sharedOcc({ id: 2, ...on('2026-12-08') }),
      ...[3, 4, 5, 6].map((id) => mineOcc({ id, ...on('2026-12-11') })),
    ]);
    await waitFor(() => expect(rangeOf(stub)).toEqual(['2026-12-06', '2026-12-12']));
    const dayButtons = within(strip())
      .getAllByRole('button')
      .filter((b) => b.hasAttribute('aria-pressed'));
    expect(dayButtons.length).toBe(7);
    expect(
      dayButtons
        .filter((b) => b.getAttribute('aria-pressed') === 'true')
        .map((b) => b.getAttribute('aria-label')),
    ).toEqual(['12월 10일 (목)']);
    expect(await within(strip()).findByRole('button', { name: '12월 8일 (화), 2건' })).toBeTruthy();
    const four = within(strip()).getByRole('button', { name: '12월 11일 (금), 4건' });
    expect(within(four).getByText('4')).toBeTruthy();
    expect(title('2026년 12월 10일 (목)')).toBeTruthy();
  });

  test('FE-14 W-05 막대 날짜를 누르면 제목이 바뀌고 같은 주라 재조회하지 않는다', async () => {
    const { stub } = await openMobileDay();
    await waitFor(() => expect(rangeOf(stub)).toEqual(['2026-12-06', '2026-12-12']));
    await screen.findByRole('group', { name: '주 날짜 막대' });
    const before = stub.count('GET /occurrences');
    fireEvent.click(within(strip()).getByRole('button', { name: '12월 8일 (화)' }));
    expect(title('2026년 12월 8일 (화)')).toBeTruthy();
    expect(
      within(strip()).getByRole('button', { name: '12월 8일 (화)' }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(stub.count('GET /occurrences')).toBe(before);
  });

  test('FE-14 W-05 막대 [다음 주] → 선택일 +7일, 새 주 범위로 1회 재조회', async () => {
    const { stub } = await openMobileDay();
    await waitFor(() => expect(rangeOf(stub)).toEqual(['2026-12-06', '2026-12-12']));
    const before = stub.count('GET /occurrences');
    fireEvent.click(within(strip()).getByRole('button', { name: '다음 주' }));
    expect(title('2026년 12월 17일 (목)')).toBeTruthy();
    await waitFor(() => expect(rangeOf(stub)).toEqual(['2026-12-13', '2026-12-19']));
    expect(stub.count('GET /occurrences')).toBe(before + 1);
    fireEvent.click(within(strip()).getByRole('button', { name: '이전 주' }));
    expect(title('2026년 12월 10일 (목)')).toBeTruthy();
  });

  test('FE-14 W-05 일 뷰에서는 도구 줄 이전/다음이 없고 막대 화살표만 있다(이름 중복 없음)', async () => {
    await openMobileDay();
    await screen.findByRole('group', { name: '주 날짜 막대' });
    expect(screen.queryByRole('button', { name: '이전 날' })).toBeNull();
    expect(screen.queryByRole('button', { name: '다음 날' })).toBeNull();
    expect(screen.getAllByRole('button', { name: '이전 주' }).length).toBe(1);
    expect(screen.getAllByRole('button', { name: '다음 주' }).length).toBe(1);
    expect(screen.getAllByRole('heading', { level: 2, name: '2026년 12월 10일 (목)' }).length).toBe(
      1,
    );
  });

  test('FE-14 W-05 모바일 월 뷰 → [일] 전환 시 선택일 유지, [월] 복귀 시 월 뷰 기존 동작', async () => {
    stubViewport(360);
    await openCalendar([mineOcc({ id: 1, title: '그날 일정', ...on('2026-12-15') })]);
    clickCell('2026-12-15');
    await screen.findByRole('region', { name: '선택한 날짜의 일정' });
    fireEvent.click(viewButton('일'));
    expect(title('2026년 12월 15일 (화)')).toBeTruthy();
    expect(screen.queryByRole('region', { name: '선택한 날짜의 일정' })).toBeNull();
    fireEvent.click(viewButton('월'));
    const list = await screen.findByRole('region', { name: '선택한 날짜의 일정' });
    expect(within(list).getByRole('heading', { name: '12월 15일 (화)' })).toBeTruthy();
    expect(within(list).getByText('그날 일정')).toBeTruthy();
    expect(title('2026년 12월')).toBeTruthy();
  });

  test('FE-14 SCR-06 데스크톱에서 [주]였다가 폭이 줄면 일 뷰로 보인다', async () => {
    await toView('주');
    expect(screen.queryByRole('group', { name: '주 날짜 막대' })).toBeNull();
    stubViewport(360);
    // matchMedia 대역은 변경 이벤트가 없으니 상태 변경(필터)으로 재렌더한다.
    fireEvent.click(
      within(screen.getByRole('group', { name: '소유자' })).getByRole('checkbox', {
        name: '김철수',
      }),
    );
    expect(await screen.findByRole('group', { name: '주 날짜 막대' })).toBeTruthy();
    expect(title('2026년 12월 10일 (목)')).toBeTruthy();
    expect(viewButton('일').getAttribute('aria-pressed')).toBe('true');
    expect(
      within(screen.getByRole('group', { name: '보기 전환' })).queryByRole('button', {
        name: '주',
      }),
    ).toBeNull();
  });
});

describe('반복 일정(FE-13 화면 증빙)', () => {
  const DAILY = { frequency: 'DAILY', until: null } as const;
  const series = (completed: boolean) =>
    Array.from({ length: 40 }, (_, i) => {
      const date = new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10);
      return mineOcc({
        id: 1,
        title: '매일 점검',
        completed,
        progressStatus: completed ? 'DONE' : 'NOT_STARTED',
        recurrence: DAILY,
        startDate: date,
        endDate: date,
      });
    });
  const decemberEvents = (sel = '.fc-event') =>
    document.querySelectorAll(`.fc-daygrid-day[data-date^="2026-12"] ${sel}`);

  test('FE-13 BR-14 매일 반복 회차 응답 40개 중 12월 칸마다 하나씩 31개를 그린다(클라이언트 계산 없음)', async () => {
    await openCalendar(series(false));
    await waitFor(() => expect(decemberEvents().length).toBe(31));
    for (let d = 1; d <= 31; d += 1) {
      const date = `2026-12-${String(d).padStart(2, '0')}`;
      expect(cell(date).querySelectorAll('.fc-event').length, date).toBe(1);
    }
  });

  test('FE-13 BR-34 상세에서 반복 일정을 완료하면 월 뷰의 모든 회차가 완료 표시된다', async () => {
    let done = false;
    const one = () =>
      makeSchedule({
        id: 1,
        title: '매일 점검',
        completed: done,
        progressStatus: done ? 'DONE' : 'NOT_STARTED',
        recurrence: DAILY,
      });
    await openCalendar([], {
      'GET /occurrences': () => jsonResponse(200, { items: series(done) }),
      'GET /schedules/1': () => jsonResponse(200, one()),
      'PATCH /schedules/1': () => {
        done = true;
        return jsonResponse(200, one());
      },
    });
    await waitFor(() => expect(decemberEvents().length).toBe(31));
    expect(decemberEvents('[data-completed]').length).toBe(0);
    fireEvent.click(cell('2026-12-05').querySelector('.fc-event') as HTMLElement);
    const dialog = await screen.findByRole('dialog', { name: '일정 상세' });
    expect(await within(dialog).findByText('시리즈 전체에 적용됩니다.')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('checkbox', { name: '완료로 표시' }));
    await waitFor(() => expect(decemberEvents('[data-completed]').length).toBe(31));
  });
});
