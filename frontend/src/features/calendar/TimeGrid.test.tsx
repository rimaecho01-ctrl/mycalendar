import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Occurrence } from '../../api/types';
import { KIM, makeOccurrence } from '../../test-support/api-stub';
import '../../test-support/render-app';
import TimeGrid from './TimeGrid';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// FC 는 timeZone 'UTC' 이므로 now 는 KST 벽시계 값을 UTC 로 가진 Date 다.
const AT_10 = () => new Date('2026-12-10T10:00:00Z');
const on = (d: string, e = d) => ({ startDate: d, endDate: e });

function mount(items: Occurrence[] = [], over: Partial<Parameters<typeof TimeGrid>[0]> = {}) {
  const onOpenSchedule = vi.fn();
  const onSlotClick = vi.fn();
  const view = render(
    <TimeGrid
      view="week"
      date="2026-12-10"
      items={items}
      loading={false}
      labelOf={(o) => o.displayName}
      now={AT_10}
      onOpenSchedule={onOpenSchedule}
      onSlotClick={onSlotClick}
      {...over}
    />,
  );
  return { ...view, onOpenSchedule, onSlotClick };
}
const q = (sel: string) => document.querySelectorAll(sel);
const eventOf = (title: string) => screen.getByText(title).closest('.fc-event') as HTMLElement;

