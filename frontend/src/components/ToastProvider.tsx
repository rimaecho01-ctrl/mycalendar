import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { TOAST_DURATION_MS, TOAST_MAX_VISIBLE, ToastContext } from './toast-context.ts';
import type { ToastApi } from './toast-context.ts';
import styles from './ToastProvider.module.css';

interface ToastItem {
  id: number;
  message: string;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const all = timers.current;
    return () => {
      all.forEach(clearTimeout);
      all.clear();
    };
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      show(message) {
        const id = (nextId.current += 1);
        setToasts((prev) => [...prev, { id, message }].slice(-TOAST_MAX_VISIBLE));
        const timer = setTimeout(() => {
          timers.current.delete(timer);
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, TOAST_DURATION_MS);
        timers.current.add(timer);
      },
    }),
    [],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div role="status" aria-live="polite" aria-label="알림" className={styles.viewport}>
        {toasts.map((t) => (
          <div key={t.id} className={styles.toast}>
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
