import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/lib/errors.ts';
import { parseInput } from '../../src/lib/validation.ts';
import { occurrencesQuerySchema } from '../../src/modules/schedules/occurrences.schema.ts';

const parse = (q: object) => parseInput(occurrencesQuerySchema, q);
function details(q: object): { field?: string; reason: string }[] {
  try {
    parse(q);
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    expect((e as AppError).code).toBe('VALIDATION_FAILED');
    return (e as AppError).details as { field?: string; reason: string }[];
  }
  throw new Error('검증 오류가 나야 한다');
}
const has = (q: object, field: string, reason: string) =>
  expect(details(q)).toContainEqual(expect.objectContaining({ field, reason }));

describe('occurrencesQuerySchema', () => {
  it('BE-12 rangeStart·rangeEnd가 없으면 각각 REQUIRED다', () => {
    has({}, 'rangeStart', 'REQUIRED');
    has({}, 'rangeEnd', 'REQUIRED');
    has({ rangeStart: '2999-01-01' }, 'rangeEnd', 'REQUIRED');
    has({ rangeEnd: '2999-01-01' }, 'rangeStart', 'REQUIRED');
  });

  it('BE-12 형식이 틀리거나 없는 날짜면 INVALID_FORMAT이다', () => {
    has({ rangeStart: 'abc', rangeEnd: '2999-01-01' }, 'rangeStart', 'INVALID_FORMAT');
    has({ rangeStart: '2999-01-01', rangeEnd: '2999-02-30' }, 'rangeEnd', 'INVALID_FORMAT');
  });

  it('W-03 rangeEnd가 rangeStart보다 빠르면 RANGE_END_BEFORE_START이고 TOO_LARGE는 아니다', () => {
    const q = { rangeStart: '2999-12-31', rangeEnd: '2999-01-01' };
    has(q, 'rangeEnd', 'RANGE_END_BEFORE_START');
    expect(details(q).map((d) => d.reason)).not.toContain('RANGE_TOO_LARGE');
  });

  it('PA-09 포함 일수 62일은 통과하고 63일은 RANGE_TOO_LARGE다', () => {
    expect(parse({ rangeStart: '2999-01-01', rangeEnd: '2999-03-03' })).toMatchObject({
      rangeStart: '2999-01-01',
      rangeEnd: '2999-03-03',
    });
    has({ rangeStart: '2999-01-01', rangeEnd: '2999-03-04' }, 'rangeEnd', 'RANGE_TOO_LARGE');
  });

  it('PA-09 연 경계를 넘는 62일도 같은 기준이다', () => {
    expect(parse({ rangeStart: '2999-12-01', rangeEnd: '3000-01-31' }).rangeEnd).toBe('3000-01-31');
    has({ rangeStart: '2999-12-01', rangeEnd: '3000-02-01' }, 'rangeEnd', 'RANGE_TOO_LARGE');
  });

  it('PA-09 하루 범위는 통과한다', () => {
    expect(parse({ rangeStart: '2999-01-01', rangeEnd: '2999-01-01' }).rangeStart).toBe(
      '2999-01-01',
    );
  });

  it('BE-12 ownerIds·categoryIds는 단일 값을 배열로 바꾸고 형식·중복을 검증한다', () => {
    const r = { rangeStart: '2999-01-01', rangeEnd: '2999-01-02' };
    expect(parse({ ...r, ownerIds: '3', categoryIds: ['4', '5'] })).toMatchObject({
      ownerIds: [3],
      categoryIds: [4, 5],
    });
    has({ ...r, ownerIds: 'abc' }, 'ownerIds', 'INVALID_FORMAT');
    has({ ...r, categoryIds: '1,2' }, 'categoryIds', 'INVALID_FORMAT');
    has({ ...r, ownerIds: ['1', '1'] }, 'ownerIds', 'INVALID_VALUE');
  });

  it.each(['progressStatuses', 'sort', 'direction', 'limit', 'offset'])(
    'S-08 정의되지 않은 쿼리 %s는 UNKNOWN_FIELD다',
    (key) => {
      const d = details({ rangeStart: '2999-01-01', rangeEnd: '2999-01-02', [key]: '1' });
      expect(d).toContainEqual(expect.objectContaining({ reason: 'UNKNOWN_FIELD' }));
    },
  );
});