describe('주 뷰', () => {
  test('FE-14 SCR-06 시간 라벨은 00:00~23:00 24시간제 정시이고 종일 줄 라벨이 있다', () => {
    mount();
    const labels = [...q('.fc-timegrid-slot-label')]
      .map((el) => el.textContent?.trim())
      .filter(Boolean);
    expect(labels).toEqual(
      Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`),
    );
    expect(document.body.textContent).not.toMatch(/오전|오후/);
    expect(screen.getByText('종일')).toBeTruthy();
  });

  test('FE-14 SCR-06 요일 머리글은 "일자 요일" 7열, 일요일부터', () => {
    mount();
    const heads = screen.getAllByRole('columnheader').map((h) => h.textContent?.trim());
    expect(heads).toEqual(['6 일', '7 월', '8 화', '9 수', '10 목', '11 금', '12 토']);
  });

  test('FE-14 BR-14 SCR-06 종일 일정은 종일 영역, 시간 일정은 시간 영역에 그려진다', () => {
    mount([
      makeOccurrence({ id: 1, title: '병원', ...on('2026-12-09'), startTime: null, endTime: null }),
      makeOccurrence({
        id: 2,
        title: '회의',
        ...on('2026-12-09'),
        startTime: '10:00',
        endTime: '11:00',
      }),
    ]);
    expect(eventOf('회의').closest('.fc-timegrid-body')).toBeTruthy();
    expect(eventOf('회의').classList.contains('fc-timegrid-event')).toBe(true);
    expect(eventOf('병원').classList.contains('fc-timegrid-event')).toBe(false);
    expect(eventOf('병원').closest('.fc-timegrid-allday, .fc-daygrid-body')).toBeTruthy();
  });

  test('FE-14 BR-19 블록: 내 일정은 카테고리 첫 글자+제목, 공유는 소유자 이름+제목, 시간 범위 HH:mm~HH:mm', () => {
    mount([
      makeOccurrence({
        id: 1,
        title: '팀 회의',
        categoryName: '업무',
        ...on('2026-12-09'),
        startTime: '10:00',
        endTime: '11:30',
      }),
      makeOccurrence({
        id: 2,
        title: '공유 회의',
        owner: KIM,
        ...on('2026-12-09'),
        startTime: '13:00',
        endTime: '14:00',
      }),
    ]);
    expect(eventOf('팀 회의').textContent).toContain('업');
    expect(eventOf('팀 회의').textContent).toContain('10:00~11:30');
    expect(eventOf('팀 회의').textContent).not.toContain('김철수');
    expect(eventOf('공유 회의').textContent).toContain('김철수');
    expect(eventOf('공유 회의').textContent).toContain('13:00~14:00');
  });

  test('FE-14 BR-19 완료된 일정은 완료 표시(취소선 대상)가 붙는다', () => {
    mount([
      makeOccurrence({
        id: 1,
        title: '끝난 일',
        completed: true,
        progressStatus: 'DONE',
        ...on('2026-12-09'),
      }),
      makeOccurrence({ id: 2, title: '할 일', ...on('2026-12-09') }),
    ]);
    expect(eventOf('끝난 일').querySelector('[data-completed]')).toBeTruthy();
    expect(eventOf('할 일').querySelector('[data-completed]')).toBeNull();
  });

  test('FE-14 BR-14 반복 회차 7개가 주 뷰 7열에 모두 보인다(서버 응답 그대로)', () => {
    const items = Array.from({ length: 7 }, (_, i) =>
      makeOccurrence(
        { id: 1, title: '매일 점검', startTime: '09:00', endTime: '10:00' },
        on(`2026-12-${String(6 + i).padStart(2, '0')}`),
      ),
    );
    mount(items);
    expect(screen.getAllByText('매일 점검').length).toBe(7);
    const cols = new Set(
      [...q('.fc-timegrid-event-harness')].map((h) =>
        h.closest('.fc-timegrid-col')?.getAttribute('data-date'),
      ),
    );
    expect(cols.size).toBe(7);
  });

  test('FE-14 SCR-06 이벤트를 누르면 그 일정 id 로 열기 콜백', () => {
    const { onOpenSchedule } = mount([
      makeOccurrence({ id: 42, title: '회의', ...on('2026-12-09') }),
    ]);
    fireEvent.click(eventOf('회의'));
    expect(onOpenSchedule).toHaveBeenCalledWith(42);
  });

  test('FE-14 SCR-06 여러 날 종일 일정은 종일 줄에 걸쳐 그려진다', () => {
    mount([
      makeOccurrence({
        id: 1,
        title: '출장',
        ...on('2026-12-09', '2026-12-11'),
        startTime: null,
        endTime: null,
      }),
    ]);
    expect(screen.getAllByText('출장').length).toBeGreaterThanOrEqual(1);
    expect(eventOf('출장').classList.contains('fc-timegrid-event')).toBe(false);
  });

  test('FE-14 SCR-06 여러 날 시간 일정은 날짜별 조각으로 나뉜다', () => {
    mount([
      makeOccurrence({
        id: 1,
        title: '야간 작업',
        ...on('2026-12-09', '2026-12-10'),
        startTime: '22:00',
        endTime: '02:00',
      }),
    ]);
    expect(screen.getAllByText('야간 작업').length).toBe(2);
  });
});

// 현재 시각선(.fc-timegrid-now-indicator-line)은 슬롯 좌표(레이아웃)가 있어야 그려져 jsdom 에서는 나오지 않는다.
// 선의 위치는 브라우저 확인(§12-6)이 증빙이고, 여기서는 같은 now 를 쓰는 오늘 열 판정을 증명한다.
describe('오늘 열(now 주입, T-04)', () => {
  const todayCols = () =>
    [...q('.fc-timegrid-col.fc-day-today')].map((e) => e.getAttribute('data-date'));

  test('FE-14 FR-15 주입한 now 가 속한 날짜 열만 오늘로 표시된다', () => {
    mount();
    expect(todayCols()).toEqual(['2026-12-10']);
  });

  test('FE-14 FR-15 다른 주로 이동하면 오늘 열이 없다', () => {
    mount([], { date: '2026-12-17' });
    expect(todayCols()).toEqual([]);
  });

  test('FE-14 FR-15 now 를 주지 않으면 KST 벽시계를 쓴다: KST 00:30(UTC 로는 전날)에도 오늘은 12-10', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T00:30:00+09:00'));
    mount([], { now: undefined });
    expect(todayCols()).toEqual(['2026-12-10']);
  });
});

describe('일 뷰', () => {
  test('FE-14 SCR-06 일 뷰는 요일 머리글 없이 하루 열만 그린다', () => {
    mount(
      [
        makeOccurrence({
          id: 1,
          title: '회의',
          ...on('2026-12-10'),
          startTime: '09:00',
          endTime: '10:00',
        }),
      ],
      {
        view: 'day',
      },
    );
    expect(screen.queryAllByRole('columnheader').length).toBe(0);
    expect(q('.fc-timegrid-col[data-date]').length).toBe(1);
    expect(screen.getByText('회의')).toBeTruthy();
  });

  test('FE-14 BR-14 반복 회차가 일 뷰 시간 축에도 보인다', () => {
    mount(
      [
        makeOccurrence({
          id: 1,
          title: '매일 점검',
          ...on('2026-12-10'),
          startTime: '09:00',
          endTime: '10:00',
        }),
      ],
      {
        view: 'day',
      },
    );
    expect(eventOf('매일 점검').closest('.fc-timegrid-body')).toBeTruthy();
  });

  test('FE-14 SCR-06 date 가 바뀌면 그 날로 이동하고, view 가 바뀌면 다시 마운트된다', () => {
    const { rerender, onOpenSchedule, onSlotClick } = mount([], { view: 'day' });
    const props = {
      items: [],
      loading: false,
      labelOf: (o: { displayName: string }) => o.displayName,
      now: AT_10,
      onOpenSchedule,
      onSlotClick,
    };
    rerender(<TimeGrid view="day" date="2026-12-11" {...props} />);
    expect(q('.fc-timegrid-col[data-date]')[0].getAttribute('data-date')).toBe('2026-12-11');
    rerender(<TimeGrid view="week" date="2026-12-11" {...props} />);
    expect(q('.fc-timegrid-col[data-date]').length).toBe(7);
  });
});
