import { expect, test } from 'vitest';
import {
  FIRST_ERROR_ORDER,
  REASON_MAX,
  SEND_FORM_MESSAGES as M,
  isSendFormDirty,
  toSendInput,
  validateSendForm,
} from './share-form';

const valid = { email: 'kim@example.com', reason: '함께 보고 싶어요.' };

test('FE-10 BR-20 사유가 비었거나 공백뿐이면 요청 사유 입력 문구', () => {
  expect(validateSendForm({ ...valid, reason: '' }).reason).toBe(M.reasonRequired);
  expect(validateSendForm({ ...valid, reason: ' \n\t ' }).reason).toBe(M.reasonRequired);
  expect(M.reasonRequired).toBe('요청 사유를 입력해 주세요.');
});

test('FE-10 BR-20 사유 200자는 통과하고 201자는 200자 문구', () => {
  expect(REASON_MAX).toBe(200);
  expect(validateSendForm({ ...valid, reason: '가'.repeat(200) })).toEqual({});
  expect(validateSendForm({ ...valid, reason: '가'.repeat(201) }).reason).toBe(M.reasonTooLong);
  expect(M.reasonTooLong).toBe('요청 사유는 200자 이하로 입력해 주세요.');
});

test('FE-10 BR-20 이모지·결합 문자는 1자로 센다', () => {
  for (const unit of ['👨‍👩‍👧', '🇰🇷', '😀', '각', 'é']) {
    expect(validateSendForm({ ...valid, reason: unit.repeat(200) }).reason, unit).toBeUndefined();
    expect(validateSendForm({ ...valid, reason: unit.repeat(201) }).reason, unit).toBe(
      M.reasonTooLong,
    );
  }
});

test('FE-10 BR-20 앞뒤 공백은 글자 수에 넣지 않는다', () => {
  expect(validateSendForm({ ...valid, reason: ` ${'가'.repeat(200)} ` })).toEqual({});
});

test('FE-10 PQ-08 이메일이 비면 입력 문구, 형식이 틀리면 형식 문구', () => {
  expect(validateSendForm({ ...valid, email: '' }).email).toBe('상대 이메일을 입력해 주세요.');
  expect(validateSendForm({ ...valid, email: '   ' }).email).toBe(M.emailRequired);
  for (const bad of ['abc', 'a@b', 'a b@c.com'])
    expect(validateSendForm({ ...valid, email: bad }).email, bad).toBe(
      '올바른 이메일 형식이 아닙니다.',
    );
});

test('FE-10 F-08 이메일은 공백 제거·소문자로 검사하고 보내며 사유는 trim 한다', () => {
  expect(validateSendForm({ ...valid, email: ' Kim@Example.COM ' })).toEqual({});
  expect(toSendInput({ email: ' Kim@Example.COM ', reason: '  사유  ' })).toEqual({
    ownerEmail: 'kim@example.com',
    reason: '사유',
  });
});

test('FE-10 SCR-12 오류가 둘 다 있으면 이메일이 먼저다', () => {
  expect(FIRST_ERROR_ORDER).toEqual(['email', 'reason']);
  expect(Object.keys(validateSendForm({ email: '', reason: '' }))).toEqual(
    expect.arrayContaining(['email', 'reason']),
  );
});

test('FE-10 D-06 공백만 있는 입력은 작성 중이 아니다', () => {
  expect(isSendFormDirty({ email: '  ', reason: ' ' })).toBe(false);
  expect(isSendFormDirty({ email: 'a', reason: '' })).toBe(true);
  expect(isSendFormDirty({ email: '', reason: '사유' })).toBe(true);
});
