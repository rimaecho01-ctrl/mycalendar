import { expect, test } from 'vitest';
import { CATEGORIES_KEY } from '../categories/categories-query';
import { APPROVED_OWNERS_KEY, OCCURRENCES_KEY, SCHEDULES_KEY } from '../schedules/schedules-query';
import { ApiError } from '../../api/api-error';
import { logger } from '../../lib/logger';
import { vi } from 'vitest';
import { PENDING_SHARE_REQUESTS_KEY } from './usePendingShareCount';
import {
  SHARE_ACCESS_INVALIDATION_KEYS,
  SHARE_INVALIDATION_KEYS,
  SHARE_REQUESTS_KEY,
  logShareError,
  shareRequestsKey,
} from './shares-query';

test('BR-42 셸 배지 키와 FE-08 소유자 필터 키가 목록 키와 같아 캐시를 공유한다', () => {
  expect(shareRequestsKey('owner', 'REQUESTED')).toEqual([...PENDING_SHARE_REQUESTS_KEY]);
  expect(shareRequestsKey('requester', 'APPROVED')).toEqual([...APPROVED_OWNERS_KEY]);
});

test('FE-10 상태를 생략하면 키에 ALL 이 들어가고 모든 키가 share-requests 접두다', () => {
  expect(shareRequestsKey('requester')).toEqual(['share-requests', 'requester', 'ALL']);
  expect(shareRequestsKey('owner', 'APPROVED').slice(0, 1)).toEqual([...SHARE_REQUESTS_KEY]);
});

test('FE-11 BR-26 접근 권한이 바뀌는 동작은 일정·발생·카테고리 키도 무효화한다', () => {
  expect(SHARE_INVALIDATION_KEYS).toEqual([['share-requests']]);
  expect(SHARE_ACCESS_INVALIDATION_KEYS).toEqual(
    expect.arrayContaining([
      ['share-requests'],
      [...SCHEDULES_KEY],
      [...OCCURRENCES_KEY],
      [...CATEGORIES_KEY],
    ]),
  );
});

test('FE-10 로깅 logShareError 는 ApiError 면 상태·코드만, 아니면 라벨만 남긴다', () => {
  const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
  logShareError('라벨', new ApiError(409, 'SHARE_REQUEST_DUPLICATE', 'SERVER-MSG-XYZ'));
  expect(warn).toHaveBeenLastCalledWith('라벨', 409, 'SHARE_REQUEST_DUPLICATE');
  logShareError('라벨', new Error('kim@example.com'));
  expect(warn).toHaveBeenLastCalledWith('라벨');
  expect(JSON.stringify(warn.mock.calls)).not.toMatch(/SERVER-MSG-XYZ|kim@/);
  warn.mockRestore();
});
