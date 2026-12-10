import type { ProgressStatus } from '../api/types.ts';
import styles from './ProgressBadge.module.css';

export const PROGRESS_LABELS: Record<ProgressStatus, string> = {
  NOT_STARTED: '시작 전',
  IN_PROGRESS: '진행 중',
  DONE: '완료',
  OVERDUE: '기한 초과',
};

// 서버가 판정한 상태를 그대로 보여 준다(L-09). 색만으로 구분하지 않고 글자를 병기한다.
export default function ProgressBadge({ status }: { status: ProgressStatus }) {
  if (!Object.hasOwn(PROGRESS_LABELS, status)) return null;
  return (
    <span className={styles.badge} data-status={status}>
      {PROGRESS_LABELS[status]}
    </span>
  );
}
