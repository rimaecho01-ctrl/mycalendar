import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppError } from '../../src/lib/errors.ts';
import { parseInput } from '../../src/lib/validation.ts';

function detailsOf(schema: z.ZodType, input: unknown) {
  try {
    parseInput(schema, input);
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    return (e as AppError).details;
  }
  throw new Error('AppError가 던져지지 않음');
}

describe('validation', () => {
  it('S-08 통과하면 파싱된 값을 돌려준다', () => {
    const s = z.strictObject({ title: z.string(), n: z.number().optional() });
    expect(parseInput(s, { title: 'a' })).toEqual({ title: 'a' });
  });

  it('S-08 정의되지 않은 필드는 UNKNOWN_FIELD(field=키 이름, 중첩은 a.b)', () => {
    const s = z.strictObject({ a: z.strictObject({ x: z.string() }) });
    expect(detailsOf(s, { a: { x: 'ok', b: 1 }, extra: 1 })).toEqual([
      { field: 'a.b', reason: 'UNKNOWN_FIELD' },
      { field: 'extra', reason: 'UNKNOWN_FIELD' },
    ]);
  });

  it('S-08 없는 필수 필드는 REQUIRED, 입력 전체가 undefined면 field 없는 REQUIRED', () => {
    const s = z.strictObject({ title: z.string() });
    expect(detailsOf(s, {})).toEqual([{ field: 'title', reason: 'REQUIRED' }]);
    expect(detailsOf(s, undefined)).toEqual([{ reason: 'REQUIRED' }]);
  });

  it('S-08 타입이 틀리면 INVALID_FORMAT, 형식(email·regex) 오류도 INVALID_FORMAT', () => {
    const s = z.strictObject({
      n: z.number(),
      mail: z.email(),
      code: z.string().regex(/^\d+$/),
    });
    expect(detailsOf(s, { n: 'x', mail: 'nope', code: 'abc' })).toEqual([
      { field: 'n', reason: 'INVALID_FORMAT' },
      { field: 'mail', reason: 'INVALID_FORMAT' },
      { field: 'code', reason: 'INVALID_FORMAT' },
    ]);
  });

  it('S-08 문자열 길이 초과·미달은 TOO_LONG·TOO_SHORT, 숫자 범위 밖은 INVALID_VALUE', () => {
    const s = z.strictObject({
      long: z.string().max(3),
      short: z.string().min(2),
      num: z.number().max(10),
      small: z.number().min(1),
    });
    expect(detailsOf(s, { long: 'abcd', short: 'a', num: 11, small: 0 })).toEqual([
      { field: 'long', reason: 'TOO_LONG' },
      { field: 'short', reason: 'TOO_SHORT' },
      { field: 'num', reason: 'INVALID_VALUE' },
      { field: 'small', reason: 'INVALID_VALUE' },
    ]);
  });

  it('S-08 배열 길이 초과·미달도 TOO_LONG·TOO_SHORT', () => {
    const s = z.strictObject({ a: z.array(z.string()).min(1), b: z.array(z.string()).max(1) });
    expect(detailsOf(s, { a: [], b: ['x', 'y'] })).toEqual([
      { field: 'a', reason: 'TOO_SHORT' },
      { field: 'b', reason: 'TOO_LONG' },
    ]);
  });

  it('S-08 enum 밖 값은 INVALID_VALUE', () => {
    const s = z.strictObject({ kind: z.enum(['a', 'b']) });
    expect(detailsOf(s, { kind: 'c' })).toEqual([{ field: 'kind', reason: 'INVALID_VALUE' }]);
  });

  it('S-08 refine params.reason(BLANK)을 reason으로 쓴다, 없으면 INVALID_VALUE', () => {
    const s = z.strictObject({
      name: z.string().refine((v) => v.trim() !== '', { params: { reason: 'BLANK' } }),
      other: z.string().refine((v) => v !== 'bad'),
    });
    expect(detailsOf(s, { name: '  ', other: 'bad' })).toEqual([
      { field: 'name', reason: 'BLANK' },
      { field: 'other', reason: 'INVALID_VALUE' },
    ]);
  });

  it('L-11 실패 시 AppError VALIDATION_FAILED(status 400)를 던진다', () => {
    const s = z.strictObject({ title: z.string() });
    try {
      parseInput(s, {});
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(AppError);
      expect((e as AppError).code).toBe('VALIDATION_FAILED');
      expect((e as AppError).status).toBe(400);
    }
  });
});
