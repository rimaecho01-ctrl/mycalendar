import type { ShareRequest, ShareRequestStatus, UserSummary } from '../../api/types.ts';
import { formatKstDate, formatKstDateTime } from '../../lib/kst.ts';

export const STATUS_LABELS: Record<ShareRequestStatus, string> = {
  REQUESTED: '요청됨',
  APPROVED: '승인',
  REJECTED: '거절',
  CANCELLED: '취소',
  STOPPED: '중지',
  UNSUBSCRIBED: '구독 해지',
};

// 이메일이 항상 보이므로 동명이인도 구분된다(F-12) [가정].
export const peerLabel = (u: UserSummary): string => `${u.displayName} (${u.email})`;

export const requestedAtText = (r: ShareRequest): string => formatKstDateTime(r.requestedAt);

// [가정] 끝난 상태는 요청 시각 뒤에 처리(승인·거절·취소 = decidedAt)·종료(중지·해지 = endedAt) 시각을 덧붙인다.
export function receivedTimeText(r: ShareRequest): string {
  const base = requestedAtText(r);
  const done = r.status === 'STOPPED' || r.status === 'UNSUBSCRIBED' ? r.endedAt : r.decidedAt;
  if (r.status === 'REQUESTED' || done === null) return base;
  const label = r.status === 'STOPPED' || r.status === 'UNSUBSCRIBED' ? '종료' : '처리';
  return `${base} · ${label} ${formatKstDateTime(done)}`;
}

export const approvedOnText = (r: ShareRequest): string =>
  `승인 ${formatKstDate(r.decidedAt ?? r.requestedAt)}`;
