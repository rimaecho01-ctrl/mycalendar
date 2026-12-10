import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { TOAST_DURATION_MS, TOAST_MAX_VISIBLE } from './toast-context';
import { ToastProvider } from './ToastProvider';
import { useToast } from './useToast';

const shows: unknown[] = [];

function Trigger() {
  const toast = useToast();
  const [n, setN] = useState(0);
  shows.push(toast.show);
  return (
    <button
      type="button"
      onClick={() => {
        setN(n + 1);
        toast.show(`알림 ${n + 1}`);
      }}
    >
      띄우기
    </button>
  );
}

function setup() {
  return render(
    <ToastProvider>
      <Trigger />
    </ToastProvider>,
  );
}
const area = () => screen.getByRole('status', { name: '알림' });
const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

beforeEach(() => {
  shows.length = 0;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test('FE-04 toast.show 는 알림 영역에 문구를 보여 준다', () => {
  setup();
  expect(area().getAttribute('aria-live')).toBe('polite');
  expect(within(area()).queryByText(/알림 1/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '띄우기' }));
  expect(within(area()).getByText('알림 1')).toBeTruthy();
});

test('FE-04 토스트는 3초 뒤 사라진다', async () => {
  expect(TOAST_DURATION_MS).toBe(3000);
  setup();
  fireEvent.click(screen.getByRole('button', { name: '띄우기' }));
  await advance(2999);
  expect(within(area()).getByText('알림 1')).toBeTruthy();
  await advance(1);
  expect(within(area()).queryByText('알림 1')).toBeNull();
});

test('FE-04 여러 토스트는 쌓이고 최대 3개만 보인다', () => {
  expect(TOAST_MAX_VISIBLE).toBe(3);
  setup();
  const button = screen.getByRole('button', { name: '띄우기' });
  for (let i = 0; i < 4; i += 1) fireEvent.click(button);
  expect(within(area()).queryByText('알림 1')).toBeNull();
  for (const n of [2, 3, 4]) expect(within(area()).getByText(`알림 ${n}`)).toBeTruthy();
});

test('FE-04 언마운트하면 타이머를 정리한다', () => {
  const view = setup();
  fireEvent.click(screen.getByRole('button', { name: '띄우기' }));
  expect(vi.getTimerCount()).toBeGreaterThan(0);
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
});

test('FE-04 show 의 참조는 렌더 간 안정적이다', () => {
  setup();
  const button = screen.getByRole('button', { name: '띄우기' });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(shows.length).toBeGreaterThan(1);
  expect(new Set(shows).size).toBe(1);
});

test('FE-04 useToast 를 Provider 밖에서 쓰면 오류', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(() => render(<Trigger />)).toThrow('ToastProvider 안에서만 쓸 수 있습니다.');
});
