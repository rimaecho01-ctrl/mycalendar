import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import {
  deferred,
  jsonResponse,
  makeSchedule,
  ok,
  serverError,
  stubApi,
  validationFailed,
  KIM,
  type StubCall,
} from '../../test-support/api-stub';
import {
  currentLocation,
  currentState,
  freezeNow,
  logSpies,
  renderApp,
  setupAppTestLifecycle,
} from '../../test-support/render-app';

setupAppTestLifecycle();

const NOW = '2026-12-10T10:20:00+09:00';
const SAVED = '일정을 저장했습니다.';

type Handlers = Parameters<typeof stubApi>[0];

async function openCreate(query = '?schedule=new', handlers: Handlers = {}) {
  const stub = stubApi({ 'POST /schedules': ok(makeSchedule(), 201), ...handlers });
  const app = renderApp(`/categories${query}`);
  await screen.findByRole('dialog', { name: '일정 등록' });
  await inDialog().findByRole('option', { name: '기본' });
  return { stub, app };
}
async function openEdit(schedule = makeSchedule({ description: '메모' }), handlers: Handlers = {}) {
  const stub = stubApi({
    [`GET /schedules/${schedule.id}`]: ok(schedule),
    [`PATCH /schedules/${schedule.id}`]: ok(schedule),
    [`DELETE /schedules/${schedule.id}`]: () => jsonResponse(204),
    ...handlers,
  });
  const app = renderApp(`/categories?schedule=${schedule.id}&mode=edit`);
  await screen.findByRole('dialog', { name: '일정 수정' });
  await screen.findByDisplayValue(schedule.title);
  return { stub, app };
}

const inDialog = () => within(screen.getByRole('dialog'));
const field = (name: string) => inDialog().getByLabelText(name) as HTMLInputElement;
const setValue = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const save = () => fireEvent.click(inDialog().getByRole('button', { name: '저장' }));
const toast = () => within(screen.getByRole('status', { name: '알림' }));
const bodyOf = (c: StubCall | undefined) => c?.body as Record<string, unknown>;
const confirmDialog = (title: string) => screen.queryByRole('alertdialog', { name: title });

