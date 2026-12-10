import { describe, expect, test } from 'vitest';
import { ApiError } from '../../api/api-error';
import { makeSchedule } from '../../test-support/api-stub';
import {
  REPEAT_OPTIONS,
  defaultRepeat,
  periodLimitHelp,
  toRecurrence,
} from './schedule-recurrence';
import {
  FIRST_ERROR_ORDER,
  initialCreateValues,
  isDirty,
  mapServerError,
  toCreateInput,
  toUpdateInput,
  validateScheduleForm,
  valuesFromSchedule,
  type ScheduleFormValues,
} from './schedule-form';

const base = (over: Partial<ScheduleFormValues> = {}): ScheduleFormValues => ({
  title: '회의',
  categoryId: 1,
  description: '',
  startDate: '2026-12-10',
  startTime: '10:00',
  endDate: '2026-12-10',
  endTime: '11:00',
  allDay: false,
  completed: false,
  ...defaultRepeat(),
  ...over,
});

const TITLE_EMPTY = '제목을 입력해 주세요.';
const TITLE_LONG = '제목은 100자 이하로 입력해 주세요.';
const DESC_LONG = '설명은 2,000자 이하로 입력해 주세요.';
const ORDER = '종료일시는 시작일시보다 빠를 수 없습니다.';
const TIME_PAIR = '시작시간과 종료시간을 모두 입력하거나, 종일을 선택해 주세요.';
const TIME_FORMAT = '시간은 HH:mm 형식으로 입력해 주세요.';

describe('validateScheduleForm', () => {
  test('FE-06 BR-10 올바른 입력은 오류가 없다', () => {
    expect(validateScheduleForm(base())).toEqual({});
  });

  test('FE-06 BR-10 제목이 비어 있거나 공백뿐이면 제목 문구', () => {
    expect(validateScheduleForm(base({ title: '' })).title).toBe(TITLE_EMPTY);
    expect(validateScheduleForm(base({ title: '   ' })).title).toBe(TITLE_EMPTY);
  });

  test('FE-06 BR-10 제목 100자는 통과, 101자는 100자 문구', () => {
    expect(validateScheduleForm(base({ title: 'a'.repeat(100) })).title).toBeUndefined();
    expect(validateScheduleForm(base({ title: 'a'.repeat(101) })).title).toBe(TITLE_LONG);
  });

  test('FE-06 BR-10 제목 길이는 앞뒤 공백을 뺀 글자(이모지 1자) 기준', () => {
    expect(validateScheduleForm(base({ title: ` ${'a'.repeat(100)} ` })).title).toBeUndefined();
    expect(validateScheduleForm(base({ title: '👨‍👩‍👧'.repeat(100) })).title).toBeUndefined();
    expect(validateScheduleForm(base({ title: '👨‍👩‍👧'.repeat(101) })).title).toBe(TITLE_LONG);
  });

  test('FE-06 BR-47 설명 2000자는 통과, 2001자는 설명 문구', () => {
    expect(
      validateScheduleForm(base({ description: 'a'.repeat(2000) })).description,
    ).toBeUndefined();
    expect(validateScheduleForm(base({ description: 'a'.repeat(2001) })).description).toBe(
      DESC_LONG,
    );
  });

  test('FE-06 BR-08 시작일·종료일이 비면 날짜 문구', () => {
    expect(validateScheduleForm(base({ startDate: '' })).startDate).toBe('시작일을 선택해 주세요.');
    expect(validateScheduleForm(base({ endDate: '' })).endDate).toBe('종료일을 선택해 주세요.');
  });

  test('FE-06 BR-08 종료가 시작보다 빠르면 순서 문구(날짜·같은 날 시간)', () => {
    expect(validateScheduleForm(base({ endDate: '2026-12-09' })).order).toBe(ORDER);
    expect(validateScheduleForm(base({ startTime: '11:00', endTime: '10:59' })).order).toBe(ORDER);
  });

  test('FE-06 BR-08 같은 시각은 허용한다', () => {
    expect(
      validateScheduleForm(base({ startTime: '10:00', endTime: '10:00' })).order,
    ).toBeUndefined();
  });

  test('FE-06 BR-08 다른 날짜면 시간 순서는 비교하지 않는다', () => {
    const v = base({ endDate: '2026-12-11', startTime: '18:00', endTime: '09:00' });
    expect(validateScheduleForm(v).order).toBeUndefined();
  });

  test('FE-06 BR-09 시간 한쪽만 입력하면 시간 문구', () => {
    expect(validateScheduleForm(base({ endTime: '' })).time).toBe(TIME_PAIR);
    expect(validateScheduleForm(base({ startTime: '' })).time).toBe(TIME_PAIR);
  });

  test('FE-06 BR-09 종일이 아닌데 시간이 둘 다 비면 시간 문구', () => {
    expect(validateScheduleForm(base({ startTime: '', endTime: '' })).time).toBe(TIME_PAIR);
  });

  test('FE-06 BR-09 종일이면 시간이 비어 있어도 오류가 없다', () => {
    const v = base({ allDay: true, startTime: '', endTime: '' });
    expect(validateScheduleForm(v)).toEqual({});
  });

  test('FE-06 SCR-07 시간 형식이 틀리면 형식 문구', () => {
    for (const bad of ['9시', '25:00', '10:60', '1000', '10:0']) {
      expect(validateScheduleForm(base({ startTime: bad })).time, bad).toBe(TIME_FORMAT);
    }
    expect(
      validateScheduleForm(base({ startTime: '00:00', endTime: '23:59' })).time,
    ).toBeUndefined();
  });

  test('FE-06 SCR-07 여러 오류가 한꺼번에 나온다', () => {
    const errors = validateScheduleForm(base({ title: '', endDate: '' }));
    expect(Object.keys(errors).sort()).toEqual(['endDate', 'title']);
  });

  test('FE-06 BR-45 지난 날짜·겹치는 기간은 오류가 아니다', () => {
    expect(validateScheduleForm(base({ startDate: '2000-01-01', endDate: '2000-01-02' }))).toEqual(
      {},
    );
  });

  test('FE-06 SCR-07 첫 오류 포커스 순서에 모든 오류 키가 한 번씩 있다', () => {
    expect([...FIRST_ERROR_ORDER].sort()).toEqual(
      [
        'description',
        'endDate',
        'order',
        'repeatPeriod',
        'repeatUntil',
        'startDate',
        'time',
        'title',
      ].sort(),
    );
    expect(FIRST_ERROR_ORDER[0]).toBe('title');
    expect(FIRST_ERROR_ORDER.slice(-2)).toEqual(['repeatPeriod', 'repeatUntil']);
  });
});

