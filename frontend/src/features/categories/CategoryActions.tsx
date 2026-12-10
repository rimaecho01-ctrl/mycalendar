import { useEffect, useRef, useState } from 'react';
import { IconMore } from '../../components/icons.tsx';
import styles from './CategoryActions.module.css';

interface Props {
  name: string;
  deleting?: boolean;
  onRename: () => void;
  onDelete: () => void;
}

// DOM 한 세트: <768px 는 [...] 팝오버, 그 이상은 버튼 두 개(CSS 가 바꾼다).
export default function CategoryActions({ name, deleting = false, onRename, onDelete }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    const onMouseDown = (e: MouseEvent) => {
      if (e.target instanceof Node && !rootRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [open]);

  return (
    <div className={styles.actions} ref={rootRef}>
      <button
        type="button"
        ref={triggerRef}
        className={styles.trigger}
        aria-label={`${name} 메뉴`}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <IconMore />
      </button>
      <div className={styles.panel} data-open={open ? 'true' : 'false'}>
        <button
          type="button"
          className={styles.item}
          data-tone="default"
          onClick={() => {
            setOpen(false);
            onRename();
          }}
        >
          이름 변경
        </button>
        <button
          type="button"
          className={styles.item}
          data-tone="danger"
          disabled={deleting}
          aria-busy={deleting ? 'true' : undefined}
          onClick={() => {
            setOpen(false);
            onDelete();
          }}
        >
          삭제
        </button>
      </div>
    </div>
  );
}
