import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import ConfirmDialog from './ConfirmDialog';
import Modal from './Modal';

afterEach(() => {
  cleanup();
  document.body.style.overflow = '';
});

const dialog = () => screen.getByRole('dialog', { name: '일정 등록' });

test('FE-04 모달은 제목을 이름으로 하는 dialog 이고 본문·푸터를 보여 준다', () => {
  render(
    <Modal title="일정 등록" onClose={() => {}} footer={<button type="button">저장</button>}>
      <p>본문 내용</p>
    </Modal>,
  );
  expect(dialog()).toBeTruthy();
  expect(screen.getByText('본문 내용')).toBeTruthy();
  expect(screen.getByRole('button', { name: '저장' })).toBeTruthy();
  expect(screen.getByRole('heading', { level: 2, name: '일정 등록' })).toBeTruthy();
});

test('FE-04 닫기 버튼과 Esc 는 onClose 를 부른다', () => {
  const onClose = vi.fn();
  render(
    <Modal title="일정 등록" onClose={onClose}>
      <p>본문</p>
    </Modal>,
  );
  fireEvent.click(screen.getByRole('button', { name: '닫기' }));
  expect(onClose).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
  expect(onClose).toHaveBeenCalledTimes(2);
});

test('FE-04 바깥 클릭은 모달을 닫지 않는다', () => {
  const onClose = vi.fn();
  render(
    <Modal title="일정 등록" onClose={onClose}>
      <p>본문</p>
    </Modal>,
  );
  fireEvent.click(dialog().parentElement as HTMLElement);
  expect(onClose).not.toHaveBeenCalled();
});

test('FE-04 footer 가 없으면 푸터 영역을 렌더하지 않는다', () => {
  render(
    <Modal title="일정 등록" onClose={() => {}}>
      <p>본문</p>
    </Modal>,
  );
  expect(dialog().querySelector('footer')).toBeNull();
});

function WithFocus() {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <Modal title="일정 등록" onClose={() => {}} initialFocusRef={ref}>
      <input aria-label="제목 입력" ref={ref} />
    </Modal>
  );
}

test('FE-04 initialFocusRef 로 첫 입력에 포커스한다', () => {
  render(<WithFocus />);
  expect(document.activeElement).toBe(screen.getByLabelText('제목 입력'));
});

function Nested({ onClose, onCancel }: { onClose: () => void; onCancel: () => void }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <Modal title="일정 등록" onClose={onClose}>
      <button type="button" onClick={() => setConfirming(true)}>
        나가기 확인
      </button>
      {confirming && (
        <ConfirmDialog
          title="작성을 취소할까요?"
          message="입력한 내용이 사라집니다."
          confirmLabel="나가기"
          onConfirm={() => {}}
          onCancel={onCancel}
        />
      )}
    </Modal>
  );
}

test('FE-04 확인 다이얼로그를 위에 띄우면 Esc 는 확인 다이얼로그만 닫는다', () => {
  const onClose = vi.fn();
  const onCancel = vi.fn();
  render(<Nested onClose={onClose} onCancel={onCancel} />);
  fireEvent.click(screen.getByRole('button', { name: '나가기 확인' }));
  expect(screen.getByRole('alertdialog')).toBeTruthy();
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onClose).not.toHaveBeenCalled();
});
