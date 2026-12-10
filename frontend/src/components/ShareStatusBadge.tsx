import type { ShareRequestStatus } from '../api/types.ts';
import { STATUS_LABELS } from '../features/shares/share-display.ts';
import styles from './ShareStatusBadge.module.css';

// 서버 상태를 그대로 보여 준다(L-09). 색만으로 구분하지 않고 글자를 병기한다.
export default function ShareStatusBadge({ status }: { status: ShareRequestStatus }) {
  if (!Object.hasOwn(STATUS_LABELS, status)) return null;
  return (
    <span className={styles.badge} data-status={status}>
      {STATUS_LABELS[status]}
    </span>
  );
}
