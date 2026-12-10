import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { KIM, makeOccurrence } from '../../test-support/api-stub';
import WeekStrip from './WeekStrip';

afterEach(cleanup);

const on = (d: string) => ({ startDate: d, endDate: d });

function mount(items: ReturnType<typeof makeOccurrence>[] = [], date = '2026-12-10') {
  const fns = { onSelect: vi.fn(), onPrevWeek: vi.fn(), onNextWeek: vi.fn() };
  render(<WeekStrip date={date} today="2026-12-10" items={items} {...fns} />);
  return fns;
}
const strip = () => screen.getByRole('group', { name: '주 날짜 막대' });
const days = () =>
  within(strip())
    .getAllByRole('button')
    .filter((b) => b.hasAttribute('aria-pressed'));

describe('WeekStrip', () => {
  test('FE-14 W-05 7칸(일~토)이고 선택일만 aria-pressed, 이름은 날짜(건수)', () => {
    mount([
      makeOccurrence({ id: 1, ...on('2026-12-09') }),
      makeOccurrence({ id: 2, ...on('2026-12-09') }),
    ]);
    expect(days().map((b) => b.getAttribute('aria-label'))).toEqual([
      '12월 6일 (일)',
      '12월 7일 (월)',
      '12월 8일 (화)',
      '12월 9일 (수), 2건',
      '12월 10일 (목)',
      '12월 11일 (금)',
      '12월 12일 (토)',
    ]);
    expect(days().map((b) => b.getAttribute('aria-pressed'))).toEqual([
      'false',
      'false',
      'false',
      'false',
      'true',
      'false',
      'false',
    ]);
  });

  test('FE-14 W-05 날짜를 누르면 onSelect, 화살표는 이전 주·다음 주', () => {
    const { onSelect, onPrevWeek, onNextWeek } = mount();
    fireEvent.click(screen.getByRole('button', { name: '12월 8일 (화)' }));
    expect(onSelect).toHaveBeenCalledWith('2026-12-08');
    fireEvent.click(screen.getByRole('button', { name: '이전 주' }));
    fireEvent.click(screen.getByRole('button', { name: '다음 주' }));
    expect(onPrevWeek).toHaveBeenCalledTimes(1);
    expect(onNextWeek).toHaveBeenCalledTimes(1);
  });

  test('FE-14 W-05 점: 내 일정과 공유 일정은 다른 색, 최대 3개, 4건 이상은 총 개수', () => {
    mount([
      makeOccurrence({ id: 1, ...on('2026-12-08') }),
      makeOccurrence({ id: 2, owner: KIM, ...on('2026-12-08') }),
      ...[3, 4, 5, 6].map((id) => makeOccurrence({ id, ...on('2026-12-11') })),
    ]);
    const dotsOf = (name: string) =>
      screen.getByRole('button', { name }).querySelectorAll('[aria-hidden="true"] > span');
    const two = [...dotsOf('12월 8일 (화), 2건')] as HTMLElement[];
    expect(two.length).toBe(2);
    expect(two[0].style.background).not.toBe(two[1].style.background);
    const four = screen.getByRole('button', { name: '12월 11일 (금), 4건' });
    expect(four.querySelectorAll('[aria-hidden="true"] > span').length).toBe(4); // 점 3 + 총 개수
    expect(within(four).getByText('4')).toBeTruthy();
  });

  test('FE-14 W-05 그 주 밖 회차는 점에 포함하지 않는다', () => {
    mount([makeOccurrence({ id: 1, ...on('2026-12-13') })]);
    for (const b of days()) expect(b.getAttribute('aria-label')).not.toMatch(/건/);
  });
});
