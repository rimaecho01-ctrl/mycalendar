import styles from './ErrorBanner.module.css';

export const GENERIC_ERROR_MESSAGE = '일시적인 오류가 발생했습니다.';

interface ErrorBannerProps {
  message?: string;
  onRetry?: () => void;
  retrying?: boolean;
}

// 영역 조회 실패용(재시도 있음). 폼 서버 오류는 FormErrorBanner.
export default function ErrorBanner({ message, onRetry, retrying }: ErrorBannerProps) {
  return (
    <div role="alert" className={styles.banner}>
      <p className={styles.message}>{message ?? GENERIC_ERROR_MESSAGE}</p>
      {onRetry && (
        <button type="button" className={styles.retry} onClick={onRetry} disabled={retrying}>
          다시 시도
        </button>
      )}
    </div>
  );
}
