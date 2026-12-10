import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import type { ShareRequestStatus } from '../api/types';
import ShareStatusBadge from './ShareStatusBadge';

afterEach(cleanup);

test('FE-10 상태 배지는 6종 모두 글자를 병기하고 data-status 를 가진다', () => {
  const expected: Record<ShareRequestStatus, string> = {
    REQUESTED: '요청됨',
    APPROVED: '승인',
    REJECTED: '거절',
    CANCELLED: '취소',
    STOPPED: '중지',
    UNSUBSCRIBED: '구독 해지',
  };
  for (const [status, label] of Object.entries(expected)) {
    const { container, unmount } = render(
      <ShareStatusBadge status={status as ShareRequestStatus} />,
    );
    expect(screen.getByText(label), status).toBeTruthy();
    expect((container.firstChild as HTMLElement).getAttribute('data-status')).toBe(status);
    unmount();
  }
});

test('L-09 상태 배지는 서버 값을 그대로 보여 주며 알 수 없는 값은 렌더하지 않는다', () => {
  const { container } = render(<ShareStatusBadge status={'X' as ShareRequestStatus} />);
  expect(container.firstChild).toBeNull();
});
