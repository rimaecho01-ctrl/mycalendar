import styles from './FullScreenSpinner.module.css';

export default function FullScreenSpinner() {
  return (
    <div className={styles.container} role="status" aria-label="로그인 상태를 확인하는 중">
      <div className={styles.ring} />
    </div>
  );
}