describe('initialCreateValues / valuesFromSchedule', () => {
  const now = new Date('2026-12-10T10:20:00+09:00');

  test('FE-06 SCR-07 신규 기본값: 날짜 지정, 다음 정각~+1시간, 종일·완료 꺼짐', () => {
    const v = initialCreateValues('2026-12-15', 1, now);
    expect(v).toMatchObject({
      title: '',
      categoryId: 1,
      description: '',
      startDate: '2026-12-15',
      endDate: '2026-12-15',
      startTime: '11:00',
      endTime: '12:00',
      allDay: false,
      completed: false,
    });
  });

  test('FE-06 SCR-07 날짜가 없으면 KST 오늘', () => {
    const v = initialCreateValues(null, null, now);
    expect(v.startDate).toBe('2026-12-10');
    expect(v.endDate).toBe('2026-12-10');
    expect(v.categoryId).toBeNull();
  });

  test('FE-06 SCR-07 KST 기준: UTC 로는 전날인 시각도 KST 날짜를 쓴다', () => {
    const v = initialCreateValues(null, null, new Date('2026-12-09T16:30:00Z'));
    expect(v.startDate).toBe('2026-12-10');
    expect(v.startTime).toBe('02:00');
    expect(v.endTime).toBe('03:00');
  });

  test('FE-06 SCR-07 늦은 밤에도 시작은 22:00 을 넘지 않는다', () => {
    const late = initialCreateValues(null, null, new Date('2026-12-10T22:30:00+09:00'));
    expect([late.startTime, late.endTime]).toEqual(['22:00', '23:00']);
    const later = initialCreateValues(null, null, new Date('2026-12-10T23:30:00+09:00'));
    expect([later.startTime, later.endTime]).toEqual(['22:00', '23:00']);
    const edge = initialCreateValues(null, null, new Date('2026-12-10T21:30:00+09:00'));
    expect([edge.startTime, edge.endTime]).toEqual(['22:00', '23:00']);
  });

  test('FE-06 SCR-07 수정 폼 값은 일정에서 그대로 옮기고 null 은 빈 값으로', () => {
    const s = makeSchedule({ description: null, startTime: null, endTime: null, completed: true });
    const v = valuesFromSchedule(s);
    expect(v).toMatchObject({
      title: s.title,
      categoryId: 1,
      description: '',
      startDate: s.startDate,
      endDate: s.endDate,
      startTime: '',
      endTime: '',
      allDay: true,
      completed: true,
    });
    const timed = valuesFromSchedule(makeSchedule({ description: '메모' }));
    expect(timed).toMatchObject({
      description: '메모',
      startTime: '09:00',
      endTime: '18:00',
      allDay: false,
    });
  });
});

