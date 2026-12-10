import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import ConfirmDialog, { CONFIRM_FAILURE_MESSAGE } from './ConfirmDialog';

afterEach(() => {
  cleanup();
  document.body.style.overflow = '';
});

type Props = Partial<Parameters<typeof ConfirmDialog>[0]>;

function setup(props: Props = {}) {
  const onConfirm = props.onConfirm ?? vi.fn();
  const onCancel = props.onCancel ?? vi.fn();
  render(
    <ConfirmDialog
      title="일정을 삭제할까요?"
      message="'주간 보고' 일정이 삭제됩니다. 되돌릴 수 없습니다."
      confirmLabel="삭제"
      {...props}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />,
  );
  return { onConfirm, onCancel };
}

function deferred() {
  let resolve!: () => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const cancelBtn = () => screen.getByRole('button', { name: '취소' }) as HTMLButtonElement;
const confirmBtn = () => screen.getByRole('button', { name: '삭제' }) as HTMLButtonElement;
const esc = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
const backdrop = () => screen.getByRole('alertdialog').parentElement as HTMLElement;
const flush = () => act(async () => {});

test('SCR-09 제목·본문·취소·실행 버튼을 보여 주고 이름이 일치한다', () => {
  setup();
  const dlg = screen.getByRole('alertdialog', { name: '일정을 삭제할까요?' });
  const descId = dlg.getAttribute('aria-describedby') ?? '';
  expect(descId).toBeTruthy();
  expect(document.getElementById(descId)?.textContent).toContain('주간 보고');
  expect(cancelBtn()).toBeTruthy();
  expect(confirmBtn()).toBeTruthy();
});

test('SCR-09 초기 포커스는 취소 버튼이다', () => {
  setup();
  expect(document.activeElement).toBe(cancelBtn());
});

test('SCR-09 Esc 는 취소다', () => {
  const { onConfirm, onCancel } = setup();
  esc();
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onConfirm).not.toHaveBeenCalled();
});

test('SCR-09 바깥 클릭은 취소다', () => {
  const { onCancel } = setup();
  fireEvent.click(screen.getByText(/주간 보고/));
  expect(onCancel).not.toHaveBeenCalled();
  fireEvent.click(backdrop());
  expect(onCancel).toHaveBeenCalledTimes(1);
});

test('SCR-09 실행 중에는 두 버튼이 비활성이고 실행 버튼에 스피너가 돈다', async () => {
  const d = deferred();
  setup({ onConfirm: () => d.promise });
  fireEvent.click(confirmBtn());
  await flush();
  expect(cancelBtn().disabled).toBe(true);
  expect(confirmBtn().disabled).toBe(true);
  expect(confirmBtn().getAttribute('aria-busy')).toBe('true');
  expect(confirmBtn().querySelector('[aria-hidden="true"]')).toBeTruthy();
  await act(async () => d.resolve());
  expect(cancelBtn().disabled).toBe(false);
  expect(confirmBtn().disabled).toBe(false);
});

test('SCR-09 실행 중에는 Esc·바깥 클릭이 취소하지 않는다', async () => {
  const d = deferred();
  const { onCancel } = setup({ onConfirm: () => d.promise });
  fireEvent.click(confirmBtn());
  await flush();
  esc();
  fireEvent.click(backdrop());
  expect(onCancel).not.toHaveBeenCalled();
  await act(async () => d.resolve());
});

test('SCR-09 실행 중 중복 클릭은 한 번만 실행한다', async () => {
  const d = deferred();
  const onConfirm = vi.fn(() => d.promise);
  setup({ onConfirm });
  fireEvent.click(confirmBtn());
  fireEvent.click(confirmBtn());
  fireEvent.click(confirmBtn());
  await flush();
  expect(onConfirm).toHaveBeenCalledTimes(1);
  await act(async () => d.resolve());
});

test('SCR-09 실패하면 다이얼로그를 유지하고 상단에 실패 문구를 보여 준다', async () => {
  const d = deferred();
  setup({ onConfirm: () => d.promise });
  fireEvent.click(confirmBtn());
  await flush();
  await act(async () => d.reject(new Error('x')));
  const alert = screen.getByRole('alert');
  expect(alert.textContent).toBe('처리하지 못했습니다. 변경된 내용은 없습니다.');
  expect(CONFIRM_FAILURE_MESSAGE).toBe(alert.textContent);
  expect(screen.getByRole('alertdialog')).toBeTruthy();
  expect(cancelBtn().disabled).toBe(false);
  expect(confirmBtn().disabled).toBe(false);
  expect(document.activeElement).toBe(cancelBtn());
  const title = screen.getByRole('heading', { name: '일정을 삭제할까요?' });
  expect(alert.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('SCR-09 재시도하면 실패 문구가 사라진다', async () => {
  const first = deferred();
  const second = deferred();
  const onConfirm = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  setup({ onConfirm });
  fireEvent.click(confirmBtn());
  await flush();
  await act(async () => first.reject(new Error('x')));
  expect(screen.getByRole('alert')).toBeTruthy();
  fireEvent.click(confirmBtn());
  await flush();
  expect(screen.queryByRole('alert')).toBeNull();
  await act(async () => second.resolve());
});

test('SCR-09 failureMessage·cancelLabel·tone 으로 문구·모양을 바꾼다', async () => {
  const d = deferred();
  setup({
    failureMessage: '이름을 바꾸지 못했습니다.',
    cancelLabel: '계속 작성',
    tone: 'primary',
    onConfirm: () => d.promise,
  });
  expect(screen.getByRole('button', { name: '계속 작성' })).toBeTruthy();
  expect(confirmBtn().getAttribute('data-tone')).toBe('primary');
  fireEvent.click(confirmBtn());
  await flush();
  await act(async () => d.reject(new Error('x')));
  expect(screen.getByRole('alert').textContent).toBe('이름을 바꾸지 못했습니다.');
});

test('SCR-09 기본 모양은 danger 다', () => {
  setup();
  expect(confirmBtn().getAttribute('data-tone')).toBe('danger');
});

test('SCR-09 성공(동기 void)이면 닫지 않고 부모에 맡긴다', async () => {
  const onConfirm = vi.fn();
  setup({ onConfirm });
  fireEvent.click(confirmBtn());
  await flush();
  expect(onConfirm).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('alertdialog')).toBeTruthy();
  expect(confirmBtn().disabled).toBe(false);
  expect(screen.queryByRole('alert')).toBeNull();
});
