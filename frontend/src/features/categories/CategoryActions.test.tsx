import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import CategoryActions from './CategoryActions';

afterEach(cleanup);

function setup(props: { deleting?: boolean } = {}) {
  const onRename = vi.fn();
  const onDelete = vi.fn();
  const view = render(
    <div>
      <p data-testid="outside">밖</p>
      <CategoryActions name="업무" onRename={onRename} onDelete={onDelete} {...props} />
    </div>,
  );
  return { onRename, onDelete, view };
}
const trigger = () => screen.getByRole('button', { name: '업무 메뉴' });
const panel = () => screen.getByRole('button', { name: '이름 변경' }).parentElement as HTMLElement;

test('FE-05 트리거는 접근 가능한 이름·aria-haspopup·aria-expanded=false 이고 패널은 data-open=false', () => {
  setup();
  expect(trigger().getAttribute('aria-haspopup')).toBe('true');
  expect(trigger().getAttribute('aria-expanded')).toBe('false');
  expect(panel().getAttribute('data-open')).toBe('false');
});

test('FE-05 이름 변경·삭제 버튼이 항상 DOM 에 있다(CSS 가 표시를 바꾼다)', () => {
  setup();
  expect(screen.getByRole('button', { name: '이름 변경' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '삭제' })).toBeTruthy();
  expect(trigger()).toBeTruthy();
  expect(screen.queryAllByRole('menuitem').length).toBe(0);
});

test('FE-05 트리거 클릭은 열고 닫는다', () => {
  setup();
  fireEvent.click(trigger());
  expect(trigger().getAttribute('aria-expanded')).toBe('true');
  expect(panel().getAttribute('data-open')).toBe('true');
  fireEvent.click(trigger());
  expect(trigger().getAttribute('aria-expanded')).toBe('false');
  expect(panel().getAttribute('data-open')).toBe('false');
});

test('FE-05 Esc 는 닫고 트리거로 포커스한다', () => {
  setup();
  fireEvent.click(trigger());
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(trigger().getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(trigger());
});

test('FE-05 닫힌 상태의 Esc 는 아무 일도 없다', () => {
  setup();
  document.body.focus();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(trigger().getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).not.toBe(trigger());
});

test('FE-05 바깥 mousedown 은 닫고 안쪽 mousedown 은 닫지 않는다', () => {
  setup();
  fireEvent.click(trigger());
  fireEvent.mouseDown(screen.getByRole('button', { name: '이름 변경' }));
  expect(trigger().getAttribute('aria-expanded')).toBe('true');
  fireEvent.mouseDown(screen.getByTestId('outside'));
  expect(trigger().getAttribute('aria-expanded')).toBe('false');
});

test('FE-05 항목 클릭은 콜백을 1회 부르고 메뉴를 닫는다', () => {
  const { onRename, onDelete } = setup();
  fireEvent.click(trigger());
  fireEvent.click(screen.getByRole('button', { name: '이름 변경' }));
  expect(onRename).toHaveBeenCalledTimes(1);
  expect(onDelete).not.toHaveBeenCalled();
  expect(trigger().getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(trigger());
  fireEvent.click(screen.getByRole('button', { name: '삭제' }));
  expect(onDelete).toHaveBeenCalledTimes(1);
  expect(onRename).toHaveBeenCalledTimes(1);
  expect(trigger().getAttribute('aria-expanded')).toBe('false');
});

test('FE-05 deleting 이면 삭제 버튼만 disabled·aria-busy=true 이고 이름은 삭제', () => {
  const { onDelete } = setup({ deleting: true });
  const del = screen.getByRole('button', { name: '삭제' }) as HTMLButtonElement;
  expect(del.disabled).toBe(true);
  expect(del.getAttribute('aria-busy')).toBe('true');
  expect((screen.getByRole('button', { name: '이름 변경' }) as HTMLButtonElement).disabled).toBe(
    false,
  );
  fireEvent.click(del);
  expect(onDelete).not.toHaveBeenCalled();
});

test('FE-05 deleting 이 아니면 삭제 버튼에 aria-busy 가 없다', () => {
  setup();
  expect(screen.getByRole('button', { name: '삭제' }).getAttribute('aria-busy')).toBeNull();
});

test('FE-05 언마운트 후 Esc·mousedown 은 오류 없이 무시된다', () => {
  const { view } = setup();
  fireEvent.click(trigger());
  view.unmount();
  expect(() => {
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.mouseDown(document.body);
  }).not.toThrow();
});