describe('toCreateInput / toUpdateInput / isDirty', () => {
  test('FE-06 FR-06 등록 입력: 제목 trim, 빈 설명 null, 시간 포함', () => {
    expect(toCreateInput(base({ title: '  회의  ' }))).toEqual({
      title: '회의',
      description: null,
      categoryId: 1,
      startDate: '2026-12-10',
      startTime: '10:00',
      endDate: '2026-12-10',
      endTime: '11:00',
      completed: false,
    });
  });

  test('FE-06 BR-09 종일이면 시간은 null/null 로 보낸다', () => {
    const input = toCreateInput(base({ allDay: true, startTime: '10:00', endTime: '11:00' }));
    expect(input.startTime).toBeNull();
    expect(input.endTime).toBeNull();
  });

  test('FE-06 BR-06 카테고리가 없으면 null, 설명이 있으면 그대로', () => {
    const input = toCreateInput(base({ categoryId: null, description: '메모\n둘째 줄' }));
    expect(input.categoryId).toBeNull();
    expect(input.description).toBe('메모\n둘째 줄');
  });

  test('FE-06 FR-06 수정 입력은 필드 전체이며 단건이면 recurrence:null 을 항상 보낸다', () => {
    const input = toUpdateInput(base({ completed: true }));
    expect(input).toHaveProperty('recurrence', null);
    expect(input).toMatchObject({
      title: '회의',
      categoryId: 1,
      startDate: '2026-12-10',
      endDate: '2026-12-10',
      completed: true,
    });
  });

  test('FE-06 D-06 isDirty 는 값이 하나라도 다르면 true', () => {
    expect(isDirty(base(), base())).toBe(false);
    expect(isDirty(base(), base({ title: '다른' }))).toBe(true);
    expect(isDirty(base(), base({ allDay: true }))).toBe(true);
    expect(isDirty(base(), base({ categoryId: 2 }))).toBe(true);
    expect(isDirty(base(), base({ completed: true }))).toBe(true);
  });

  test('FE-13 SCR-07 isDirty: 반복 값만 바뀌어도 true', () => {
    expect(isDirty(base(), base({ repeat: 'WEEKLY' }))).toBe(true);
    expect(isDirty(base(), base({ repeatEnd: 'UNTIL' }))).toBe(true);
    expect(isDirty(base(), base({ repeatUntil: '2026-12-29' }))).toBe(true);
  });

  test('FE-13 FR-10 toCreateInput: 반복 안 함이면 recurrence 키 없음, 반복 있으면 포함', () => {
    expect(toCreateInput(base())).not.toHaveProperty('recurrence');
    expect(toCreateInput(base({ repeat: 'WEEKLY' }))).toMatchObject({
      recurrence: { frequency: 'WEEKLY', until: null },
    });
    expect(
      toCreateInput(base({ repeat: 'DAILY', repeatEnd: 'UNTIL', repeatUntil: '2026-12-29' })),
    ).toMatchObject({ recurrence: { frequency: 'DAILY', until: '2026-12-29' } });
  });

  test('FE-13 F-07 toUpdateInput: 반복 안 함 → recurrence:null, 반복 → 객체(항상 포함)', () => {
    expect(toUpdateInput(base())).toHaveProperty('recurrence', null);
    expect(toUpdateInput(base({ repeat: 'MONTHLY' }))).toHaveProperty('recurrence', {
      frequency: 'MONTHLY',
      until: null,
    });
    expect(
      toUpdateInput(base({ repeat: 'NONE', repeatEnd: 'UNTIL', repeatUntil: '2026-12-29' })),
    ).toHaveProperty('recurrence', null);
  });
});

