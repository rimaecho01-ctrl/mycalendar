import { useId } from 'react';
import type { ReactNode } from 'react';
import styles from './AuthLayout.module.css';

export default function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <main className={styles.page}>
      <p className={styles.brand}>MyCalendar</p>
      <section className={styles.card} aria-labelledby={titleId}>
        <h1 id={titleId} className={styles.title}>
          {title}
        </h1>
        {children}
      </section>
    </main>
  );
}
