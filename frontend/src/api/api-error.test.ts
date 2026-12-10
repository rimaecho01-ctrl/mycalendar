import { expect, test } from 'vitest';
import { ApiError, isApiError } from './api-error';

test('L-11 ApiError는 status·code·message·details를 가진다', () => {
  const error = new ApiError(409, 'CONFLICT', '충돌', [{ reason: 'X' }]);
  expect(error).toBeInstanceOf(Error);
  expect(error.name).toBe('ApiError');
  expect(error.status).toBe(409);
  expect(error.code).toBe('CONFLICT');
  expect(error.message).toBe('충돌');
  expect(error.details).toEqual([{ reason: 'X' }]);
});

test('L-11 details를 생략하면 빈 배열이다', () => {
  expect(new ApiError(500, 'INTERNAL_ERROR', 'm').details).toEqual([]);
});

test('L-11 isApiError는 ApiError만 통과시키고 code가 있으면 일치할 때만 참이다', () => {
  const error = new ApiError(401, 'REFRESH_TOKEN_INVALID', 'm');
  expect(isApiError(error)).toBe(true);
  expect(isApiError(error, 'REFRESH_TOKEN_INVALID')).toBe(true);
  expect(isApiError(error, 'OTHER')).toBe(false);
  expect(isApiError(new Error('x'))).toBe(false);
  expect(isApiError({ status: 401, code: 'X' })).toBe(false);
  expect(isApiError(null)).toBe(false);
  expect(isApiError(undefined, 'X')).toBe(false);
});

test('L-11 isApiError 로 좁히면 status와 code를 읽을 수 있다', () => {
  const value: unknown = new ApiError(404, 'NOT_FOUND', 'm');
  if (isApiError(value)) {
    expect(value.status).toBe(404);
  } else {
    expect.unreachable();
  }
});