describe('반복 검증·값 변환', () => {
  const until = (over: Partial<ScheduleFormValues>) =>
    base({ repeat: 'WEEKLY', repeatEnd: 'UNTIL', ...over });

  test('FE-13 BR-44 종료일 필수: 종료일을 선택하고 비우면 untilRequired', () => {
    expect(validateScheduleForm(until({ repeatUntil: '' })).repeatUntil).toBe(
      '반복 종료일을 선택해 주세요.',
    );
  });

  test('FE-13 BR-44 종료일 < 시작일이면 문구, 같은 날은 통과', () => {
    expect(validateScheduleForm(until({ repeatUntil: '2026-12-09' })).repeatUntil).toBe(
      '반복 종료일은 시작일보다 빠를 수 없습니다.',
    );
    expect(validateScheduleForm(until({ repeatUntil: '2026-12-10' })).repeatUntil).toBeUndefined();
  });

  test('FE-13 BR-44 무기한이면 종료일이 비어도 통과, 반복 안 함이면 종료일을 보지 않는다', () => {
    expect(validateScheduleForm(base({ repeat: 'WEEKLY', repeatEnd: 'NEVER' }))).toEqual({});
    expect(validateScheduleForm(base({ repeat: 'NONE', repeatEnd: 'UNTIL' }))).toEqual({});
  });

  test('FE-13 BR-13 toRecurrence: NONE→null / 매주·무기한 / 매일·종료일', () => {
    expect(toRecurrence(base())).toBeNull();
    expect(toRecurrence(base({ repeat: 'WEEKLY' }))).toEqual({ frequency: 'WEEKLY', until: null });
    expect(toRecurrence(until({ repeat: 'DAILY', repeatUntil: '2026-12-29' }))).toEqual({
      frequency: 'DAILY',
      until: '2026-12-29',
    });
  });

  test('FE-13 BR-44 defaultRepeat 는 반복 안 함·무기한·빈 종료일', () => {
    expect(defaultRepeat()).toEqual({ repeat: 'NONE', repeatEnd: 'NEVER', repeatUntil: '' });
  });

  test('FE-13 SCR-07 valuesFromSchedule: recurrence null / {WEEKLY,null} / {MONTHLY,종료일}', () => {
    expect(valuesFromSchedule(makeSchedule())).toMatchObject(defaultRepeat());
    expect(
      valuesFromSchedule(makeSchedule({ recurrence: { frequency: 'WEEKLY', until: null } })),
    ).toMatchObject({ repeat: 'WEEKLY', repeatEnd: 'NEVER', repeatUntil: '' });
    expect(
      valuesFromSchedule(
        makeSchedule({ recurrence: { frequency: 'MONTHLY', until: '2026-12-29' } }),
      ),
    ).toMatchObject({ repeat: 'MONTHLY', repeatEnd: 'UNTIL', repeatUntil: '2026-12-29' });
  });

  test('FE-13 SCR-07 initialCreateValues 는 반복 안 함으로 시작한다', () => {
    expect(
      initialCreateValues('2026-12-15', 1, new Date('2026-12-10T10:20:00+09:00')),
    ).toMatchObject(defaultRepeat());
  });

  test('FE-14 FR-15 initialCreateValues: time 이 있으면 그 시각부터 +1시간, 종일 꺼짐', () => {
    const now = new Date('2026-12-10T10:20:00+09:00');
    expect(initialCreateValues('2026-12-09', 1, now, '14:00')).toMatchObject({
      startDate: '2026-12-09',
      endDate: '2026-12-09',
      startTime: '14:00',
      endTime: '15:00',
      allDay: false,
    });
    expect(initialCreateValues('2026-12-09', 1, now, '23:30')).toMatchObject({
      startTime: '23:30',
      endTime: '23:59',
    });
  });

  test('FE-13 SCR-07 periodLimitHelp: 4개 주기 문구', () => {
    expect(periodLimitHelp('DAILY')).toBe('기간은 반복 주기보다 길 수 없습니다 (매일 1일 이내)');
    expect(periodLimitHelp('WEEKLY')).toBe('기간은 반복 주기보다 길 수 없습니다 (매주 7일 이내)');
    expect(periodLimitHelp('MONTHLY')).toBe('기간은 반복 주기보다 길 수 없습니다 (매월 28일 이내)');
    expect(periodLimitHelp('YEARLY')).toBe('기간은 반복 주기보다 길 수 없습니다 (매년 365일 이내)');
  });

  test('FE-13 SCR-07 반복 선택지는 반복 안 함·매일·매주·매월·매년 순(횟수 없음, BR-44)', () => {
    expect(REPEAT_OPTIONS.map((o) => o.label)).toEqual([
      '반복 안 함',
      '매일',
      '매주',
      '매월',
      '매년',
    ]);
    expect(REPEAT_OPTIONS.map((o) => o.value)).toEqual([
      'NONE',
      'DAILY',
      'WEEKLY',
      'MONTHLY',
      'YEARLY',
    ]);
  });
});

