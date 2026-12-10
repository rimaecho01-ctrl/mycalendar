import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../auth/useAuth.ts';
import { logger } from '../lib/logger.ts';
import { ROUTES } from '../routes.ts';
import { IconChevronDown } from './icons.tsx';
import styles from './UserMenu.module.css';

export default function UserMenu() {
  const { session, logout } = useAuth();
  const navigate = useNavigate();
  const displayName = session.user?.displayName ?? '';
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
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

  const onLogout = async () => {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    logger.info('로그아웃을 요청합니다.');
    try {
      await logout();
    } catch {
      logger.warn('로그아웃 처리 중 오류가 발생했습니다.');
    }
    // RequireAuth 가 넣은 state.from 을 지운다: 다른 사용자가 재로그인해도 직전 경로로 가지 않게(A10).
    navigate(ROUTES.login, { replace: true, state: null });
  };

  return (
    <div className={styles.menu} ref={rootRef}>
      <button
        type="button"
        ref={triggerRef}
        className={styles.trigger}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className={styles.name}>{displayName}</span>
        <IconChevronDown />
      </button>
      {open && (
        <div className={styles.panel}>
          <button type="button" className={styles.item} disabled={pending} onClick={onLogout}>
            로그아웃
          </button>
        </div>
      )}
    </div>
  );
}
