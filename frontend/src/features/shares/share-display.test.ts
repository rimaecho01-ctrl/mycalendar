import { expect, test } from 'vitest';
import { KIM, makeShareRequest } from '../../test-support/api-stub';
import {
  STATUS_LABELS,
  approvedOnText,
  peerLabel,
  receivedTimeText,
  requestedAtText,
} from './share-display';

// 서버가 준 시각을 KST 로 변환해 보일 뿐이다(NFR-04: test:tz 두 모드에서도 같다).
const REQUESTED = '2026-12-01T09:00:00+09:00';
const DECIDED = '2026-12-02T23:30:00+09:00';

test('FE-10 SCR-14 상태 라벨 6종', () => {
  expect(STATUS_LABELS).toEqual({
    REQUESTED: '요청됨',
    APPROVED: '승인',
    REJECTED: '거절',
    CANCELLED: '취소',
    STOPPED: '중지',
    UNSUBSCRIBED: '구독 해지',
  });
});

test('F-12 peerLabel 은 표시 이름과 이메일 전체를 보인다', () => {
  expect(peerLabel(KIM)).toBe('김철수 (kim@example.com)');
});

test('FE-10 NFR-04 요청 시각은 KST yyyy-MM-dd HH:mm', () => {
  expect(requestedAtText(makeShareRequest({ requestedAt: REQUESTED }))).toBe('2026-12-01 09:00');
  expect(requestedAtText(makeShareRequest({ requestedAt: '2026-12-01T00:30:00Z' }))).toBe(
    '2026-12-01 09:30',
  );
});

test('FE-11 SCR-13 요청됨은 요청 시각만 보인다', () => {
  const text = receivedTimeText(makeShareRequest({ requestedAt: REQUESTED }));
  expect(text).toContain('2026-12-01 09:00');
  expect(text).not.toMatch(/처리|종료/);
});

test('FE-11 SCR-13 승인·거절·취소는 처리 시각을, 중지·해지는 종료 시각을 더한다', () => {
  for (const status of ['APPROVED', 'REJECTED', 'CANCELLED'] as const) {
    const text = receivedTimeText(
      makeShareRequest({ status, requestedAt: REQUESTED, decidedAt: DECIDED }),
    );
    expect(text, status).toContain('2026-12-01 09:00');
    expect(text, status).toContain('처리 2026-12-02 23:30');
  }
  for (const status of ['STOPPED', 'UNSUBSCRIBED'] as const) {
    const text = receivedTimeText(
      makeShareRequest({ status, requestedAt: REQUESTED, decidedAt: REQUESTED, endedAt: DECIDED }),
    );
    expect(text, status).toContain('종료 2026-12-02 23:30');
  }
});

test('FE-11 SCR-15 승인일은 승인(decidedAt) 날짜이고 없으면 요청 날짜', () => {
  expect(approvedOnText(makeShareRequest({ decidedAt: DECIDED }))).toBe('승인 2026-12-02');
  expect(approvedOnText(makeShareRequest({ requestedAt: REQUESTED, decidedAt: null }))).toBe(
    '승인 2026-12-01',
  );
});
