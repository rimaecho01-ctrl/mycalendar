import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/lib/errors.ts';
import { parseInput } from '../../src/lib/validation.ts';
import {
  scheduleCreateSchema,
  scheduleMoveSchema,
  scheduleUpdateSchema,
} from '../../src/modules/schedules/schedules.schema.ts';

const base = { title: 't', startDate: '2026-12-08', endDate: '2026-12-08' };

function details(schema: Parameters<typeof parseInput>[0], input: unknown) {
  try {
    parseInput(schema, input);
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    return (e as AppError).details;
  }
  return null;
}
const create = (o: object) => details(scheduleCreateSchema, { ...base, ...o });
const update = (o: object) => details(scheduleUpdateSchema, o);
const move = (o: object) =>
  details(scheduleMoveSchema, {
    occurrenceStartDate: '2026-12-08',
    targetStartDate: '2026-12-15',
    ...o,
  });
const has = (d: unknown, field: string, reason: string) =>
  expect(d).toContainEqual(expect.objectContaining({ field, reason }));

describe('recurrence 입력 스키마', () => {
  it('BR-14 등록: recurrence 생략은 null, 4개 주기와 until null·날짜를 받는다', () => {
    expect(parseInput(scheduleCreateSchema, base).recurrence).toBeNull();
    for (const frequency of ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']) {
      expect(create({ recurrence: { frequency, until: null } })).toBeNull();
    }
    expect(create({ recurrence: { frequency: 'DAILY', until: '2026-12-31' } })).toBeNull();
    expect(create({ recurrence: null })).toBeNull();
  });

  it('FR-07 수정: recurrence 생략은 키가 없고 null은 유지된다', () => {
    expect('recurrence' in parseInput(scheduleUpdateSchema, { title: 'x' })).toBe(false);
    expect(parseInput(scheduleUpdateSchema, { recurrence: null }).recurrence).toBeNull();
    expect(update({ recurrence: { frequency: 'WEEKLY', until: null } })).toBeNull();
  });

  it('BR-13 열거 외 주기는 recurrence.frequency INVALID_VALUE다', () => {
    has(
      create({ recurrence: { frequency: 'HOURLY', until: null } }),
      'recurrence.frequency',
      'INVALID_VALUE',
    );
    has(
      create({ recurrence: { frequency: 'daily', until: null } }),
      'recurrence.frequency',
      'INVALID_VALUE',
    );
  });

  it('BR-13 frequency·until 누락은 REQUIRED다', () => {
    // 누락된 열거 값은 REQUIRED 또는 INVALID_VALUE 둘 다 허용한다(계약상 모호)
    expect(create({ recurrence: { until: null } })).toContainEqual(
      expect.objectContaining({
        field: 'recurrence.frequency',
        reason: expect.stringMatching(/^(REQUIRED|INVALID_VALUE)$/),
      }),
    );
    has(create({ recurrence: { frequency: 'DAILY' } }), 'recurrence.until', 'REQUIRED');
  });

  it('BR-44 until 형식 오류·실재하지 않는 날짜는 recurrence.until INVALID_FORMAT이다', () => {
    for (const until of ['2026-02-30', '2026-13-01', '20261231', '2026-1-1']) {
      has(
        create({ recurrence: { frequency: 'DAILY', until } }),
        'recurrence.until',
        'INVALID_FORMAT',
      );
    }
  });

  it('S-08 recurrence 안의 모르는 키(count)는 UNKNOWN_FIELD다', () => {
    expect(create({ recurrence: { frequency: 'DAILY', until: null, count: 3 } })).toContainEqual(
      expect.objectContaining({ reason: 'UNKNOWN_FIELD' }),
    );
  });

  it('BR-13 recurrence가 문자열·배열이면 400이다', () => {
    expect(create({ recurrence: 'DAILY' })).not.toBeNull();
    expect(create({ recurrence: [] })).not.toBeNull();
  });
});

describe('scheduleMoveSchema', () => {
  it('BR-36 필수 2개만으로 통과, targetStartTime은 선택이다', () => {
    expect(move({})).toBeNull();
    expect(move({ targetStartTime: '14:00' })).toBeNull();
  });

  it('BR-36 occurrenceStartDate·targetStartDate 누락은 REQUIRED다', () => {
    has(
      details(scheduleMoveSchema, { targetStartDate: '2026-12-15' }),
      'occurrenceStartDate',
      'REQUIRED',
    );
    has(
      details(scheduleMoveSchema, { occurrenceStartDate: '2026-12-08' }),
      'targetStartDate',
      'REQUIRED',
    );
  });

  it('BR-36 날짜·시간 형식 오류는 INVALID_FORMAT이다', () => {
    has(move({ occurrenceStartDate: '2026-02-30' }), 'occurrenceStartDate', 'INVALID_FORMAT');
    has(move({ targetStartDate: '12/15/2026' }), 'targetStartDate', 'INVALID_FORMAT');
    has(move({ targetStartTime: '24:00' }), 'targetStartTime', 'INVALID_FORMAT');
  });

  it('BR-36 targetStartTime null과 모르는 키는 400이다', () => {
    expect(move({ targetStartTime: null })).not.toBeNull();
    expect(move({ title: 'x' })).toContainEqual(
      expect.objectContaining({ reason: 'UNKNOWN_FIELD' }),
    );
  });
});
