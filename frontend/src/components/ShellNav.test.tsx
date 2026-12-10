import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test } from 'vitest';
import ShellNav, { formatBadgeCount } from './ShellNav';

afterEach(cleanup);

function renderNav(path = '/schedules', shareCount = 0) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ShellNav shareCount={shareCount} />
    </MemoryRouter>,
  );
}
const nav = () => screen.getByRole('navigation', { name: '주 메뉴' });
const link = (name: string | RegExp) => within(nav()).getByRole('link', { name });
const current = () =>
  within(nav())
    .getAllByRole('link')
    .filter((l) => l.getAttribute('aria-current') === 'page')
    .map((l) => l.getAttribute('href'));

test('SCR-03 내비는 4개 항목을 이 순서·경로로 한 세트만 보여 준다', () => {
  renderNav();
  expect(screen.getAllByRole('navigation', { name: '주 메뉴' }).length).toBe(1);
  const links = within(nav()).getAllByRole('link');
  expect(links.map((l) => [l.textContent?.trim(), l.getAttribute('href')])).toEqual([
    ['캘린더', '/calendar'],
    ['일정 목록', '/schedules'],
    ['카테고리', '/categories'],
    ['공유', '/shares'],
  ]);
});

test('SCR-03 현재 항목에만 aria-current 를 붙인다', () => {
  const a = renderNav('/schedules');
  expect(current()).toEqual(['/schedules']);
  a.unmount();
  renderNav('/calendar');
  expect(current()).toEqual(['/calendar']);
});

test('SCR-03 공유 하위 경로에서도 공유가 현재 항목이다', () => {
  for (const path of ['/shares/sent', '/shares/manage']) {
    const v = renderNav(path);
    expect(current(), path).toEqual(['/shares']);
    expect(link('공유').getAttribute('aria-current')).toBe('page');
    v.unmount();
  }
});

test('W-08 공유 배지는 건수가 1 이상일 때만 공유 항목에 보인다', () => {
  const a = renderNav('/schedules', 2);
  expect(within(link(/^공유/)).getByText('2')).toBeTruthy();
  for (const name of ['캘린더', '일정 목록', '카테고리']) {
    expect(link(name).textContent, name).not.toMatch(/\d/);
  }
  a.unmount();
  renderNav('/schedules', 0);
  expect(link('공유').textContent).not.toMatch(/\d/);
});

test('W-08 formatBadgeCount', () => {
  expect(formatBadgeCount(0)).toBeNull();
  expect(formatBadgeCount(-1)).toBeNull();
  expect(formatBadgeCount(1)).toBe('1');
  expect(formatBadgeCount(99)).toBe('99');
  expect(formatBadgeCount(100)).toBe('99+');
  expect(formatBadgeCount(1.5)).toBeNull();
  expect(formatBadgeCount(NaN)).toBeNull();
});

test('FE-04 내비는 JS 분기 없이 matchMedia 가 없어도 렌더된다', () => {
  expect(window.matchMedia).toBeUndefined();
  renderNav();
  expect(nav()).toBeTruthy();
});
