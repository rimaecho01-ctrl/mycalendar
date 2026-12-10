import { expect, test } from 'vitest';
import { ApiError } from '../../api/api-error';
import { mapActionError, mapSendError, SHARE_MESSAGES as M } from './share-errors';

const err = (status: number, code: string, details: { field?: string; reason: string }[] = []) =>
  new ApiError(status, code, 'SERVER-MSG-XYZ', details);
const field = (f: string, reason: string) => err(400, 'VALIDATION_FAILED', [{ field: f, reason }]);

test('FE-10 BR-21 자기 자신 400 은 이메일 필드 오류', () => {
  expect(mapSendError(err(400, 'SHARE_REQUEST_SELF'))).toEqual({
    kind: 'field',
    field: 'email',
    message: '자기 자신에게는 요청할 수 없습니다.',
  });
});

test('FE-10 PQ-08 없는 사용자 404 는 이메일 필드 오류', () => {
  expect(mapSendError(err(404, 'USER_NOT_FOUND'))).toEqual({
    kind: 'field',
    field: 'email',
    message: '해당 사용자를 찾을 수 없습니다.',
  });
});

test('FE-10 BR-22 중복 409 는 duplicate', () => {
  expect(mapSendError(err(409, 'SHARE_REQUEST_DUPLICATE'))).toEqual({ kind: 'duplicate' });
});

test('FE-10 PQ-08 서버 검증 실패는 field·reason 값으로 문구를 고른다', () => {
  const email = (r: string) => mapSendError(field('ownerEmail', r));
  expect(email('REQUIRED')).toMatchObject({
    field: 'email',
    message: '상대 이메일을 입력해 주세요.',
  });
  expect(email('BLANK')).toMatchObject({ field: 'email', message: '상대 이메일을 입력해 주세요.' });
  expect(email('INVALID_FORMAT')).toMatchObject({
    field: 'email',
    message: '올바른 이메일 형식이 아닙니다.',
  });
  const reason = (r: string) => mapSendError(field('reason', r));
  expect(reason('REQUIRED')).toMatchObject({
    field: 'reason',
    message: '요청 사유를 입력해 주세요.',
  });
  expect(reason('BLANK')).toMatchObject({ field: 'reason', message: '요청 사유를 입력해 주세요.' });
  expect(reason('TOO_LONG')).toMatchObject({
    field: 'reason',
    message: '요청 사유는 200자 이하로 입력해 주세요.',
  });
});

test('FE-10 SCR-12 알 수 없는 오류·알 수 없는 필드·ApiError 아님은 generic', () => {
  expect(mapSendError(err(500, 'INTERNAL_ERROR'))).toEqual({ kind: 'generic' });
  expect(mapSendError(field('unknown', 'REQUIRED'))).toEqual({ kind: 'generic' });
  expect(mapSendError(err(400, 'VALIDATION_FAILED'))).toEqual({ kind: 'generic' });
  expect(mapSendError(new TypeError('network'))).toEqual({ kind: 'generic' });
});

test('FE-10 서버 message 문자열은 화면 문구에 쓰지 않는다', () => {
  const all = [
    err(400, 'SHARE_REQUEST_SELF'),
    err(404, 'USER_NOT_FOUND'),
    field('ownerEmail', 'INVALID_FORMAT'),
    field('reason', 'TOO_LONG'),
  ];
  for (const e of all) expect(JSON.stringify(mapSendError(e))).not.toContain('SERVER-MSG-XYZ');
  for (const ctx of ['cancel', 'decide', 'end'] as const)
    expect(
      JSON.stringify(mapActionError(err(409, 'SHARE_REQUEST_ALREADY_PROCESSED'), ctx)),
    ).not.toContain('SERVER-MSG-XYZ');
});

test('FE-10 F-12 취소 409 는 이미 처리된 요청입니다', () => {
  expect(mapActionError(err(409, 'SHARE_REQUEST_ALREADY_PROCESSED'), 'cancel')).toEqual({
    kind: 'processed',
    message: '이미 처리된 요청입니다.',
  });
});

test('FE-11 F-12 승인·거절 409 는 이미 처리되었거나 취소된 요청입니다', () => {
  expect(mapActionError(err(409, 'SHARE_REQUEST_ALREADY_PROCESSED'), 'decide')).toEqual({
    kind: 'processed',
    message: '이미 처리되었거나 취소된 요청입니다.',
  });
});

test('FE-11 SCR-15 중지·해지는 409 와 404 모두 이미 끝난 공유입니다', () => {
  expect(mapActionError(err(409, 'SHARE_REQUEST_ALREADY_PROCESSED'), 'end')).toMatchObject({
    message: '이미 끝난 공유입니다.',
  });
  expect(mapActionError(err(404, 'SHARE_REQUEST_NOT_FOUND'), 'end')).toEqual({
    kind: 'notFound',
    message: '이미 끝난 공유입니다.',
  });
});

test('FE-11 AQ-03 요청을 못 찾으면(404) 일반 실패 문구', () => {
  for (const ctx of ['cancel', 'decide'] as const)
    expect(mapActionError(err(404, 'SHARE_REQUEST_NOT_FOUND'), ctx)).toEqual({
      kind: 'notFound',
      message: '처리하지 못했습니다. 변경된 내용은 없습니다.',
    });
});

test('FE-11 BR-23 승인 중 카테고리 404 는 categoryMissing, 그 밖은 generic', () => {
  expect(mapActionError(err(404, 'CATEGORY_NOT_FOUND'), 'decide')).toEqual({
    kind: 'categoryMissing',
  });
  expect(mapActionError(err(500, 'INTERNAL_ERROR'), 'decide')).toEqual({ kind: 'generic' });
  expect(mapActionError(err(400, 'VALIDATION_FAILED'), 'end')).toEqual({ kind: 'generic' });
  expect(mapActionError(new Error('x'), 'cancel')).toEqual({ kind: 'generic' });
});

test('FE-10 SCR-12 화면 문구 상수', () => {
  expect(M.sent).toBe('공유 요청을 보냈습니다.');
  expect(M.duplicate).toBe('이미 요청했거나 공유 중인 사용자입니다.');
  expect(M.sendFailed).toBe('요청을 보내지 못했습니다. 다시 시도해 주세요.');
  expect(M.cancelled).toBe('요청을 취소했습니다.');
  expect(M.approvedOf('김철수')).toBe('김철수님에게 공유를 승인했습니다.');
  expect(M.rejected).toBe('요청을 거절했습니다.');
  expect(M.stopped).toBe('공유를 중지했습니다.');
  expect(M.unsubscribed).toBe('구독을 해지했습니다.');
});
