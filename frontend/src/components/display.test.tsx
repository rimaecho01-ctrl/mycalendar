import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { ProgressStatus } from '../api/types';
import CategoryIcon from './CategoryIcon';
import CharCounter from './CharCounter';
import EmptyState from './EmptyState';
import ErrorBanner, { GENERIC_ERROR_MESSAGE } from './ErrorBanner';
import OwnerChip from './OwnerChip';
import PageHeader from './PageHeader';
import ProgressBadge, { PROGRESS_LABELS } from './ProgressBadge';
import Skeleton from './Skeleton';

afterEach(cleanup);

const FAMILY = '👨‍👩‍👧';

test('FE-04 진행 상태 배지는 4종 모두 글자를 병기한다', () => {
  const expected: Record<ProgressStatus, string> = {
    NOT_STARTED: '시작 전',
    IN_PROGRESS: '진행 중',
    DONE: '완료',
    OVERDUE: '기한 초과',
  };
  for (const [status, label] of Object.entries(expected)) {
    const { container, unmount } = render(<ProgressBadge status={status as ProgressStatus} />);
    expect(screen.getByText(label), status).toBeTruthy();
    expect((container.firstChild as HTMLElement).getAttribute('data-status')).toBe(status);
    unmount();
  }
});

test('L-09 진행 상태 배지는 서버 값을 그대로 보여 주며 알 수 없는 값은 렌더하지 않는다', () => {
  const { container } = render(<ProgressBadge status={'X' as ProgressStatus} />);
  expect(container.firstChild).toBeNull();
  expect(Object.keys(PROGRESS_LABELS).sort()).toEqual(
    ['DONE', 'IN_PROGRESS', 'NOT_STARTED', 'OVERDUE'].sort(),
  );
});

function ownerVar(el: HTMLElement): string {
  const v = el.style.getPropertyValue('--owner');
  if (v) return v;
  return /--owner:\s*([^;]+)/.exec(el.getAttribute('style') ?? '')?.[1].trim() ?? '';
}

test('PQ-12 소유자 칩은 소유자 색을 사용자 정의 속성으로 받고 같은 ID 는 같은 값이다', () => {
  const { container } = render(<OwnerChip ownerId={3} label="김철수" />);
  const root = container.firstChild as HTMLElement;
  expect(ownerVar(root)).toBe('var(--owner-3)');
  expect(screen.getByText('김철수')).toBeTruthy();
  expect(root.querySelector('[aria-hidden="true"]')).toBeTruthy();
  cleanup();

  const values = [3, 11, 1, 2].map((id) => {
    const r = render(<OwnerChip ownerId={id} label="x" />);
    const v = ownerVar(r.container.firstChild as HTMLElement);
    r.unmount();
    return v;
  });
  expect(values[0]).toBe(values[1]);
  expect(values[2]).not.toBe(values[3]);
});

test('F-12 소유자 칩은 호출자가 넘긴 라벨(이메일 병기 포함)을 그대로 보여 준다', () => {
  render(<OwnerChip ownerId={1} label="김철수 (kim@…)" />);
  expect(screen.getByText('김철수 (kim@…)')).toBeTruthy();
});

test('FE-04 카테고리 아이콘은 이름의 첫 글자만 보여 주고 장식이다', () => {
  const a = render(<CategoryIcon name="업무" />);
  const el = a.container.firstChild as HTMLElement;
  expect(el.textContent).toBe('업');
  expect(el.getAttribute('aria-hidden')).toBe('true');
  expect(el.getAttribute('data-size')).toBe('sm');
  a.unmount();
  const b = render(<CategoryIcon name={`${FAMILY} 가족`} size="md" />);
  const md = b.container.firstChild as HTMLElement;
  expect(md.textContent).toBe(FAMILY);
  expect(md.getAttribute('data-size')).toBe('md');
});

test('FE-04 빈 상태는 문구와 보조 행동을 보여 준다', () => {
  const a = render(<EmptyState message="일정이 없습니다." />);
  expect(screen.getByText('일정이 없습니다.')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
  a.unmount();
  render(<EmptyState message="없음" action={<button type="button">추가</button>} />);
  expect(screen.getByRole('button', { name: '추가' })).toBeTruthy();
});

test('FE-04 글자 수 카운터는 그래핌 수/최대를 보여 주고 초과 때 표시한다', () => {
  const over = (c: HTMLElement) => (c.firstChild as HTMLElement).getAttribute('data-over');
  const a = render(<CharCounter value="가나다" max={20} />);
  expect(screen.getByText('3/20')).toBeTruthy();
  expect(over(a.container)).toBeNull();
  a.unmount();
  const b = render(<CharCounter value={'a'.repeat(21)} max={20} />);
  expect(screen.getByText('21/20')).toBeTruthy();
  expect(over(b.container)).toBe('true');
  b.unmount();
  const c = render(<CharCounter value={FAMILY} max={20} />);
  expect(screen.getByText('1/20')).toBeTruthy();
  c.unmount();
  const d = render(<CharCounter value={'a'.repeat(20)} max={20} />);
  expect(over(d.container)).toBeNull();
});

test('FE-04 스켈레톤은 기본 5행이고 rows 로 바꿀 수 있다', () => {
  const a = render(<Skeleton />);
  const status = screen.getByRole('status', { name: '불러오는 중' });
  expect(status.getAttribute('aria-busy')).toBe('true');
  expect(status.querySelectorAll('[aria-hidden="true"]').length).toBe(5);
  a.unmount();
  render(<Skeleton rows={2} />);
  expect(
    screen.getByRole('status', { name: '불러오는 중' }).querySelectorAll('[aria-hidden="true"]')
      .length,
  ).toBe(2);
});

test('FE-04 오류 배너는 기본 문구와 [다시 시도]를 보여 준다', () => {
  expect(GENERIC_ERROR_MESSAGE).toBe('일시적인 오류가 발생했습니다.');
  const onRetry = vi.fn();
  const a = render(<ErrorBanner onRetry={onRetry} />);
  expect(screen.getByRole('alert').textContent).toContain('일시적인 오류가 발생했습니다.');
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(onRetry).toHaveBeenCalledTimes(1);
  a.unmount();

  const b = render(<ErrorBanner />);
  expect(screen.queryByRole('button')).toBeNull();
  b.unmount();

  const c = render(<ErrorBanner onRetry={onRetry} retrying />);
  expect((screen.getByRole('button', { name: '다시 시도' }) as HTMLButtonElement).disabled).toBe(
    true,
  );
  c.unmount();

  render(<ErrorBanner message="목록을 불러오지 못했습니다." />);
  expect(screen.getByRole('alert').textContent).toContain('목록을 불러오지 못했습니다.');
});

test('FE-04 페이지 헤더는 h1 하나와 행동 영역을 렌더한다', () => {
  const a = render(<PageHeader title="일정 목록" />);
  expect(screen.getByRole('heading', { level: 1, name: '일정 목록' })).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
  a.unmount();
  render(<PageHeader title="공유" actions={<button type="button">요청 보내기</button>} />);
  expect(screen.getByRole('button', { name: '요청 보내기' })).toBeTruthy();
  expect(screen.getAllByRole('heading', { level: 1 }).length).toBe(1);
});
