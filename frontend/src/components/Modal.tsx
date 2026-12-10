import { useId } from 'react';
import type { ReactNode, RefObject } from 'react';
import Overlay from './Overlay.tsx';
import { IconBack, IconClose } from './icons.tsx';
import styles from './Modal.module.css';

interface ModalProps {
  title: string;
  onClose: () => void;
  footer?: ReactNode;
  initialFocusRef?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

// 같은 DOM 을 CSS 가 바꾼다: 768 미만 전체 화면, 이상은 가운데 모달. 바깥 클릭으로는 닫지 않는다(A23).
export default function Modal({ title, onClose, footer, initialFocusRef, children }: ModalProps) {
  const id = useId();
  return (
    <Overlay
      variant="modal"
      role="dialog"
      labelId={id}
      onEscape={onClose}
      initialFocusRef={initialFocusRef}
    >
      <header className={styles.head}>
        <button type="button" className={styles.closeButton} aria-label="닫기" onClick={onClose}>
          <span className={styles.back}>
            <IconBack />
          </span>
          <span className={styles.close}>
            <IconClose />
          </span>
        </button>
        <h2 id={id} className={styles.title}>
          {title}
        </h2>
      </header>
      <div className={styles.body}>{children}</div>
      {footer && <footer className={styles.footer}>{footer}</footer>}
    </Overlay>
  );
}
