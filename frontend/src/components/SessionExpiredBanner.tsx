import styles from './SessionExpiredBanner.module.css';

export const SESSION_EXPIRED_MESSAGE =
  '로그인이 만료되었습니다. 작성 중이던 내용은 저장되지 않았습니다. 다시 로그인해 주세요.';

export default function SessionExpiredBanner() {
  return (
    <div className={styles.banner} role="alert">
      {SESSION_EXPIRED_MESSAGE}
    </div>
  );
}
