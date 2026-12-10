import type { ReactNode } from 'react';
import styles from './PageHeader.module.css';

// 화면당 h1 은 이것 하나.
export default function PageHeader({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <header className={styles.header}>
      <h1 className={styles.title}>{title}</h1>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  );
}
