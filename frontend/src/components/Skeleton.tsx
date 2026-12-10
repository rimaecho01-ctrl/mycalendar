import styles from './Skeleton.module.css';

export default function Skeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div role="status" aria-label="불러오는 중" aria-busy="true" className={styles.list}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={styles.row} aria-hidden="true" />
      ))}
    </div>
  );
}
