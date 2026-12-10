import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import Overlay from './Overlay';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  document.body.style.overflow = '';
});

interface HostProps {
  onEscape?: () => void;
  onBackdropClick?: () => void;
  focusSecond?: boolean;
  label?: string;
}

function Host({ onEscape = () => {}, onBackdropClick, focusSecond, label = '제목' }: HostProps) {
  const second = useRef<HTMLButtonElement>(null);
  return (
    <Overlay
      variant="dialog"
      role="dialog"
      labelId={`t-${label}`}
      onEscape={onEscape}
      onBackdropClick={onBackdropClick}
      initialFocusRef={focusSecond ? second : undefined}
    >
      <h2 id={`t-${label}`}>{label}</h2>
      <button type="button">첫째</button>
      <button type="button" ref={second}>
        둘째
      </button>
    </Overlay>
  );
}

const dialog = (name = '제목') => screen.getByRole('dialog', { name });

test('FE-04 오버레이는 body 포털에 role·aria-modal·이름을 가진 다이얼로그로 뜬다', () => {
  const { container } = render(<Host />);
  const el = dialog();
  expect(el.getAttribute('aria-modal')).toBe('true');
  expect(document.body.contains(el)).toBe(true);
  expect(container.contains(el)).toBe(false);
});

test('FE-04 열리면 포커스가 다이얼로그(또는 initialFocusRef)로 가고 닫히면 이전 요소로 돌아간다', () => {
  const opener = document.createElement('button');
  document.body.appendChild(opener);
  opener.focus();
  expect(document.activeElement).toBe(opener);
  const first = render(<Host />);
  expect(document.activeElement).toBe(dialog());
  first.unmount();
  expect(document.activeElement).toBe(opener);

  const second = render(<Host focusSecond />);
  expect(document.activeElement).toBe(screen.getByRole('button', { name: '둘째' }));
  second.unmount();
  expect(document.activeElement).toBe(opener);
});

test('FE-04 Esc 는 onEscape 를 부른다', () => {
  const onEscape = vi.fn();
  render(<Host onEscape={onEscape} />);
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
  expect(onEscape).toHaveBeenCalledTimes(1);
});

test('FE-04 바깥(backdrop) 클릭만 onBackdropClick 을 부르고 안쪽 클릭은 부르지 않는다', () => {
  const onBackdropClick = vi.fn();
  const view = render(<Host onBackdropClick={onBackdropClick} />);
  fireEvent.click(dialog().parentElement as HTMLElement);
  expect(onBackdropClick).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: '첫째' }));
  fireEvent.click(dialog());
  expect(onBackdropClick).toHaveBeenCalledTimes(1);
  view.unmount();

  const onEscape = vi.fn();
  render(<Host onEscape={onEscape} />);
  fireEvent.click(dialog().parentElement as HTMLElement);
  expect(onEscape).not.toHaveBeenCalled();
  expect(dialog()).toBeTruthy();
});

test('FE-04 Tab 은 다이얼로그 안에서 순환한다', () => {
  const outside = document.createElement('button');
  document.body.appendChild(outside);
  render(<Host />);
  const first = screen.getByRole('button', { name: '첫째' });
  const last = screen.getByRole('button', { name: '둘째' });

  last.focus();
  expect(fireEvent.keyDown(last, { key: 'Tab' })).toBe(false);
  expect(document.activeElement).toBe(first);

  expect(fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })).toBe(false);
  expect(document.activeElement).toBe(last);

  outside.focus();
  expect(fireEvent.keyDown(outside, { key: 'Tab' })).toBe(false);
  expect(document.activeElement).toBe(first);
});

test('FE-04 오버레이가 겹치면 맨 위만 Esc 에 반응한다', () => {
  const outer = vi.fn();
  const inner = vi.fn();
  render(<Host label="바깥" onEscape={outer} />);
  const top = render(<Host label="안쪽" onEscape={inner} />);
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
  expect(inner).toHaveBeenCalledTimes(1);
  expect(outer).not.toHaveBeenCalled();
  top.unmount();
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
  expect(outer).toHaveBeenCalledTimes(1);
  expect(inner).toHaveBeenCalledTimes(1);
});

test('FE-04 열려 있는 동안 body 스크롤이 잠기고 모두 닫히면 복원된다', () => {
  expect(document.body.style.overflow).toBe('');
  const a = render(<Host label="가" />);
  expect(document.body.style.overflow).toBe('hidden');
  const b = render(<Host label="나" />);
  expect(document.body.style.overflow).toBe('hidden');
  b.unmount();
  expect(document.body.style.overflow).toBe('hidden');
  a.unmount();
  expect(document.body.style.overflow).toBe('');
});
