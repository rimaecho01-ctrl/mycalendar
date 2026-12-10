import { useEffect, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import styles from './Overlay.module.css';

interface OverlayProps {
  variant: 'modal' | 'dialog';
  role: 'dialog' | 'alertdialog';
  labelId: string;
  describeId?: string;
  onEscape: () => void;
  onBackdropClick?: () => void;
  initialFocusRef?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// 겹친 오버레이 중 맨 위만 Esc·Tab 에 반응한다.
const stack: symbol[] = [];
let savedOverflow = '';

export default function Overlay({
  variant,
  role,
  labelId,
  describeId,
  onEscape,
  onBackdropClick,
  initialFocusRef,
  children,
}: OverlayProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const escapeRef = useRef(onEscape);
  const initialRef = useRef(initialFocusRef);

  // 최신 props 를 리스너가 읽도록 렌더 뒤에 갱신한다(아래 마운트 효과보다 먼저 실행).
  useEffect(() => {
    escapeRef.current = onEscape;
    initialRef.current = initialFocusRef;
  });

  useEffect(() => {
    const id = Symbol('overlay');
    const previous = document.activeElement;
    if (stack.length === 0) {
      savedOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    stack.push(id);
    (initialRef.current?.current ?? dialogRef.current)?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== id) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        escapeRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      e.preventDefault();
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) {
        dialog.focus();
        return;
      }
      const index = items.indexOf(document.activeElement as HTMLElement);
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (index === -1) first.focus();
      else if (e.shiftKey) (index === 0 ? last : items[index - 1]!).focus();
      else (index === items.length - 1 ? first : items[index + 1]!).focus();
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      stack.splice(stack.indexOf(id), 1);
      if (stack.length === 0) document.body.style.overflow = savedOverflow;
      if (previous instanceof HTMLElement && document.body.contains(previous)) previous.focus();
    };
  }, []);

  return createPortal(
    <div
      className={styles.backdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget) onBackdropClick?.();
      }}
    >
      <div
        role={role}
        aria-modal="true"
        aria-labelledby={labelId}
        aria-describedby={describeId}
        tabIndex={-1}
        className={styles[variant]}
        ref={dialogRef}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