describe('mapServerError', () => {
  const validation = (details: { field?: string; reason: string }[]) =>
    new ApiError(400, 'VALIDATION_FAILED', 'x', details);

  test('FE-06 SCR-07 TIME_PAIR_REQUIRED 는 시간 필드로', () => {
    const r = mapServerError(validation([{ field: 'startTime', reason: 'TIME_PAIR_REQUIRED' }]));
    expect(r.fields.time).toBe(TIME_PAIR);
    expect(r.banner).toBeNull();
    expect(r.notFound).toBeNull();
  });

  test('FE-06 SCR-07 PERIOD_END_BEFORE_START 는 순서 필드로', () => {
    const r = mapServerError(validation([{ reason: 'PERIOD_END_BEFORE_START' }]));
    expect(r.fields.order).toBe(ORDER);
  });

  test('FE-06 SCR-07 제목·설명 길이/공백 사유는 해당 필드로', () => {
    expect(mapServerError(validation([{ field: 'title', reason: 'TOO_LONG' }])).fields.title).toBe(
      TITLE_LONG,
    );
    expect(mapServerError(validation([{ field: 'title', reason: 'BLANK' }])).fields.title).toBe(
      TITLE_EMPTY,
    );
    expect(mapServerError(validation([{ field: 'title', reason: 'REQUIRED' }])).fields.title).toBe(
      TITLE_EMPTY,
    );
    expect(
      mapServerError(validation([{ field: 'description', reason: 'TOO_LONG' }])).fields.description,
    ).toBe(DESC_LONG);
  });

  test('FE-06 SCR-07 알 수 없는 검증 사유는 배너로', () => {
    const r = mapServerError(validation([{ field: 'foo', reason: 'WEIRD' }]));
    expect(r.fields).toEqual({});
    expect(r.banner).toBe('저장하지 못했습니다. 다시 시도해 주세요.');
  });

  test('FE-06 SCR-07 그 밖의 오류(500·네트워크·일반 Error)는 배너', () => {
    const generic = '저장하지 못했습니다. 다시 시도해 주세요.';
    expect(mapServerError(new ApiError(500, 'INTERNAL_ERROR', 'x')).banner).toBe(generic);
    expect(mapServerError(new Error('boom')).banner).toBe(generic);
    expect(mapServerError('weird').banner).toBe(generic);
  });

  test('FE-06 BR-06 404 CATEGORY_NOT_FOUND 는 카테고리 다시 선택 배너', () => {
    const r = mapServerError(new ApiError(404, 'CATEGORY_NOT_FOUND', 'x'));
    expect(r.banner).toBe('카테고리를 찾을 수 없습니다. 다른 카테고리를 선택해 주세요.');
    expect(r.notFound).toBeNull();
  });

  test('FE-06 W-10 404 SCHEDULE_NOT_FOUND 는 notFound', () => {
    const r = mapServerError(new ApiError(404, 'SCHEDULE_NOT_FOUND', 'x'));
    expect(r.notFound).toBe('schedule');
  });

  test('FE-13 BR-46 RECURRENCE_PERIOD_EXCEEDS_FREQUENCY 는 주기별 문구(repeatPeriod)', () => {
    const e = validation([
      { field: 'recurrence.frequency', reason: 'RECURRENCE_PERIOD_EXCEEDS_FREQUENCY' },
    ]);
    const text = (n: string, d: number) =>
      `일정 기간이 반복 주기보다 깁니다. ${n} 반복은 최대 ${d}일까지 가능합니다.`;
    expect(mapServerError(e, 'WEEKLY').fields.repeatPeriod).toBe(text('매주', 7));
    expect(mapServerError(e, 'DAILY').fields.repeatPeriod).toBe(text('매일', 1));
    expect(mapServerError(e, 'MONTHLY').fields.repeatPeriod).toBe(text('매월', 28));
    expect(mapServerError(e, 'YEARLY').fields.repeatPeriod).toBe(text('매년', 365));
    expect(mapServerError(e, 'WEEKLY').banner).toBeNull();
  });

  test('FE-13 BR-46 반복이 아닌 상태의 같은 reason 은 일반 배너', () => {
    const e = validation([{ reason: 'RECURRENCE_PERIOD_EXCEEDS_FREQUENCY' }]);
    const r = mapServerError(e, 'NONE');
    expect(r.fields).toEqual({});
    expect(r.banner).toBe('저장하지 못했습니다. 다시 시도해 주세요.');
    expect(mapServerError(e).banner).toBe('저장하지 못했습니다. 다시 시도해 주세요.');
  });

  test('FE-13 BR-44 RECURRENCE_UNTIL_BEFORE_START 는 repeatUntil 문구', () => {
    const r = mapServerError(
      validation([{ field: 'recurrence.until', reason: 'RECURRENCE_UNTIL_BEFORE_START' }]),
      'WEEKLY',
    );
    expect(r.fields.repeatUntil).toBe('반복 종료일은 시작일보다 빠를 수 없습니다.');
    expect(r.banner).toBeNull();
  });
});
