import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import Overlay from './Overlay.tsx';
import Spinner from './Spinner.tsx';
import styles from './ConfirmDialog.module.css';

export const CONFIRM_FAILURE_MESSAGE = '처리하지 못했습니다. 변경된 내용은 없습니다.';

interface ConfirmDialogProps {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  failureMessage?: string;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

// 부모가 마운트 여부로 열고 닫는다. 성공해도 스스로 닫지 않는다.
export default function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel = '취소',
  tone = 'danger',
  failureMessage = CONFIRM_FAILURE_MESSAGE,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const labelId = useId();
  const descId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const pendingRef = useRef(false);
  const mountedRef = useRef(true);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // 실패하면 버튼이 다시 활성화된 뒤 [취소]로 포커스를 되돌린다.
  useEffect(() => {
    if (failed && !pending) cancelRef.current?.focus();
  }, [failed, pending]);

  const cancel = () => {
    if (!pendingRef.current) onCancel();
  };

  const confirm = async () => {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setFailed(false);
    setPending(true);
    try {
      await onConfirm();
    } catch {
      if (mountedRef.current) {
        setFailed(true);
      }
    } finally {
      pendingRef.current = false;
      if (mountedRef.current) setPending(false);
    }
  };

  return (
    <Overlay
      variant="dialog"
      role="alertdialog"
      labelId={labelId}
      describeId={descId}
      onEscape={cancel}
      onBackdropClick={cancel}
      initialFocusRef={cancelRef}
    >
      {failed && (
        <div role="alert" className={styles.failure}>
          {failureMessage}
        </div>
      )}
      <h2 id={labelId} className={styles.title}>
        {title}
      </h2>
      <div id={descId} className={styles.message}>
        {message}
      </div>
      <div className={styles.actions}>
        <button
          type="button"
          ref={cancelRef}
          className={styles.cancel}
          onClick={cancel}
          disabled={pending}
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          className={styles.confirm}
          data-tone={tone}
          onClick={confirm}
          disabled={pending}
          aria-busy={pending ? 'true' : undefined}
        >
          {pending && <Spinner />}
          {confirmLabel}
        </button>
      </div>
    </Overlay>
  );
}