describe('등록 모달', () => {
  test('FE-06 SCR-07 신규 등록엔 [삭제] 가 없고 [취소]·[저장] 과 KST 안내가 있다', async () => {
    await openCreate();
    expect(inDialog().queryByRole('button', { name: '삭제' })).toBeNull();
    expect(inDialog().getByRole('button', { name: '취소' })).toBeTruthy();
    expect(inDialog().getByRole('button', { name: '저장' })).toBeTruthy();
    expect(inDialog().getAllByText('KST').length).toBeGreaterThan(0);
    for (const name of [
      '제목',
      '카테고리',
      '시작 날짜',
      '시작 시간',
      '종료 날짜',
      '종료 시간',
      '종일',
      '설명',
      '완료로 표시',
    ]) {
      expect(inDialog().getByLabelText(name), name).toBeTruthy();
    }
  });

  test('FE-06 SCR-07 기본값: 오늘·다음 정각~+1시간, 종일·완료 꺼짐, 기본 카테고리 선택', async () => {
    freezeNow(NOW);
    await openCreate();
    expect(field('시작 날짜').value).toBe('2026-12-10');
    expect(field('종료 날짜').value).toBe('2026-12-10');
    expect(field('시작 시간').value).toBe('11:00');
    expect(field('종료 시간').value).toBe('12:00');
    expect(field('종일').checked).toBe(false);
    expect(field('완료로 표시').checked).toBe(false);
    expect((inDialog().getByLabelText('카테고리') as HTMLSelectElement).value).toBe('1');
  });

  test('FE-06 SCR-07 ?schedule=new&date=2026-12-10 → 시작·종료 날짜가 채워진다', async () => {
    freezeNow('2026-12-01T09:00:00+09:00');
    await openCreate('?schedule=new&date=2026-12-10');
    expect(field('시작 날짜').value).toBe('2026-12-10');
    expect(field('종료 날짜').value).toBe('2026-12-10');
  });

  test('FE-06 BR-10 제목이 비어 있으면 저장하지 않고 제목 문구와 포커스', async () => {
    const { stub } = await openCreate();
    save();
    expect(await inDialog().findByText('제목을 입력해 주세요.')).toBeTruthy();
    expect(stub.count('POST /schedules')).toBe(0);
    expect(document.activeElement).toBe(field('제목'));
    setValue(field('제목'), '   ');
    save();
    expect(await inDialog().findByText('제목을 입력해 주세요.')).toBeTruthy();
    expect(stub.count('POST /schedules')).toBe(0);
  });

  test('FE-06 BR-10 제목 101자는 100자 문구, 100자는 저장된다', async () => {
    const { stub } = await openCreate();
    setValue(field('제목'), 'a'.repeat(101));
    save();
    expect(await inDialog().findByText('제목은 100자 이하로 입력해 주세요.')).toBeTruthy();
    expect(stub.count('POST /schedules')).toBe(0);
    setValue(field('제목'), 'a'.repeat(100));
    save();
    await waitFor(() => expect(stub.count('POST /schedules')).toBe(1));
  });

  test('FE-06 BR-47 설명 2001자는 설명 문구, 2000자는 저장된다', async () => {
    const { stub } = await openCreate();
    setValue(field('제목'), '회의');
    setValue(field('설명'), 'a'.repeat(2001));
    save();
    expect(await inDialog().findByText('설명은 2,000자 이하로 입력해 주세요.')).toBeTruthy();
    expect(document.activeElement).toBe(field('설명'));
    expect(stub.count('POST /schedules')).toBe(0);
    setValue(field('설명'), 'a'.repeat(2000));
    save();
    await waitFor(() => expect(stub.count('POST /schedules')).toBe(1));
  });

  test('FE-06 SCR-07 제출 시 첫 오류 필드로 포커스(제목 정상 → 시작 날짜)', async () => {
    await openCreate();
    setValue(field('제목'), '회의');
    setValue(field('시작 날짜'), '');
    save();
    expect(await inDialog().findByText('시작일을 선택해 주세요.')).toBeTruthy();
    expect(document.activeElement).toBe(field('시작 날짜'));
  });

  test('FE-06 BR-08 종료가 시작보다 빠르면 순서 문구, 같은 시각은 저장된다', async () => {
    const { stub } = await openCreate();
    setValue(field('제목'), '회의');
    setValue(field('시작 날짜'), '2026-12-10');
    setValue(field('종료 날짜'), '2026-12-09');
    save();
    expect(await inDialog().findByText('종료일시는 시작일시보다 빠를 수 없습니다.')).toBeTruthy();
    expect(stub.count('POST /schedules')).toBe(0);

    setValue(field('종료 날짜'), '2026-12-10');
    setValue(field('시작 시간'), '10:00');
    setValue(field('종료 시간'), '10:00');
    save();
    await waitFor(() => expect(stub.count('POST /schedules')).toBe(1));
  });

  test('FE-06 BR-09 시간을 한쪽만 입력하면 시간 문구', async () => {
    const { stub } = await openCreate();
    setValue(field('제목'), '회의');
    setValue(field('시작 시간'), '10:00');
    setValue(field('종료 시간'), '');
    save();
    expect(
      await inDialog().findByText('시작시간과 종료시간을 모두 입력하거나, 종일을 선택해 주세요.'),
    ).toBeTruthy();
    expect(stub.count('POST /schedules')).toBe(0);
  });

  test('FE-06 SCR-07 시간 형식이 틀리면 형식 문구', async () => {
    const { stub } = await openCreate();
    setValue(field('제목'), '회의');
    setValue(field('시작 시간'), '9시');
    save();
    expect(await inDialog().findByText('시간은 HH:mm 형식으로 입력해 주세요.')).toBeTruthy();
    expect(stub.count('POST /schedules')).toBe(0);
  });

  test('FE-06 BR-09 종일을 켜면 시간 입력은 비활성·값이 지워지고 시간 없이 저장된다', async () => {
    freezeNow(NOW);
    const { stub } = await openCreate();
    fireEvent.click(field('종일'));
    expect(field('시작 시간').disabled).toBe(true);
    expect(field('종료 시간').disabled).toBe(true);
    expect(field('시작 시간').value).toBe('');
    expect(field('종료 시간').value).toBe('');
    setValue(field('제목'), '휴가');
    save();
    await waitFor(() => expect(stub.count('POST /schedules')).toBe(1));
    expect(bodyOf(stub.last('POST /schedules'))).toMatchObject({ startTime: null, endTime: null });
  });

  test('FE-06 SCR-07 종일을 끄면 다음 정각 ~ +1시간으로 채운다(23시 경계 포함)', async () => {
    freezeNow(NOW);
    await openCreate();
    fireEvent.click(field('종일'));
    fireEvent.click(field('종일'));
    expect(field('시작 시간').disabled).toBe(false);
    expect(field('시작 시간').value).toBe('11:00');
    expect(field('종료 시간').value).toBe('12:00');

    freezeNow('2026-12-10T23:30:00+09:00');
    fireEvent.click(field('종일'));
    fireEvent.click(field('종일'));
    expect(field('시작 시간').value).toBe('22:00');
    expect(field('종료 시간').value).toBe('23:00');
  });

  test('FE-06 SCR-07 시간 입력은 30분 목록 값과 직접 입력 HH:mm 모두 받는다', async () => {
    const { stub } = await openCreate();
    const start = field('시작 시간');
    const listId = start.getAttribute('list');
    expect(listId).toBeTruthy();
    const options = [...document.querySelectorAll(`#${listId} option`)].map(
      (o) => (o as HTMLOptionElement).value,
    );
    expect(options).toContain('09:30');
    expect(options).toContain('00:00');
    expect(options).not.toContain('09:15');

    setValue(field('제목'), '회의');
    setValue(start, '09:30');
    setValue(field('종료 시간'), '10:15');
    save();
    await waitFor(() => expect(stub.count('POST /schedules')).toBe(1));
    expect(bodyOf(stub.last('POST /schedules'))).toMatchObject({
      startTime: '09:30',
      endTime: '10:15',
    });
  });

  test('FE-06 BR-06 카테고리를 바꾸지 않고 저장하면 기본 카테고리 id 를 보낸다', async () => {
    const { stub } = await openCreate();
    setValue(field('제목'), '  회의  ');
    save();
    await waitFor(() => expect(stub.count('POST /schedules')).toBe(1));
    expect(bodyOf(stub.last('POST /schedules'))).toMatchObject({ title: '회의', categoryId: 1 });
  });

  test('FE-06 BR-06 다른 카테고리를 고르면 그 id 를 보낸다', async () => {
    const { stub } = await openCreate();
    setValue(field('제목'), '회의');
    setValue(inDialog().getByLabelText('카테고리'), '2');
    save();
    await waitFor(() => expect(stub.count('POST /schedules')).toBe(1));
    expect(bodyOf(stub.last('POST /schedules')).categoryId).toBe(2);
  });

  test('FE-06 BR-06 카테고리 목록 조회가 실패해도 저장할 수 있고 categoryId 는 null', async () => {
    const stub = stubApi({
      'GET /categories': serverError(500),
      'POST /schedules': ok(makeSchedule(), 201),
    });
    const app = renderApp('/categories?schedule=new');
    await screen.findByRole('dialog', { name: '일정 등록' });
    await waitFor(() => expect(app.client.getQueryState(['categories'])?.status).toBe('error'));
    setValue(field('제목'), '회의');
    save();
    await waitFor(() => expect(stub.count('POST /schedules')).toBe(1));
    expect(bodyOf(stub.last('POST /schedules')).categoryId).toBeNull();
  });

  test('FE-06 BR-45 지난 날짜·겹치는 기간도 경고 없이 저장된다', async () => {
    const { stub } = await openCreate();
    setValue(field('제목'), '지난 일정');
    setValue(field('시작 날짜'), '2020-01-01');
    setValue(field('종료 날짜'), '2020-01-02');
    save();
    await waitFor(() => expect(stub.count('POST /schedules')).toBe(1));
    expect(bodyOf(stub.last('POST /schedules'))).toMatchObject({
      startDate: '2020-01-01',
      endDate: '2020-01-02',
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('FE-06 FR-06 신규 폼의 [완료로 표시]를 켜면 completed:true 로 보낸다', async () => {
    const { stub } = await openCreate();
    setValue(field('제목'), '회의');
    fireEvent.click(field('완료로 표시'));
    save();
    await waitFor(() => expect(stub.count('POST /schedules')).toBe(1));
    expect(bodyOf(stub.last('POST /schedules')).completed).toBe(true);
  });

  test('FE-06 FR-06 저장 성공: 토스트·모달 닫힘·schedules/occurrences 무효화', async () => {
    const { app } = await openCreate();
    setValue(field('제목'), '회의');
    save();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '일정 등록' })).toBeNull());
    expect(toast().getByText(SAVED)).toBeTruthy();
    const keys = JSON.stringify(app.invalidatedKeys());
    expect(keys).toContain('["schedules"]');
    expect(keys).toContain('["occurrences"]');
    expect(currentLocation()).toBe('/categories');
  });

  test('FE-06 FR-06 저장 중에는 버튼이 비활성이고 Enter 를 연타해도 POST 는 1회', async () => {
    const d = deferred();
    const { stub } = await openCreate('?schedule=new', {
      'POST /schedules': () => d.promise,
    });
    setValue(field('제목'), '회의');
    const form = field('제목').closest('form') as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);
    fireEvent.keyDown(field('제목'), { key: 'Enter' });
    const button = inDialog().getByRole('button', { name: '저장' }) as HTMLButtonElement;
    await waitFor(() => expect(button.disabled).toBe(true));
    expect(button.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(button);
    expect(stub.count('POST /schedules')).toBe(1);
    await act(async () => d.resolve(jsonResponse(201, makeSchedule())));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '일정 등록' })).toBeNull());
    expect(stub.count('POST /schedules')).toBe(1);
  });

  test('FE-06 SCR-07 서버 400 TIME_PAIR_REQUIRED → 시간 필드 문구, 입력 유지', async () => {
    await openCreate('?schedule=new', {
      'POST /schedules': validationFailed([{ field: 'startTime', reason: 'TIME_PAIR_REQUIRED' }]),
    });
    setValue(field('제목'), '내 회의');
    save();
    expect(
      await inDialog().findByText('시작시간과 종료시간을 모두 입력하거나, 종일을 선택해 주세요.'),
    ).toBeTruthy();
    expect(field('제목').value).toBe('내 회의');
    expect(screen.getByRole('dialog', { name: '일정 등록' })).toBeTruthy();
  });

  test('FE-06 SCR-07 서버 오류 → 상단 배너, 입력 유지, 서버 메시지는 노출·기록하지 않음', async () => {
    await openCreate('?schedule=new', { 'POST /schedules': serverError(500) });
    setValue(field('제목'), '내 회의');
    setValue(field('설명'), '비밀 설명');
    save();
    expect((await inDialog().findByRole('alert')).textContent).toBe(
      '저장하지 못했습니다. 다시 시도해 주세요.',
    );
    expect(field('제목').value).toBe('내 회의');
    expect(field('설명').value).toBe('비밀 설명');
    expect(inDialog().queryByText(/SERVER-MSG-XYZ/)).toBeNull();
    const logged = JSON.stringify(logSpies.warn.mock.calls);
    for (const s of ['SERVER-MSG-XYZ', '내 회의', '비밀 설명', 'tok-1'])
      expect(logged).not.toContain(s);
    expect(logSpies.warn).toHaveBeenCalled();
  });

  test('FE-06 BR-06 404 CATEGORY_NOT_FOUND → 카테고리 재선택 배너와 카테고리 재조회', async () => {
    const { stub } = await openCreate('?schedule=new', {
      'POST /schedules': serverError(404, 'CATEGORY_NOT_FOUND'),
    });
    const before = stub.count('GET /categories');
    setValue(field('제목'), '회의');
    save();
    expect((await inDialog().findByRole('alert')).textContent).toBe(
      '카테고리를 찾을 수 없습니다. 다른 카테고리를 선택해 주세요.',
    );
    await waitFor(() => expect(stub.count('GET /categories')).toBeGreaterThan(before));
  });

  test('FE-06 D-06 입력 없이 [취소]는 확인 없이 닫힌다', async () => {
    await openCreate();
    fireEvent.click(inDialog().getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '일정 등록' })).toBeNull());
    expect(confirmDialog('작성 중인 내용이 사라집니다.')).toBeNull();
    expect(currentLocation()).toBe('/categories');
  });

  test('FE-06 D-06 입력 후 취소 → 확인, [계속 작성]이면 유지, [닫기]면 닫힘', async () => {
    await openCreate();
    setValue(field('제목'), '쓰던 글');
    fireEvent.click(inDialog().getByRole('button', { name: '취소' }));
    const confirm = await screen.findByRole('alertdialog', {
      name: '작성 중인 내용이 사라집니다.',
    });
    expect(within(confirm).getByText('닫으면 입력한 내용이 저장되지 않습니다.')).toBeTruthy();

    fireEvent.click(within(confirm).getByRole('button', { name: '계속 작성' }));
    await waitFor(() => expect(confirmDialog('작성 중인 내용이 사라집니다.')).toBeNull());
    expect(field('제목').value).toBe('쓰던 글');

    fireEvent.click(inDialog().getByRole('button', { name: '취소' }));
    const again = await screen.findByRole('alertdialog', { name: '작성 중인 내용이 사라집니다.' });
    fireEvent.click(within(again).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '일정 등록' })).toBeNull());
    expect(logSpies.debug).toHaveBeenCalledWith('일정 폼 작성 취소');
  });

  test('FE-06 D-06 입력 후 ×(닫기)와 Esc 도 확인을 거친다', async () => {
    await openCreate();
    setValue(field('설명'), '메모');
    fireEvent.click(inDialog().getByRole('button', { name: '닫기' }));
    expect(
      await screen.findByRole('alertdialog', { name: '작성 중인 내용이 사라집니다.' }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '계속 작성' }));
    await waitFor(() => expect(confirmDialog('작성 중인 내용이 사라집니다.')).toBeNull());
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(
      await screen.findByRole('alertdialog', { name: '작성 중인 내용이 사라집니다.' }),
    ).toBeTruthy();
  });

  test('FE-06 SCR-03 헤더에서 연 모달을 닫으면 history 로 돌아간다(상태 fromModal)', async () => {
    stubApi();
    renderApp('/categories');
    fireEvent.click(screen.getByRole('button', { name: '+ 일정 등록' }));
    await screen.findByRole('dialog', { name: '일정 등록' });
    expect(currentLocation()).toBe('/categories?schedule=new');
    expect(currentState()).toMatchObject({ fromModal: true });
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(currentLocation()).toBe('/categories');
  });

  test('FE-06 SCR-07 잘못된 schedule 파라미터는 모달을 열지 않는다', async () => {
    stubApi();
    renderApp('/categories?schedule=abc');
    await screen.findByRole('heading', { level: 1, name: '카테고리 관리' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('수정 모달', () => {
  test('FE-06 SCR-07 수정 모드는 일정 값으로 채워지고 [삭제]가 있다', async () => {
    await openEdit();
    await waitFor(() => expect(field('제목').value).toBe('팀 회의'));
    expect(field('설명').value).toBe('메모');
    expect(field('시작 시간').value).toBe('09:00');
    expect(field('종료 시간').value).toBe('18:00');
    expect(inDialog().getByRole('button', { name: '삭제' })).toBeTruthy();
  });

  test('FE-06 FR-06 수정 저장은 PATCH 로 필드 전체를 보내고 단건이면 recurrence:null 을 항상 보낸다', async () => {
    const { stub } = await openEdit();
    await waitFor(() => expect(field('제목').value).toBe('팀 회의'));
    setValue(field('제목'), '새 제목');
    save();
    await waitFor(() => expect(stub.count('PATCH /schedules/10')).toBe(1));
    const body = bodyOf(stub.last('PATCH /schedules/10'));
    expect(body).toMatchObject({ title: '새 제목', startDate: '2026-12-08', completed: false });
    expect(body).toHaveProperty('recurrence', null);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(toast().getByText(SAVED)).toBeTruthy();
  });

  test('FE-06 D-06 수정 중 값을 바꾸고 [취소]하면 확인한다', async () => {
    await openEdit();
    await waitFor(() => expect(field('제목').value).toBe('팀 회의'));
    setValue(field('제목'), '바꿈');
    fireEvent.click(inDialog().getByRole('button', { name: '취소' }));
    expect(
      await screen.findByRole('alertdialog', { name: '작성 중인 내용이 사라집니다.' }),
    ).toBeTruthy();
  });

  test('FE-06 D-06 수정 중 바꾸지 않고 취소하면 확인 없이 닫힌다', async () => {
    await openEdit();
    await waitFor(() => expect(field('제목').value).toBe('팀 회의'));
    fireEvent.click(inDialog().getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(confirmDialog('작성 중인 내용이 사라집니다.')).toBeNull();
  });

  test('FE-06 D-01 삭제는 확인 후에만 DELETE(취소 시 0회), 성공하면 토스트·닫힘', async () => {
    const { stub, app } = await openEdit();
    await waitFor(() => expect(field('제목').value).toBe('팀 회의'));
    fireEvent.click(inDialog().getByRole('button', { name: '삭제' }));
    const confirm = await screen.findByRole('alertdialog', { name: '일정을 삭제할까요?' });
    expect(
      within(confirm).getByText("'팀 회의' 일정이 삭제됩니다. 되돌릴 수 없습니다."),
    ).toBeTruthy();
    fireEvent.click(within(confirm).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(confirmDialog('일정을 삭제할까요?')).toBeNull());
    expect(stub.count('DELETE /schedules/10')).toBe(0);

    fireEvent.click(inDialog().getByRole('button', { name: '삭제' }));
    const again = await screen.findByRole('alertdialog', { name: '일정을 삭제할까요?' });
    fireEvent.click(within(again).getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(stub.count('DELETE /schedules/10')).toBe(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(toast().getByText('일정을 삭제했습니다.')).toBeTruthy();
    expect(JSON.stringify(app.invalidatedKeys())).toContain('["schedules"]');
  });

  test('FE-06 D-01 삭제가 실패하면 다이얼로그가 남고 실패 문구를 보인다', async () => {
    const { stub } = await openEdit(makeSchedule(), {
      'DELETE /schedules/10': serverError(500),
    });
    await waitFor(() => expect(field('제목').value).toBe('팀 회의'));
    fireEvent.click(inDialog().getByRole('button', { name: '삭제' }));
    const confirm = await screen.findByRole('alertdialog', { name: '일정을 삭제할까요?' });
    fireEvent.click(within(confirm).getByRole('button', { name: '삭제' }));
    expect(await within(confirm).findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alertdialog', { name: '일정을 삭제할까요?' })).toBeTruthy();
    expect(screen.getByRole('dialog', { name: '일정 수정' })).toBeTruthy();
    expect(stub.count('DELETE /schedules/10')).toBe(1);
  });

  test('FE-06 W-10 수정 진입 중 일정이 없으면(404) 안내와 [닫기]', async () => {
    stubApi({ 'GET /schedules/10': serverError(404, 'SCHEDULE_NOT_FOUND') });
    renderApp('/categories?schedule=10&mode=edit');
    await screen.findByRole('dialog', { name: '일정 수정' });
    expect(await screen.findByText('일정을 찾을 수 없습니다.')).toBeTruthy();
    expect(inDialog().queryByLabelText('제목')).toBeNull();
    const close = inDialog().getAllByRole('button', { name: '닫기' });
    fireEvent.click(close[close.length - 1]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(currentLocation()).toBe('/categories');
  });

  test('FE-06 SCR-07 수정 중 저장 시점에 일정이 사라졌으면(404) 안내한다', async () => {
    await openEdit(makeSchedule(), {
      'PATCH /schedules/10': serverError(404, 'SCHEDULE_NOT_FOUND'),
    });
    await waitFor(() => expect(field('제목').value).toBe('팀 회의'));
    setValue(field('제목'), '새 제목');
    save();
    expect(await screen.findByText('일정을 찾을 수 없습니다.')).toBeTruthy();
  });

  test('FE-06 SCR-07 수정 진입이 공유 일정이면 상세로 바뀐다(URL replace)', async () => {
    const shared = makeSchedule({ id: 10, owner: KIM, title: '공유 회의' });
    stubApi({ 'GET /schedules/10': ok(shared) });
    renderApp('/categories?schedule=10&mode=edit');
    await screen.findByRole('dialog', { name: '일정 상세' });
    expect(inDialog().getByText('공유 회의')).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: '일정 수정' })).toBeNull();
    expect(currentLocation()).toBe('/categories?schedule=10');
  });

  test('FE-06 SCR-07 조회 중에는 폼 대신 스켈레톤', async () => {
    const d = deferred();
    stubApi({ 'GET /schedules/10': () => d.promise });
    renderApp('/categories?schedule=10&mode=edit');
    await screen.findByRole('dialog', { name: '일정 수정' });
    expect(inDialog().getByRole('status', { name: '불러오는 중' })).toBeTruthy();
    expect(inDialog().queryByLabelText('제목')).toBeNull();
    await act(async () => d.resolve(jsonResponse(200, makeSchedule())));
    await inDialog().findByLabelText('제목');
  });

  test('FE-06 SCR-07 refetch 가 입력 중인 값을 덮어쓰지 않는다', async () => {
    const { stub, app } = await openEdit();
    await waitFor(() => expect(field('제목').value).toBe('팀 회의'));
    setValue(field('제목'), '입력 중');
    stub.set('GET /schedules/10', ok(makeSchedule({ title: '서버가 바꾼 제목' })));
    await act(async () => {
      await app.client.invalidateQueries({ queryKey: ['schedules'] });
    });
    expect(field('제목').value).toBe('입력 중');
  });
});

const WEEKLY = { frequency: 'WEEKLY', until: null } as const;
const recurring = (over: Parameters<typeof makeSchedule>[0] = {}) =>
  makeSchedule({ recurrence: WEEKLY, description: '메모', ...over });
const repeatSelect = () => inDialog().getByLabelText('반복') as HTMLSelectElement;
const pick = (value: string) => setValue(repeatSelect(), value);
const radio = (name: string) => inDialog().getByRole('radio', { name }) as HTMLInputElement;
const LIMIT_WEEKLY = '일정 기간이 반복 주기보다 깁니다. 매주 반복은 최대 7일까지 가능합니다.';
const BANNER = '반복 일정입니다. 수정 내용은 모든 회차에 적용됩니다.';
const APPLY_ALL = '모든 회차에 적용할까요?';
const applyAll = () => screen.findByRole('alertdialog', { name: APPLY_ALL });
const editReady = async (schedule = recurring(), handlers: Handlers = {}) => {
  const r = await openEdit(schedule, handlers);
  await waitFor(() => expect(field('제목').value).toBe(schedule.title));
  return r;
};

describe('반복 필드(신규)', () => {
  test('FE-13 SCR-07 신규 폼 기본은 반복 안 함이고 종료 조건·도움말이 없다', async () => {
    await openCreate();
    expect(repeatSelect().value).toBe('NONE');
    expect([...repeatSelect().options].map((o) => o.textContent)).toEqual([
      '반복 안 함',
      '매일',
      '매주',
      '매월',
      '매년',
    ]);
    expect(inDialog().queryByRole('radio')).toBeNull();
    expect(inDialog().queryByText(/기간은 반복 주기보다 길 수 없습니다/)).toBeNull();
    expect(inDialog().queryByText(BANNER)).toBeNull();
  });

  test('FE-13 SCR-07 매주를 고르면 종료 조건(무기한 선택됨)과 기간 도움말, 횟수 입력은 없다(BR-44)', async () => {
    await openCreate();
    pick('WEEKLY');
    expect(inDialog().getByRole('group', { name: '반복 종료 조건' })).toBeTruthy();
    expect(radio('무기한').checked).toBe(true);
    expect(radio('종료일').checked).toBe(false);
    expect(
      inDialog().getByText('기간은 반복 주기보다 길 수 없습니다 (매주 7일 이내)'),
    ).toBeTruthy();
    expect(inDialog().queryByLabelText('반복 종료일')).toBeNull();
    expect(inDialog().queryByLabelText(/횟수/)).toBeNull();
    expect(inDialog().queryByRole('spinbutton')).toBeNull();
  });

  test('FE-13 BR-16 매월·매년이면 말일 도움말, 매일·매주면 없다', async () => {
    await openCreate();
    const eom = '해당 일이 없는 달(31일, 2월 29일)은 그 달의 마지막 날에 표시됩니다.';
    for (const v of ['MONTHLY', 'YEARLY']) {
      pick(v);
      expect(inDialog().getByText(eom), v).toBeTruthy();
    }
    for (const v of ['DAILY', 'WEEKLY', 'NONE']) {
      pick(v);
      expect(inDialog().queryByText(eom), v).toBeNull();
    }
    pick('DAILY');
    expect(
      inDialog().getByText('기간은 반복 주기보다 길 수 없습니다 (매일 1일 이내)'),
    ).toBeTruthy();
  });

  test('FE-13 SCR-07 다시 반복 안 함으로 바꾸면 종료 조건이 숨고 종료일 값은 재선택 때 복원된다', async () => {
    await openCreate();
    pick('WEEKLY');
    fireEvent.click(radio('종료일'));
    setValue(field('반복 종료일'), '2026-12-29');
    pick('NONE');
    expect(inDialog().queryByRole('radio')).toBeNull();
    pick('WEEKLY');
    expect(radio('종료일').checked).toBe(true);
    expect(field('반복 종료일').value).toBe('2026-12-29');
  });

  test('FE-13 SCR-07 종료일을 고르면 빈 날짜 입력이 나오고, 비운 채 저장하면 문구·POST 0회·포커스', async () => {
    const { stub } = await openCreate();
    setValue(field('제목'), '점검');
    pick('DAILY');
    fireEvent.click(radio('종료일'));
    expect(field('반복 종료일').value).toBe('');
    save();
    expect(await inDialog().findByText('반복 종료일을 선택해 주세요.')).toBeTruthy();
    expect(stub.count('POST /schedules')).toBe(0);
    expect(document.activeElement).toBe(field('반복 종료일'));
  });

  test('FE-13 BR-44 종료일이 시작일보다 빠르면 문구, 같은 날은 저장된다', async () => {
    const { stub } = await openCreate('?schedule=new&date=2026-12-10');
    setValue(field('제목'), '점검');
    pick('DAILY');
    fireEvent.click(radio('종료일'));
    setValue(field('반복 종료일'), '2026-12-09');
    save();
    expect(await inDialog().findByText('반복 종료일은 시작일보다 빠를 수 없습니다.')).toBeTruthy();
    expect(stub.count('POST /schedules')).toBe(0);
    setValue(field('반복 종료일'), '2026-12-10');
    save();
    await waitFor(() => expect(stub.count('POST /schedules')).toBe(1));
    expect(bodyOf(stub.last('POST /schedules')).recurrence).toEqual({
      frequency: 'DAILY',
      until: '2026-12-10',
    });
  });

  test('FE-13 FR-10 매주 무기한 신규 저장은 recurrence 객체를, 단건 저장은 recurrence 키 없이 보낸다', async () => {
    const { stub } = await openCreate();
    setValue(field('제목'), '주간');
    pick('WEEKLY');
    save();
    await waitFor(() => expect(stub.count('POST /schedules')).toBe(1));
    expect(bodyOf(stub.last('POST /schedules')).recurrence).toEqual({
      frequency: 'WEEKLY',
      until: null,
    });
    expect(confirmDialog(APPLY_ALL)).toBeNull();
  });

  test('FE-13 FR-10 단건 신규 저장 본문에는 recurrence 키가 없다', async () => {
    const { stub } = await openCreate();
    setValue(field('제목'), '단건');
    save();
    await waitFor(() => expect(stub.count('POST /schedules')).toBe(1));
    expect(bodyOf(stub.last('POST /schedules'))).not.toHaveProperty('recurrence');
  });

  test('FE-13 BR-46 매주+8일 기간을 서버가 거부하면 문구를 보이고 입력·모달을 유지한다', async () => {
    const { stub } = await openCreate('?schedule=new&date=2026-12-01', {
      'POST /schedules': validationFailed([
        { field: 'recurrence.frequency', reason: 'RECURRENCE_PERIOD_EXCEEDS_FREQUENCY' },
      ]),
    });
    setValue(field('제목'), '주간 보고');
    fireEvent.click(field('종일'));
    setValue(field('종료 날짜'), '2026-12-08');
    pick('WEEKLY');
    save();
    expect(await inDialog().findByText(LIMIT_WEEKLY)).toBeTruthy();
    expect(stub.count('POST /schedules')).toBe(1);
    expect(field('제목').value).toBe('주간 보고');
    expect(field('종료 날짜').value).toBe('2026-12-08');
    expect(screen.getByRole('dialog', { name: '일정 등록' })).toBeTruthy();
    expect(document.activeElement).toBe(repeatSelect());
    expect(toast().queryByText(SAVED)).toBeNull();
  });

  test('FE-13 BR-46 주기를 매일로 바꿔 같은 오류를 받으면 문구가 매일 최대 1일로 바뀐다', async () => {
    await openCreate('?schedule=new', {
      'POST /schedules': validationFailed([
        { field: 'recurrence.frequency', reason: 'RECURRENCE_PERIOD_EXCEEDS_FREQUENCY' },
      ]),
    });
    setValue(field('제목'), '점검');
    pick('WEEKLY');
    save();
    await inDialog().findByText(LIMIT_WEEKLY);
    pick('DAILY');
    save();
    expect(
      await inDialog().findByText(
        '일정 기간이 반복 주기보다 깁니다. 매일 반복은 최대 1일까지 가능합니다.',
      ),
    ).toBeTruthy();
    expect(inDialog().queryByText(LIMIT_WEEKLY)).toBeNull();
  });

  test('FE-13 BR-44 서버 RECURRENCE_UNTIL_BEFORE_START 는 종료일 아래 문구로 보인다', async () => {
    await openCreate('?schedule=new', {
      'POST /schedules': validationFailed([
        { field: 'recurrence.until', reason: 'RECURRENCE_UNTIL_BEFORE_START' },
      ]),
    });
    setValue(field('제목'), '점검');
    pick('DAILY');
    fireEvent.click(radio('종료일'));
    setValue(field('반복 종료일'), '2027-01-01');
    save();
    expect(await inDialog().findByText('반복 종료일은 시작일보다 빠를 수 없습니다.')).toBeTruthy();
    expect(document.activeElement).toBe(field('반복 종료일'));
  });

  test('FE-13 SCR-07 반복 선택·종료 입력은 저장 중 비활성이다', async () => {
    const d = deferred();
    await openCreate('?schedule=new', { 'POST /schedules': () => d.promise });
    setValue(field('제목'), '점검');
    pick('WEEKLY');
    save();
    await waitFor(() => expect(repeatSelect().disabled).toBe(true));
    expect(radio('무기한').disabled).toBe(true);
    await act(async () => d.resolve(jsonResponse(201, makeSchedule())));
  });
});

describe('반복 일정 수정', () => {
  test('FE-13 F-07 단건 수정에서 매주를 추가하면 D-03 없이 PATCH 1회, 본문에 recurrence 객체', async () => {
    const { stub } = await editReady(makeSchedule());
    expect(repeatSelect().value).toBe('NONE');
    expect(inDialog().queryByText(BANNER)).toBeNull();
    pick('WEEKLY');
    save();
    await waitFor(() => expect(stub.count('PATCH /schedules/10')).toBe(1));
    expect(confirmDialog(APPLY_ALL)).toBeNull();
    expect(bodyOf(stub.last('PATCH /schedules/10')).recurrence).toEqual(WEEKLY);
  });

  test('FE-13 BR-15 반복 일정 수정: 배너와 서버 값으로 채워진 반복 필드, 이 회차만 선택지 없음', async () => {
    await editReady(recurring({ recurrence: { frequency: 'MONTHLY', until: '2026-12-29' } }));
    expect(inDialog().getByText(BANNER)).toBeTruthy();
    expect(repeatSelect().value).toBe('MONTHLY');
    expect(radio('종료일').checked).toBe(true);
    expect(field('반복 종료일').value).toBe('2026-12-29');
    expect(inDialog().queryByText(/이 회차만/)).toBeNull();
    expect(inDialog().queryByRole('radio', { name: /이 회차/ })).toBeNull();
  });

  test('FE-13 BR-15 D-03: 반복 일정 저장은 다이얼로그를 먼저 띄우고 취소가 초기 포커스, PATCH 0회', async () => {
    const { stub } = await editReady();
    setValue(field('제목'), '새 제목');
    save();
    const dialog = await applyAll();
    expect(
      within(dialog).getByText('수정 내용이 이 반복 일정의 모든 회차에 적용됩니다.'),
    ).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: '전체에 적용' })).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: '취소' })),
    );
    expect(stub.count('PATCH /schedules/10')).toBe(0);
  });

  test('FE-13 D-03 [취소]는 다이얼로그만 닫고 폼을 유지하며 PATCH 0회', async () => {
    const { stub } = await editReady();
    setValue(field('제목'), '새 제목');
    save();
    fireEvent.click(within(await applyAll()).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(confirmDialog(APPLY_ALL)).toBeNull());
    expect(screen.getByRole('dialog', { name: '일정 수정' })).toBeTruthy();
    expect(field('제목').value).toBe('새 제목');
    expect(stub.count('PATCH /schedules/10')).toBe(0);
  });

  test('FE-13 D-03 [전체에 적용]은 PATCH 1회(recurrence 포함)·모달 닫힘·토스트', async () => {
    const { stub } = await editReady();
    setValue(field('제목'), '새 제목');
    save();
    fireEvent.click(within(await applyAll()).getByRole('button', { name: '전체에 적용' }));
    await waitFor(() => expect(stub.count('PATCH /schedules/10')).toBe(1));
    expect(bodyOf(stub.last('PATCH /schedules/10'))).toMatchObject({
      title: '새 제목',
      recurrence: WEEKLY,
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(toast().getByText(SAVED)).toBeTruthy();
    expect(logSpies.debug).toHaveBeenCalledWith('반복 일정 전체 적용 확인');
  });

  test('FE-13 D-03 단건 수정 저장에는 다이얼로그가 없다', async () => {
    const { stub } = await editReady(makeSchedule());
    setValue(field('제목'), '새 제목');
    save();
    await waitFor(() => expect(stub.count('PATCH /schedules/10')).toBe(1));
    expect(confirmDialog(APPLY_ALL)).toBeNull();
  });

  test('FE-13 F-07 반복 일정을 반복 안 함으로 바꾸면 도움말을 보이고 저장은 D-03 후 recurrence:null', async () => {
    const { stub } = await editReady();
    const help = '반복을 없애면 첫 회차 기간의 단건 일정이 됩니다.';
    expect(inDialog().queryByText(help)).toBeNull();
    pick('NONE');
    expect(inDialog().getByText(help)).toBeTruthy();
    expect(inDialog().getByText(BANNER)).toBeTruthy();
    save();
    expect(stub.count('PATCH /schedules/10')).toBe(0);
    fireEvent.click(within(await applyAll()).getByRole('button', { name: '전체에 적용' }));
    await waitFor(() => expect(stub.count('PATCH /schedules/10')).toBe(1));
    expect(bodyOf(stub.last('PATCH /schedules/10')).recurrence).toBeNull();
  });

  test('FE-13 D-03 확인 후 서버 400 이면 다이얼로그는 닫히고 폼 필드에 오류가 보인다', async () => {
    const { stub } = await editReady(recurring(), {
      'PATCH /schedules/10': validationFailed([
        { field: 'recurrence.frequency', reason: 'RECURRENCE_PERIOD_EXCEEDS_FREQUENCY' },
      ]),
    });
    setValue(field('종료 날짜'), '2026-12-20');
    save();
    fireEvent.click(within(await applyAll()).getByRole('button', { name: '전체에 적용' }));
    expect(await inDialog().findByText(LIMIT_WEEKLY)).toBeTruthy();
    expect(confirmDialog(APPLY_ALL)).toBeNull();
    expect(stub.count('PATCH /schedules/10')).toBe(1);
    expect(screen.getByRole('dialog', { name: '일정 수정' })).toBeTruthy();
  });

  test('FE-13 D-03 검증에 실패하면 다이얼로그를 띄우지 않는다', async () => {
    const { stub } = await editReady();
    setValue(field('제목'), '');
    save();
    expect(await inDialog().findByText('제목을 입력해 주세요.')).toBeTruthy();
    expect(confirmDialog(APPLY_ALL)).toBeNull();
    expect(stub.count('PATCH /schedules/10')).toBe(0);
  });

  test('FE-13 D-06 반복 필드만 바꾸고 취소하면 작성 중 확인을 띄운다', async () => {
    await editReady(makeSchedule());
    pick('DAILY');
    fireEvent.click(inDialog().getByRole('button', { name: '취소' }));
    expect(
      await screen.findByRole('alertdialog', { name: '작성 중인 내용이 사라집니다.' }),
    ).toBeTruthy();
  });
});

describe('반복 일정 삭제 D-02(폼)', () => {
  const D02 = '반복 일정 전체를 삭제할까요?';

  test('FE-13 F-06 D-02 폼의 [삭제]는 전체 삭제 문구, 취소 시 DELETE 0회, 확인 시 1회·토스트', async () => {
    const { stub } = await editReady(recurring({ title: '매일 점검' }));
    fireEvent.click(inDialog().getByRole('button', { name: '삭제' }));
    const dialog = await screen.findByRole('alertdialog', { name: D02 });
    expect(
      within(dialog).getByText(
        "'매일 점검'의 모든 회차가 삭제됩니다. 특정 회차만 삭제할 수는 없습니다. 되돌릴 수 없습니다.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('alertdialog', { name: '일정을 삭제할까요?' })).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(confirmDialog(D02)).toBeNull());
    expect(stub.count('DELETE /schedules/10')).toBe(0);

    fireEvent.click(inDialog().getByRole('button', { name: '삭제' }));
    const again = await screen.findByRole('alertdialog', { name: D02 });
    fireEvent.click(within(again).getByRole('button', { name: '전체 삭제' }));
    await waitFor(() => expect(stub.count('DELETE /schedules/10')).toBe(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(toast().getByText('일정을 삭제했습니다.')).toBeTruthy();
  });

  test('FE-13 F-06 D-02 삭제 실패 시 다이얼로그가 남고 실패 문구를 보인다', async () => {
    await editReady(recurring(), { 'DELETE /schedules/10': serverError(500) });
    fireEvent.click(inDialog().getByRole('button', { name: '삭제' }));
    const dialog = await screen.findByRole('alertdialog', { name: D02 });
    fireEvent.click(within(dialog).getByRole('button', { name: '전체 삭제' }));
    expect(
      await within(dialog).findByText('처리하지 못했습니다. 변경된 내용은 없습니다.'),
    ).toBeTruthy();
    expect(screen.getByRole('alertdialog', { name: D02 })).toBeTruthy();
  });

  test('FE-13 F-06 D-02 원래 반복이던 일정을 반복 안 함으로 바꿔도 삭제는 전체 삭제 문구다', async () => {
    await editReady(recurring());
    pick('NONE');
    fireEvent.click(inDialog().getByRole('button', { name: '삭제' }));
    expect(await screen.findByRole('alertdialog', { name: D02 })).toBeTruthy();
  });
});

describe('빈 시간 칸 클릭으로 연 등록 모달', () => {
  test('FE-14 FR-15 time 이 있으면 시작=그 시각, 종료=+1시간, 종일 꺼짐', async () => {
    freezeNow(NOW);
    await openCreate('?schedule=new&date=2026-12-09&time=14:00');
    expect(field('시작 날짜').value).toBe('2026-12-09');
    expect(field('시작 시간').value).toBe('14:00');
    expect(field('종료 시간').value).toBe('15:00');
    expect(field('종일').checked).toBe(false);
  });

  test('FE-14 FR-15 23:30 칸은 종료가 23:59 로 고정된다', async () => {
    await openCreate('?schedule=new&date=2026-12-09&time=23:30');
    expect(field('시작 시간').value).toBe('23:30');
    expect(field('종료 시간').value).toBe('23:59');
  });

  test('FE-14 FR-15 time 이 없으면 기존처럼 다음 정각', async () => {
    freezeNow(NOW);
    await openCreate('?schedule=new&date=2026-12-09');
    expect(field('시작 시간').value).toBe('11:00');
    expect(field('종료 시간').value).toBe('12:00');
  });
});
