import { useId } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { ShareRequest, UserSummary } from '../../api/types.ts';
import ShareStatusBadge from '../../components/ShareStatusBadge.tsx';
import { ROUTES } from '../../routes.ts';
import { peerLabel } from './share-display.ts';
import styles from './ShareRequestRow.module.css';

interface Props {
  request: ShareRequest;
  peer: UserSummary;
  time: string;
  children?: ReactNode;
}

// SCR-13·14 공용 행. 이름·배지·시각·사유(3줄 말줄임)와 동작 영역.
export default function ShareRequestRow({ request, peer, time, children }: Props) {
  const nameId = useId();
  return (
    <li aria-labelledby={nameId} className={styles.row}>
      <div className={styles.main}>
        <div className={styles.head}>
          <span id={nameId} className={styles.name}>
            {peerLabel(peer)}
          </span>
          <ShareStatusBadge status={request.status} />
        </div>
        <p className={styles.time}>{time}</p>
        <p className={styles.reason}>{request.reason}</p>
      </div>
      {children && <div className={styles.actions}>{children}</div>}
    </li>
  );
}

// 승인된 행의 안내. 변경(P2, FE-16)은 넣지 않는다.
export function ApprovedNote({ endLabel }: { endLabel: string }) {
  return (
    <span>
      공유 중 ·{' '}
      <Link to={ROUTES.sharesManage} className={styles.approvedLink}>
        공유 관리
      </Link>
      {endLabel}
    </span>
  );
}
