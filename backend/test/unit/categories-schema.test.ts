import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/lib/errors.ts';
import { parseInput } from '../../src/lib/validation.ts';
import { categoryWriteSchema } from '../../src/modules/categories/categories.schema.ts';

function details(input: unknown) {
  try {
    parseInput(categoryWriteSchema, input);
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    return (e as AppError).details;
  }
  return null;
}

describe('categoryWriteSchema', () => {
  it('BR-47 앞뒤 공백을 제거한 값을 돌려준다', () => {
    expect(parseInput(categoryWriteSchema, { name: '  업무  ' })).toEqual({ name: '업무' });
  });

  it.each(['', '   '])('BR-47 %j 는 BLANK다', (name) => {
    expect(details({ name })).toContainEqual(
      expect.objectContaining({ field: 'name', reason: 'BLANK' }),
    );
  });

  it('BR-47 20 grapheme는 통과하고 21은 TOO_LONG이다', () => {
    const ok = '😀'.repeat(10) + '가'.repeat(10);
    expect(parseInput(categoryWriteSchema, { name: ok }).name).toBe(ok);
    expect(parseInput(categoryWriteSchema, { name: '👨‍👩‍👧' + '가'.repeat(19) }).name).toBeTruthy();
    expect(details({ name: '가'.repeat(21) })).toContainEqual(
      expect.objectContaining({ field: 'name', reason: 'TOO_LONG' }),
    );
  });

  it('BR-47 name 누락은 REQUIRED다', () => {
    expect(details({})).toContainEqual(
      expect.objectContaining({ field: 'name', reason: 'REQUIRED' }),
    );
  });

  it('BR-47 숫자 name은 INVALID_FORMAT이다', () => {
    expect(details({ name: 5 })).toContainEqual(
      expect.objectContaining({ field: 'name', reason: 'INVALID_FORMAT' }),
    );
  });

  it('S-08 추가 필드는 UNKNOWN_FIELD다', () => {
    expect(details({ name: 'a', isDefault: true })).toContainEqual(
      expect.objectContaining({ field: 'isDefault', reason: 'UNKNOWN_FIELD' }),
    );
  });
});
