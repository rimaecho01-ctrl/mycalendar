import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/lib/errors.ts';
import { parseInput } from '../../src/lib/validation.ts';
import {
  scheduleCreateSchema,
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
const has = (d: unknown, field: string | undefined, reason: string) =>
  expect(d).toContainEqual(expect.objectContaining({ ...(field ? { field } : {}), reason }));

describe('scheduleCreateSchema', () => {
  it('FR-06 제목은 trim하고, 공백만이면 BLANK, 100자 OK, 101자 TOO_LONG이다', () => {
    expect(parseInput(scheduleCreateSchema, { ...base, title: '  회의 ' }).title).toBe('회의');
    has(create({ title: '   ' }), 'title', 'BLANK');
    expect(create({ title: '가'.repeat(100) })).toBeNull();
    has(create({ title: '가'.repeat(101) }), 'title', 'TOO_LONG');
  });

  it('FR-06 title 누락 REQUIRED, 숫자 INVALID_FORMAT이다', () => {
    has(
      details(scheduleCreateSchema, { startDate: base.startDate, endDate: base.endDate }),
      'title',
      'REQUIRED',
    );
    has(create({ title: 5 }), 'title', 'INVALID_FORMAT');
  });

  it('DQ-07 설명은 trim하고 빈 값은 null이며, 2000자 OK, 2001자 TOO_LONG이다', () => {
    expect(parseInput(scheduleCreateSchema, { ...base, description: ' 메모 ' }).description).toBe(
      '메모',
    );
    expect(
      parseInput(scheduleCreateSchema, { ...base, description: '   ' }).description,
    ).toBeNull();
    expect(parseInput(scheduleCreateSchema, { ...base, description: '' }).description).toBeNull();
    expect(create({ description: 'a'.repeat(2000) })).toBeNull();
    has(create({ description: 'a'.repeat(2001) }), 'description', 'TOO_LONG');
  });

  it("FR-06 '2026-02-30'·'2026/12/08' 날짜는 INVALID_FORMAT이다", () => {
    has(create({ startDate: '2026-02-30' }), 'startDate', 'INVALID_FORMAT');
    has(create({ endDate: '2026/12/08' }), 'endDate', 'INVALID_FORMAT');
  });

  it("FR-06 '24:00'·'9:00' 시간은 INVALID_FORMAT이고 '23:59'·null은 통과다", () => {
    has(create({ startTime: '24:00' }), 'startTime', 'INVALID_FORMAT');
    has(create({ endTime: '9:00' }), 'endTime', 'INVALID_FORMAT');
    expect(create({ startTime: '23:59', endTime: null })).toBeNull();
  });

  it("FR-06 categoryId '1'·0·1.5는 400이고 양의 정수·null은 통과다", () => {
    for (const categoryId of ['1', 0, 1.5]) expect(create({ categoryId })).not.toBeNull();
    expect(create({ categoryId: 3 })).toBeNull();
    expect(create({ categoryId: null })).toBeNull();
  });

  it('FR-06 completed 생략 시 false, 비불리언은 400이다', () => {
    expect(parseInput(scheduleCreateSchema, base).completed).toBe(false);
    expect(create({ completed: 'yes' })).not.toBeNull();
  });

  it('S-08 recurrence는 null과 {frequency, until}만 받고 모르는 키는 UNKNOWN_FIELD다 (BE-15로 변경)', () => {
    expect(create({ recurrence: null })).toBeNull();
    expect(create({ recurrence: { frequency: 'DAILY', until: null } })).toBeNull();
    expect(create({ recurrence: { frequency: 'DAILY', until: null, count: 3 } })).toContainEqual(
      expect.objectContaining({
        field: expect.stringMatching(/^recurrence(\.count)?$/),
        reason: 'UNKNOWN_FIELD',
      }),
    );
  });
});

describe('scheduleUpdateSchema', () => {
  it('APQ-17 빈 본문은 field 없는 INVALID_VALUE다', () => {
    const d = update({});
    has(d, undefined, 'INVALID_VALUE');
    expect(d?.[0]).not.toHaveProperty('field');
  });

  it('FR-07 생략한 필드는 출력에 키로 만들어지지 않고 null은 유지된다', () => {
    const out = parseInput(scheduleUpdateSchema, { title: 'x' });
    expect(out).toEqual({ title: 'x' });
    expect('description' in out).toBe(false);
    expect('completed' in out).toBe(false);
    expect(parseInput(scheduleUpdateSchema, { description: null }).description).toBeNull();
  });

  it('FR-07 Update도 제목 BLANK·시간 형식·recurrence를 검증한다', () => {
    has(update({ title: ' ' }), 'title', 'BLANK');
    has(update({ startTime: '25:00' }), 'startTime', 'INVALID_FORMAT');
    has(
      update({ recurrence: { frequency: 'HOURLY', until: null } }),
      'recurrence.frequency',
      'INVALID_VALUE',
    );
  });
});
