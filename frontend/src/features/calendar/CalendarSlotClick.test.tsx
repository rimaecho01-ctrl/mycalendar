import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { stubApi } from '../../test-support/api-stub';
import {
  currentLocation,
  freezeNow,
  logSpies,
  renderApp,
  setupAppTestLifecycle,
} from '../../test-support/render-app';

// FullCalendar 의 dateClick 은 레이아웃 좌표가 필요해 jsdom 에서 일어나지 않는다.
// 컴포넌트가 FC 에 넘긴 dateClick 콜백을 직접 불러 TimeGrid → CalendarPage → 등록 모달 연결을 증명한다.
type Props = { initialView?: string; dateClick?: (arg: { date: Date; allDay: boolean }) => void };
const captured: Props[] = [];
vi.mock('@fullcalendar/react', () => ({
  default: (props: Props) => {
    captured.push(props);
    return null;
  },
}));

setupAppTestLifecycle();

async function openWeek() {
  captured.length = 0;
  freezeNow('2026-12-10T10:00:00+09:00');
  stubApi();
  renderApp('/calendar');
  await screen.findByRole('heading', { level: 1, name: '캘린더' });
  fireEvent.click(
    within(screen.getByRole('group', { name: '보기 전환' })).getByRole('button', { name: '주' }),
  );
  const week = () => captured.filter((p) => p.initialView === 'timeGridWeek').at(-1) as Props;
  await waitFor(() => expect(week()).toBeTruthy()); // TimeGrid 는 lazy 로 불러온다
  return week;
}
const field = (name: string) =>
  within(screen.getByRole('dialog')).getByLabelText(name) as HTMLInputElement;

describe('빈 시간 칸 클릭', () => {
  test('FE-14 FR-15 시간 칸 클릭 → 날짜·time 이 URL 에 담기고 시작=그 시각, 종료=+1시간', async () => {
    const week = await openWeek();
    act(() => week().dateClick?.({ date: new Date(Date.UTC(2026, 11, 9, 14, 0)), allDay: false }));
    await screen.findByRole('dialog', { name: '일정 등록' });
    expect(decodeURIComponent(currentLocation())).toBe(
      '/calendar?schedule=new&date=2026-12-09&time=14:00',
    );
    expect(field('시작 날짜').value).toBe('2026-12-09');
    expect(field('시작 시간').value).toBe('14:00');
    expect(field('종료 시간').value).toBe('15:00');
    expect(logSpies.debug).toHaveBeenCalledWith('빈 시간 칸 클릭으로 등록 열기');
    expect(JSON.stringify(logSpies.debug.mock.calls)).not.toContain('2026-12-09');
  });

  test('FE-14 FR-15 23:30 칸은 종료가 23:59', async () => {
    const week = await openWeek();
    act(() => week().dateClick?.({ date: new Date(Date.UTC(2026, 11, 9, 23, 30)), allDay: false }));
    await screen.findByRole('dialog', { name: '일정 등록' });
    expect(field('시작 시간').value).toBe('23:30');
    expect(field('종료 시간').value).toBe('23:59');
  });

  test('FE-14 FR-15 종일 줄 클릭 → 날짜만(time 없음), 시간은 다음 정각 기본', async () => {
    const week = await openWeek();
    act(() => week().dateClick?.({ date: new Date(Date.UTC(2026, 11, 9)), allDay: true }));
    await screen.findByRole('dialog', { name: '일정 등록' });
    expect(currentLocation()).toBe('/calendar?schedule=new&date=2026-12-09');
    expect(field('시작 날짜').value).toBe('2026-12-09');
    expect(field('시작 시간').value).toBe('11:00');
  });
});
