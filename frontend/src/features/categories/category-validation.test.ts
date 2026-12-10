import { expect, test } from 'vitest';
import { ApiError, NETWORK_ERROR, UNKNOWN_ERROR } from '../../api/api-error';
import {
  CATEGORY_MESSAGES,
  CATEGORY_NAME_MAX,
  addedMessage,
  deletedMessage,
  mapCategoryError,
  validateCategoryName,
} from './category-validation';

const FAMILY = '👨‍👩‍👧';
const existing = [
  { id: 1, name: '기본' },
  { id: 2, name: '업무' },
  { id: 3, name: '개인' },
  { id: 4, name: 'Work' },
];

test('BR-47 문구 상수는 원문과 일치한다', () => {
  expect(CATEGORY_NAME_MAX).toBe(20);
  expect(CATEGORY_MESSAGES.required).toBe('카테고리 이름을 입력해 주세요.');
  expect(CATEGORY_MESSAGES.tooLong).toBe('카테고리 이름은 20자 이하로 입력해 주세요.');
  expect(CATEGORY_MESSAGES.duplicate).toBe('이미 있는 카테고리 이름입니다.');
  expect(CATEGORY_MESSAGES.generic).toBe('일시적인 오류가 발생했습니다.');
  expect(CATEGORY_MESSAGES.gone).toBe('이미 삭제된 카테고리입니다.');
  expect(CATEGORY_MESSAGES.immutable).toBe('기본 카테고리는 이름을 바꾸거나 삭제할 수 없습니다.');
  expect(CATEGORY_MESSAGES.renamed).toBe('카테고리 이름을 변경했습니다.');
  expect(CATEGORY_MESSAGES.previewFailed).toBe(
    '삭제 영향을 확인하지 못했습니다. 다시 시도해 주세요.',
  );
  expect(CATEGORY_MESSAGES.deleteFailed).toBe('삭제하지 못했습니다. 변경된 내용은 없습니다.');
  expect(addedMessage('업무')).toBe("'업무' 카테고리를 추가했습니다.");
  expect(deletedMessage('업무')).toBe("'업무' 카테고리를 삭제했습니다.");
});

test('BR-47 빈 값·공백만(전각 공백 포함)이면 required', () => {
  for (const raw of ['', '   ', '　']) {
    expect(validateCategoryName(raw, existing), JSON.stringify(raw)).toBe(
      CATEGORY_MESSAGES.required,
    );
  }
});

test('BR-47 20자는 통과하고 21자는 tooLong', () => {
  expect(validateCategoryName('가'.repeat(20), existing)).toBeNull();
  expect(validateCategoryName('가'.repeat(21), existing)).toBe(CATEGORY_MESSAGES.tooLong);
});

test('BR-47 앞뒤 공백은 글자 수에 세지 않는다', () => {
  expect(validateCategoryName(` ${'가'.repeat(20)} `, existing)).toBeNull();
});

test('BR-47 글자 수는 그래핌 기준이다', () => {
  expect(validateCategoryName(FAMILY.repeat(20), existing)).toBeNull();
  expect(validateCategoryName(FAMILY.repeat(21), existing)).toBe(CATEGORY_MESSAGES.tooLong);
});

test('BR-07 기존 이름은 공백·대소문자와 무관하게 duplicate', () => {
  expect(validateCategoryName('업무', existing)).toBe(CATEGORY_MESSAGES.duplicate);
  expect(validateCategoryName(' 업무 ', existing)).toBe(CATEGORY_MESSAGES.duplicate);
  expect(validateCategoryName('work', existing)).toBe(CATEGORY_MESSAGES.duplicate);
  expect(validateCategoryName('WORK', existing)).toBe(CATEGORY_MESSAGES.duplicate);
});

test("BR-07 '기본' 은 목록에 있는 행으로 duplicate 판정된다", () => {
  expect(validateCategoryName('기본', existing)).toBe(CATEGORY_MESSAGES.duplicate);
});

test('BR-07 첫 글자만 같은 이름은 허용한다', () => {
  expect(validateCategoryName('업체', existing)).toBeNull();
});

test('BR-07 selfId 와 같은 행은 자기 이름과 같아도 duplicate 가 아니다', () => {
  expect(validateCategoryName('업무', existing, 2)).toBeNull();
  expect(validateCategoryName('work', existing, 4)).toBeNull();
  expect(validateCategoryName('업무', existing, 3)).toBe(CATEGORY_MESSAGES.duplicate);
});

test('BR-07 목록이 비어 있으면 중복 판정을 하지 않는다', () => {
  expect(validateCategoryName('업무', [])).toBeNull();
});

test('BR-47 검사 우선순위는 required, tooLong, duplicate 순이다', () => {
  const longDup = [{ id: 9, name: '가'.repeat(21) }];
  expect(validateCategoryName('가'.repeat(21), longDup)).toBe(CATEGORY_MESSAGES.tooLong);
  expect(validateCategoryName('  ', [{ id: 9, name: '' }])).toBe(CATEGORY_MESSAGES.required);
});

const err = (status: number, code: string, details: { field?: string; reason: string }[] = []) =>
  new ApiError(status, code, 'SERVER-MSG-XYZ', details);

test('BR-07 mapCategoryError 409 CATEGORY_NAME_DUPLICATE 는 field(duplicate)', () => {
  expect(mapCategoryError(err(409, 'CATEGORY_NAME_DUPLICATE'), '신규')).toEqual({
    kind: 'field',
    message: CATEGORY_MESSAGES.duplicate,
  });
});

test('F-04 mapCategoryError 409 DEFAULT_CATEGORY_IMMUTABLE 는 immutable, 404 는 gone', () => {
  expect(mapCategoryError(err(409, 'DEFAULT_CATEGORY_IMMUTABLE'), '')).toEqual({
    kind: 'immutable',
  });
  expect(mapCategoryError(err(404, 'CATEGORY_NOT_FOUND'), '')).toEqual({ kind: 'gone' });
});

test('BR-47 mapCategoryError 400 name 필드 오류는 입력 값 길이로 판정한다', () => {
  const e = err(400, 'VALIDATION_FAILED', [{ field: 'name', reason: 'BLANK' }]);
  expect(mapCategoryError(e, '  ')).toEqual({ kind: 'field', message: CATEGORY_MESSAGES.required });
  expect(mapCategoryError(e, '가'.repeat(21))).toEqual({
    kind: 'field',
    message: CATEGORY_MESSAGES.tooLong,
  });
  expect(mapCategoryError(e, '가나다라마')).toEqual({ kind: 'generic' });
});

test('BR-47 mapCategoryError 400 에 name 필드가 없으면 generic', () => {
  expect(
    mapCategoryError(err(400, 'VALIDATION_FAILED', [{ field: 'other', reason: 'X' }]), ''),
  ).toEqual({ kind: 'generic' });
  expect(mapCategoryError(err(400, 'VALIDATION_FAILED'), '')).toEqual({ kind: 'generic' });
});

test('FE-05 mapCategoryError 그 밖의 오류는 모두 generic', () => {
  for (const e of [
    err(500, 'INTERNAL_ERROR'),
    err(0, NETWORK_ERROR),
    err(500, UNKNOWN_ERROR),
    err(403, 'FORBIDDEN'),
    new Error('x'),
    'text',
    null,
  ]) {
    expect(mapCategoryError(e, '업무')).toEqual({ kind: 'generic' });
  }
});
