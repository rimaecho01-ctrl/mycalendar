import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import type { Schedule } from '../../api/types';
import {
  KIM,
  deferred,
  jsonResponse,
  makePage,
  makeSchedule,
  ok,
  serverError,
  stubApi,
} from '../../test-support/api-stub';
import {
  currentLocation,
  logSpies,
  renderApp,
  setupAppTestLifecycle,
} from '../../test-support/render-app';

setupAppTestLifecycle();

const FAIL_TOAST = '완료 표시를 저장하지 못했습니다.';
const toast = () => within(screen.getByRole('status', { name: '알림' }));

async function openDetail(
  schedule: Schedule = makeSchedule(),
  handlers: Parameters<typeof stubApi>[0] = {},
) {
  const stub = stubApi({ [`GET /schedules/${schedule.id}`]: ok(schedule), ...handlers });
  const app = renderApp(`/categories?schedule=${schedule.id}`);
  await screen.findByRole('dialog', { name: '일정 상세' });
  await screen.findByText(schedule.title);
  return { stub, app };
}
const inDialog = () => within(screen.getByRole('dialog'));
const checkbox = () =>
  inDialog().getByRole('checkbox', { name: '완료로 표시' }) as HTMLInputElement;

describe('내 일정 상세', () => {
  test('FE-07 FR-07 제목·배지·기간·카테고리·설명을 보여 준다', async () => {
    await openDetail(
      makeSchedule({ title: '팀 회의', description: '안건 정리', progressStatus: 'IN_PROGRESS' }),
    );
    expect(await screen.findByText('팀 회의')).toBeTruthy();
    expect(inDialog().getByText('진행 중')).toBeTruthy();
    expect(inDialog().getByText('기간')).toBeTruthy();
    expect(inDialog().getByText('2026-12-08(화) 09:00 ~ 18:00 KST')).toBeTruthy();
    expect(inDialog().getByText('카테고리')).toBeTruthy();
    expect(inDialog().getByText(/기본/)).toBeTruthy();
    expect(inDialog().getByText('설명')).toBeTruthy();
    expect(inDialog().getByText('안건 정리')).toBeTruthy();
    expect(inDialog().getByRole('button', { name: '수정' })).toBeTruthy();
    expect(inDialog().getByRole('button', { name: '삭제' })).toBeTruthy();
  });

  test('FE-07 FR-07 서버가 준 진행 상태 4종을 그대로 라벨로 보여 준다', async () => {
    const labels = {
      NOT_STARTED: '시작 전',
      IN_PROGRESS: '진행 중',
      DONE: '완료',
      OVERDUE: '기한 초과',
    } as const;
    for (const [status, label] of Object.entries(labels)) {
      await openDetail(makeSchedule({ progressStatus: status as Schedule['progressStatus'] }));
      await screen.findByText('팀 회의');
      expect(inDialog().getByText(label), status).toBeTruthy();
      cleanup();
    }
  });

  test('FE-07 FR-07 종일·여러 날 일정의 기간 문구', async () => {
    const cases: [Partial<Schedule>, string][] = [
      [{ startTime: null, endTime: null }, '2026-12-08(화) 종일'],
      [
        { startTime: null, endTime: null, endDate: '2026-12-10' },
        '2026-12-08(화) ~ 2026-12-10(목) 종일',
      ],
      [
        { endDate: '2026-12-10', endTime: '10:00' },
        '2026-12-08(화) 09:00 ~ 2026-12-10(목) 10:00 KST',
      ],
    ];
    for (const [over, text] of cases) {
      await openDetail(makeSchedule(over));
      await screen.findByText('팀 회의');
      expect(inDialog().getByText(text), text).toBeTruthy();
      cleanup();
    }
  });

  test('FE-07 SCR-08 설명의 줄바꿈이 그대로 유지된다', async () => {
    await openDetail(makeSchedule({ description: '첫 줄\n둘째 줄\n\n넷째 줄' }));
    const el = await screen.findByText(
      (_, node) => node?.textContent === '첫 줄\n둘째 줄\n\n넷째 줄' && node.children.length === 0,
    );
    expect(el).toBeTruthy();
  });

  test('FE-07 SCR-08 설명이 없으면 설명 본문을 비우거나 숨긴다(null 글자 없음)', async () => {
    await openDetail(makeSchedule({ description: null }));
    await screen.findByText('팀 회의');
    expect(inDialog().queryByText('null')).toBeNull();
  });

  test('FE-07 SCR-08 조회 중에는 스켈레톤', async () => {
    const d = deferred();
    stubApi({ 'GET /schedules/10': () => d.promise });
    renderApp('/categories?schedule=10');
    await screen.findByRole('dialog', { name: '일정 상세' });
    expect(inDialog().getByRole('status', { name: '불러오는 중' })).toBeTruthy();
    await act(async () => d.resolve(jsonResponse(200, makeSchedule())));
    await screen.findByText('팀 회의');
    expect(inDialog().queryByRole('status', { name: '불러오는 중' })).toBeNull();
  });

  test('FE-07 W-10 404 → 더 이상 볼 수 없는 일정입니다 + [닫기]', async () => {
    stubApi({ 'GET /schedules/10': serverError(404, 'SCHEDULE_NOT_FOUND') });
    renderApp('/categories?schedule=10');
    await screen.findByRole('dialog', { name: '일정 상세' });
    expect(await screen.findByText('더 이상 볼 수 없는 일정입니다.')).toBeTruthy();
    expect(inDialog().queryByRole('button', { name: '수정' })).toBeNull();
    const closes = inDialog().getAllByRole('button', { name: '닫기' });
    fireEvent.click(closes[closes.length - 1]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(currentLocation()).toBe('/categories');
  });

  test('FE-07 SCR-08 그 밖의 조회 오류는 배너 + [다시 시도], 로그에 본문 없음', async () => {
    const stub = stubApi({ 'GET /schedules/10': serverError(500) });
    renderApp('/categories?schedule=10');
    await screen.findByRole('dialog', { name: '일정 상세' });
    expect((await screen.findByRole('alert')).textContent).toContain(
      '일시적인 오류가 발생했습니다.',
    );
    expect(logSpies.warn).toHaveBeenCalled();
    expect(JSON.stringify(logSpies.warn.mock.calls)).not.toContain('SERVER-MSG-XYZ');
    stub.set('GET /schedules/10', ok(makeSchedule()));
    fireEvent.click(inDialog().getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('팀 회의')).toBeTruthy();
  });
});

describe('완료 표시', () => {
  function serverWithPatch(initial: Schedule, after: Partial<Schedule>) {
    let current = initial;
    return {
      'GET /schedules/10': () => jsonResponse(200, current),
      'PATCH /schedules/10': () => {
        current = { ...current, ...after };
        return jsonResponse(200, current);
      },
    };
  }

  test('FE-07 FR-08 완료 체크 → PATCH {completed:true} 1회, 배지는 서버가 준 값(계산하지 않음)', async () => {
    // 서버가 일부러 기대(DONE)와 다른 OVERDUE 를 돌려준다.
    const handlers = serverWithPatch(makeSchedule(), {
      completed: true,
      progressStatus: 'OVERDUE',
    });
    const { stub } = await openDetail(makeSchedule(), handlers);
    await screen.findByText('시작 전');
    fireEvent.click(checkbox());
    await waitFor(() => expect(checkbox().checked).toBe(true));
    await waitFor(() => expect(stub.count('PATCH /schedules/10')).toBe(1));
    expect(stub.last('PATCH /schedules/10')?.body).toEqual({ completed: true });
    expect(await screen.findByText('기한 초과')).toBeTruthy();
    expect(inDialog().queryByText('완료')).toBeNull();
    expect(inDialog().queryByText('시작 전')).toBeNull();
    expect(checkbox().checked).toBe(true);
  });

  test('FE-07 FR-08 완료를 해제하면 {completed:false} 를 보낸다', async () => {
    const done = makeSchedule({ completed: true, progressStatus: 'DONE' });
    const handlers = serverWithPatch(done, { completed: false, progressStatus: 'IN_PROGRESS' });
    const { stub } = await openDetail(done, handlers);
    await screen.findByText('완료');
    expect(checkbox().checked).toBe(true);
    fireEvent.click(checkbox());
    await waitFor(() => expect(stub.count('PATCH /schedules/10')).toBe(1));
    expect(stub.last('PATCH /schedules/10')?.body).toEqual({ completed: false });
    expect(await screen.findByText('진행 중')).toBeTruthy();
  });

  test('FE-07 L-09 체크 실패 → 체크가 되돌아가고 토스트, 로그에 일정 내용 없음', async () => {
    const { stub } = await openDetail(makeSchedule({ title: '비밀 제목' }), {
      'PATCH /schedules/10': serverError(500),
    });
    fireEvent.click(checkbox());
    await waitFor(() => expect(stub.count('PATCH /schedules/10')).toBe(1));
    await waitFor(() => expect(checkbox().checked).toBe(false));
    expect(await toast().findByText(FAIL_TOAST)).toBeTruthy();
    expect(inDialog().getByText('시작 전')).toBeTruthy();
    const logged = JSON.stringify(logSpies.warn.mock.calls);
    expect(logged).not.toContain('비밀 제목');
    expect(logged).not.toContain('SERVER-MSG-XYZ');
  });

  test('FE-07 FR-08 저장 중에는 체크박스가 비활성이다', async () => {
    const d = deferred();
    await openDetail(makeSchedule(), { 'PATCH /schedules/10': () => d.promise });
    fireEvent.click(checkbox());
    await waitFor(() => expect(checkbox().disabled).toBe(true));
    await act(async () => d.resolve(jsonResponse(200, makeSchedule({ completed: true }))));
    await waitFor(() => expect(checkbox().disabled).toBe(false));
  });
});

describe('공유 일정 상세', () => {
  const shared = (over: Partial<Schedule> = {}) =>
    makeSchedule({ owner: KIM, title: '공유 회의', ...over });

  test('FE-07 BR-43 소유자 배너·소유자 행·완료 여부 텍스트만 보이고 편집 수단이 없다', async () => {
    await openDetail(shared({ completed: false }));
    expect(await screen.findByText('공유 회의')).toBeTruthy();
    expect(inDialog().getByText('김철수님이 공유한 일정입니다. 읽기 전용입니다.')).toBeTruthy();
    expect(inDialog().getByText('소유자')).toBeTruthy();
    expect(inDialog().getAllByText('김철수').length).toBeGreaterThan(0);
    expect(inDialog().getByText('완료 여부')).toBeTruthy();
    expect(inDialog().getByText('미완료')).toBeTruthy();
    expect(inDialog().queryByRole('checkbox')).toBeNull();
    expect(inDialog().queryByRole('button', { name: '수정' })).toBeNull();
    expect(inDialog().queryByRole('button', { name: '삭제' })).toBeNull();
    expect(inDialog().queryByText('카테고리')).toBeNull();
  });

  test('FE-07 BR-43 완료된 공유 일정은 완료 여부가 완료', async () => {
    await openDetail(shared({ completed: true, progressStatus: 'DONE' }));
    await screen.findByText('공유 회의');
    const row = inDialog().getByText('완료 여부').parentElement as HTMLElement;
    expect(within(row).getByText('완료')).toBeTruthy();
  });

  test('FE-07 BR-43 공유 일정은 [닫기]만 있다', async () => {
    await openDetail(shared());
    await screen.findByText('공유 회의');
    const names = inDialog()
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label') ?? b.textContent);
    expect(names.length).toBeGreaterThan(0);
    expect(new Set(names)).toEqual(new Set(['닫기']));
  });

  test('FE-07 BR-43 판정은 isReadOnly 이다(소유자 id 가 같아 보여도 읽기 전용이면 편집 없음)', async () => {
    await openDetail(makeSchedule({ isReadOnly: true }));
    await screen.findByText('팀 회의');
    expect(inDialog().queryByRole('checkbox')).toBeNull();
    expect(inDialog().queryByRole('button', { name: '수정' })).toBeNull();
  });
});

describe('삭제·수정 진입', () => {
  test('FE-07 D-01 [삭제] 확인 후에만 삭제하고 성공하면 닫힘 + 무효화', async () => {
    const { stub, app } = await openDetail(makeSchedule(), {
      'DELETE /schedules/10': () => jsonResponse(204),
    });
    await screen.findByText('팀 회의');
    fireEvent.click(inDialog().getByRole('button', { name: '삭제' }));
    const confirm = await screen.findByRole('alertdialog', { name: '일정을 삭제할까요?' });
    fireEvent.click(within(confirm).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(stub.count('DELETE /schedules/10')).toBe(0);

    fireEvent.click(inDialog().getByRole('button', { name: '삭제' }));
    const again = await screen.findByRole('alertdialog', { name: '일정을 삭제할까요?' });
    fireEvent.click(within(again).getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(stub.count('DELETE /schedules/10')).toBe(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(toast().getByText('일정을 삭제했습니다.')).toBeTruthy();
    const keys = JSON.stringify(app.invalidatedKeys());
    expect(keys).toContain('["schedules"]');
    expect(keys).toContain('["occurrences"]');
    expect(currentLocation()).toBe('/categories');
  });

  test('FE-07 D-01 삭제 중 404 는 이미 지워진 것으로 보고 닫는다', async () => {
    await openDetail(makeSchedule(), {
      'DELETE /schedules/10': serverError(404, 'SCHEDULE_NOT_FOUND'),
    });
    await screen.findByText('팀 회의');
    fireEvent.click(inDialog().getByRole('button', { name: '삭제' }));
    const confirm = await screen.findByRole('alertdialog', { name: '일정을 삭제할까요?' });
    fireEvent.click(within(confirm).getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('FE-07 SCR-08 [수정] → 수정 모달, 저장 후 닫으면 원래 페이지로(history)', async () => {
    const schedule = makeSchedule();
    const stub = stubApi({
      'GET /schedules': ok(makePage([schedule])),
      'GET /schedules/10': ok(schedule),
      'PATCH /schedules/10': ok(schedule),
    });
    renderApp('/schedules');
    fireEvent.click(await screen.findByRole('button', { name: /팀 회의/ }));
    await screen.findByRole('dialog', { name: '일정 상세' });
    expect(currentLocation()).toBe('/schedules?schedule=10');

    fireEvent.click(await screen.findByRole('button', { name: '수정' }));
    await screen.findByRole('dialog', { name: '일정 수정' });
    expect(currentLocation()).toBe('/schedules?schedule=10&mode=edit');
    await waitFor(() =>
      expect(
        (within(screen.getByRole('dialog')).getByLabelText('제목') as HTMLInputElement).value,
      ).toBe('팀 회의'),
    );
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '저장' }));
    await waitFor(() => expect(stub.count('PATCH /schedules/10')).toBe(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(currentLocation()).toBe('/schedules');
  });

  test('FE-07 SCR-08 직접 주소로 연 상세를 닫으면 파라미터만 지워진다', async () => {
    await openDetail();
    await screen.findByText('팀 회의');
    expect(currentLocation()).toBe('/categories?schedule=10');
    const closes = inDialog().getAllByRole('button', { name: '닫기' });
    fireEvent.click(closes[0]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(currentLocation()).toBe('/categories');
  });
});

describe('반복 일정 상세', () => {
  const weekly = (over: Partial<Schedule> = {}) =>
    makeSchedule({ title: '주간 보고', recurrence: { frequency: 'WEEKLY', until: null }, ...over });

  test('FE-13 SCR-08 요약: 종료일이 있으면 ↻ 매주 · 종료 날짜, 없으면 무기한, 기간은 서버 값 그대로', async () => {
    await openDetail(weekly({ recurrence: { frequency: 'WEEKLY', until: '2026-12-29' } }));
    expect(inDialog().getByText('↻ 매주')).toBeTruthy();
    expect(inDialog().getByText(/종료 2026-12-29/)).toBeTruthy();
    expect(inDialog().getByText('2026-12-08(화) 09:00 ~ 18:00 KST')).toBeTruthy();
    cleanup();
    await openDetail(weekly());
    expect(inDialog().getByText('↻ 매주')).toBeTruthy();
    expect(inDialog().getByText(/무기한/)).toBeTruthy();
  });

  test('FE-13 SCR-08 단건 상세에는 반복 요약이 없다', async () => {
    await openDetail(makeSchedule());
    expect(inDialog().queryByText(/↻/)).toBeNull();
    expect(inDialog().queryByText(/무기한/)).toBeNull();
    expect(inDialog().queryByText('시리즈 전체에 적용됩니다.')).toBeNull();
  });

  test('FE-13 BR-34 내 반복 일정은 체크 옆에 시리즈 전체 적용 안내가 있고 체크박스와 연결된다', async () => {
    await openDetail(weekly());
    const note = inDialog().getByText('시리즈 전체에 적용됩니다.');
    expect(note).toBeTruthy();
    expect(checkbox().getAttribute('aria-describedby')).toContain(note.id);
  });

  test('FE-13 SCR-08 공유 반복 일정 상세에도 요약이 있고 완료 체크·시리즈 안내는 없다', async () => {
    await openDetail(weekly({ owner: KIM, title: '공유 주간' }));
    expect(inDialog().getByText('↻ 매주')).toBeTruthy();
    expect(inDialog().queryByRole('checkbox')).toBeNull();
    expect(inDialog().queryByText('시리즈 전체에 적용됩니다.')).toBeNull();
  });

  test('FE-13 F-06 D-02 반복 일정의 [삭제]는 전체 삭제 문구, 취소 시 DELETE 0회, 확인 시 1회', async () => {
    const { stub } = await openDetail(weekly(), {
      'DELETE /schedules/10': () => jsonResponse(204),
    });
    fireEvent.click(inDialog().getByRole('button', { name: '삭제' }));
    const dialog = await screen.findByRole('alertdialog', { name: '반복 일정 전체를 삭제할까요?' });
    expect(
      within(dialog).getByText(
        "'주간 보고'의 모든 회차가 삭제됩니다. 특정 회차만 삭제할 수는 없습니다. 되돌릴 수 없습니다.",
      ),
    ).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(stub.count('DELETE /schedules/10')).toBe(0);

    fireEvent.click(inDialog().getByRole('button', { name: '삭제' }));
    const again = await screen.findByRole('alertdialog', { name: '반복 일정 전체를 삭제할까요?' });
    fireEvent.click(within(again).getByRole('button', { name: '전체 삭제' }));
    await waitFor(() => expect(stub.count('DELETE /schedules/10')).toBe(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(toast().getByText('일정을 삭제했습니다.')).toBeTruthy();
  });

  test('FE-13 F-06 D-02 삭제 실패 시 다이얼로그가 남고 실패 문구를 보인다', async () => {
    await openDetail(weekly(), { 'DELETE /schedules/10': serverError(500) });
    fireEvent.click(inDialog().getByRole('button', { name: '삭제' }));
    const dialog = await screen.findByRole('alertdialog', { name: '반복 일정 전체를 삭제할까요?' });
    fireEvent.click(within(dialog).getByRole('button', { name: '전체 삭제' }));
    expect(
      await within(dialog).findByText('처리하지 못했습니다. 변경된 내용은 없습니다.'),
    ).toBeTruthy();
  });

  test('FE-13 F-06 D-01 단건 삭제는 기존 확인 문구 그대로', async () => {
    await openDetail(makeSchedule());
    fireEvent.click(inDialog().getByRole('button', { name: '삭제' }));
    expect(await screen.findByRole('alertdialog', { name: '일정을 삭제할까요?' })).toBeTruthy();
  });
});
