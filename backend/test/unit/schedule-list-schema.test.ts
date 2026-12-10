import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/lib/errors.ts';
import { parseInput } from '../../src/lib/validation.ts';
import { scheduleListQuerySchema } from '../../src/modules/schedules/schedules.schema.ts';

const parse = (q: object) => parseInput(scheduleListQuerySchema, q);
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

describe('scheduleListQuerySchema', () => {
  it('BE-11 빈 쿼리는 기본값(sort=start, direction=asc, limit=50, offset=0)이다', () => {
    expect(parse({})).toMatchObject({ sort: 'start', direction: 'asc', limit: 50, offset: 0 });
  });

  it('BE-11 단일 문자열은 배열로, 반복 키 배열은 그대로 숫자 배열이 된다', () => {
    expect(parse({ ownerIds: '3' }).ownerIds).toEqual([3]);
    expect(parse({ ownerIds: ['3', '4'], categoryIds: '7' })).toMatchObject({
      ownerIds: [3, 4],
      categoryIds: [7],
    });
    expect(parse({ progressStatuses: 'DONE' }).progressStatuses).toEqual(['DONE']);
    expect(parse({ limit: '100', offset: '5' })).toMatchObject({ limit: 100, offset: 5 });
  });

  it.each(['ownerIds', 'categoryIds'])(
    'BE-11 %s 원소가 양의 정수 형식이 아니면 INVALID_FORMAT이다',
    (f) => {
      for (const bad of ['abc', '0', '-1', '1.5', '', '1,2', '01'])
        has({ [f]: bad }, f, 'INVALID_FORMAT');
      has({ [f]: ['1', 'x'] }, f, 'INVALID_FORMAT');
    },
  );

  it.each(['ownerIds', 'categoryIds'])('BE-11 %s 중복은 INVALID_VALUE다', (f) => {
    has({ [f]: ['1', '1'] }, f, 'INVALID_VALUE');
  });

  it('BE-11 progressStatuses가 enum 밖이거나 중복이면 INVALID_VALUE다', () => {
    expect(details({ progressStatuses: 'FOO' })).toContainEqual(
      expect.objectContaining({
        field: expect.stringMatching(/^progressStatuses(\.\d+)?$/),
        reason: 'INVALID_VALUE',
      }),
    );
    has({ progressStatuses: ['DONE', 'DONE'] }, 'progressStatuses', 'INVALID_VALUE');
    expect(
      parse({ progressStatuses: ['NOT_STARTED', 'IN_PROGRESS', 'OVERDUE', 'DONE'] })
        .progressStatuses,
    ).toHaveLength(4);
  });

  it('BE-11 rangeStart·rangeEnd 형식·없는 날짜는 INVALID_FORMAT이다', () => {
    has({ rangeStart: 'abc', rangeEnd: '2999-01-01' }, 'rangeStart', 'INVALID_FORMAT');
    has({ rangeStart: '2999-01-01', rangeEnd: '2999-02-30' }, 'rangeEnd', 'INVALID_FORMAT');
  });

  it('W-03 한쪽만 있으면 빠진 쪽 field에 RANGE_INCOMPLETE다', () => {
    has({ rangeStart: '2999-01-01' }, 'rangeEnd', 'RANGE_INCOMPLETE');
    has({ rangeEnd: '2999-01-01' }, 'rangeStart', 'RANGE_INCOMPLETE');
  });

  it('W-03 rangeEnd가 rangeStart보다 빠르면 RANGE_END_BEFORE_START이고 같은 날은 허용한다', () => {
    has({ rangeStart: '2999-01-02', rangeEnd: '2999-01-01' }, 'rangeEnd', 'RANGE_END_BEFORE_START');
    expect(parse({ rangeStart: '2999-01-01', rangeEnd: '2999-01-01' })).toMatchObject({
      rangeStart: '2999-01-01',
      rangeEnd: '2999-01-01',
    });
  });

  it('BE-11 검증 순서는 형식이 먼저이고 형식 오류가 있으면 범위 규칙은 평가하지 않는다', () => {
    const d = details({ rangeStart: 'abc', rangeEnd: '2999-01-01' });
    expect(d).toContainEqual(
      expect.objectContaining({ field: 'rangeStart', reason: 'INVALID_FORMAT' }),
    );
    expect(d.map((x) => x.reason)).not.toContain('RANGE_INCOMPLETE');
    const e = details({ rangeStart: '2999-01-02', rangeEnd: 'abc' });
    expect(e.map((x) => x.reason)).not.toContain('RANGE_END_BEFORE_START');
  });

  it('BE-11 sort·direction이 허용 값이 아니면 INVALID_VALUE다', () => {
    has({ sort: 'title' }, 'sort', 'INVALID_VALUE');
    has({ direction: 'up' }, 'direction', 'INVALID_VALUE');
    expect(parse({ sort: 'end', direction: 'desc' })).toMatchObject({
      sort: 'end',
      direction: 'desc',
    });
  });

  it('PA-07 limit은 정수 1~100이다: 정수 아님 INVALID_FORMAT, 범위 밖 INVALID_VALUE', () => {
    has({ limit: 'abc' }, 'limit', 'INVALID_FORMAT');
    has({ limit: '1.5' }, 'limit', 'INVALID_FORMAT');
    has({ limit: '0' }, 'limit', 'INVALID_VALUE');
    has({ limit: '101' }, 'limit', 'INVALID_VALUE');
    expect(parse({ limit: '1' }).limit).toBe(1);
    expect(parse({ limit: '100' }).limit).toBe(100);
  });

  it('PA-07 offset은 0 이상 정수다', () => {
    has({ offset: 'abc' }, 'offset', 'INVALID_FORMAT');
    has({ offset: '-1' }, 'offset', 'INVALID_VALUE');
    expect(parse({ offset: '0' }).offset).toBe(0);
  });

  it('S-08 알 수 없는 쿼리 키(ownerIds[] 포함)는 UNKNOWN_FIELD다', () => {
    expect(details({ foo: '1' })).toContainEqual(
      expect.objectContaining({ reason: 'UNKNOWN_FIELD' }),
    );
    expect(details({ 'ownerIds[]': '1' })).toContainEqual(
      expect.objectContaining({ reason: 'UNKNOWN_FIELD' }),
    );
  });
});
