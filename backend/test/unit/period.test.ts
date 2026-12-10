import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMinutes,
  minutesBetween,
  RECURRENCE_MAX_DAYS,
  validateRecurrence,
  type Frequency,
  toEndInstant,
  toStartInstant,
  validatePeriod,
  type Period,
} from '../../src/modules/schedules/period.ts';

const p = (o: Partial<Period>): Period => ({
  startDate: '2026-12-08',
  startTime: null,
  endDate: '2026-12-08',
  endTime: null,
  ...o,
});

describe('period', () => {
  it('BR-08 시작=종료(시간 있음/종일 모두)는 허용된다', () => {
    expect(validatePeriod(p({ startTime: '09:00', endTime: '09:00' }))).toBeNull();
    expect(validatePeriod(p({}))).toBeNull();
  });

  it('BR-08 시작>종료는 PERIOD_END_BEFORE_START(endDate)다', () => {
    const v = { field: 'endDate', reason: 'PERIOD_END_BEFORE_START' };
    expect(validatePeriod(p({ startTime: '10:00', endTime: '09:59' }))).toEqual(v);
    expect(validatePeriod(p({ endDate: '2026-12-07' }))).toEqual(v);
  });

  it('BR-08 종일 시작일 = 종료일 날짜 비교는 00:00 기준이라 통과한다', () => {
    expect(validatePeriod(p({ startDate: '2026-12-08', endDate: '2026-12-09' }))).toBeNull();
  });

  it('BR-09 시간 한쪽만 있으면 TIME_PAIR_REQUIRED(endTime)다', () => {
    const v = { field: 'endTime', reason: 'TIME_PAIR_REQUIRED' };
    expect(validatePeriod(p({ startTime: '09:00' }))).toEqual(v);
    expect(validatePeriod(p({ endTime: '09:00' }))).toEqual(v);
  });

  it('BR-09 시간 짝 위반이 기간 역전보다 먼저 보고된다', () => {
    expect(validatePeriod(p({ startTime: '09:00', endDate: '2026-12-01' }))).toEqual({
      field: 'endTime',
      reason: 'TIME_PAIR_REQUIRED',
    });
  });

  it('BR-11 toStartInstant는 종일이면 T00:00, 시간 있으면 그 시간이다', () => {
    expect(toStartInstant(p({}))).toBe('2026-12-08T00:00');
    expect(toStartInstant(p({ startTime: '09:30', endTime: '10:00' }))).toBe('2026-12-08T09:30');
  });

  it('BR-11 toEndInstant는 시간 있으면 그 시각, 종일이면 종료일 다음 날 00:00이다', () => {
    expect(toEndInstant(p({ startTime: '09:30', endTime: '18:00' }))).toBe('2026-12-08T18:00');
    expect(toEndInstant(p({}))).toBe('2026-12-09T00:00');
  });

  it('BR-11 종일 종료일 12-31의 종료 시점은 다음 해 01-01 00:00이다', () => {
    expect(toEndInstant(p({ startDate: '2026-12-31', endDate: '2026-12-31' }))).toBe(
      '2027-01-01T00:00',
    );
  });

  it('BR-11 addDays는 월말·연말·윤년을 넘긴다', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

const rec = (frequency: Frequency, until: string | null = null) => ({ frequency, until });
const UNTIL = { field: 'recurrence.until', reason: 'RECURRENCE_UNTIL_BEFORE_START' };
const EXCEEDS = { field: 'recurrence.frequency', reason: 'RECURRENCE_PERIOD_EXCEEDS_FREQUENCY' };

describe('validateRecurrence', () => {
  it('BR-46 상한표는 DAILY 1, WEEKLY 7, MONTHLY 28, YEARLY 365일이다', () => {
    expect(RECURRENCE_MAX_DAYS).toEqual({ DAILY: 1, WEEKLY: 7, MONTHLY: 28, YEARLY: 365 });
  });

  it('BR-46 recurrence가 null이면 항상 통과다', () => {
    expect(validateRecurrence(p({ endDate: '2027-12-31' }), null)).toBeNull();
  });

  it('BR-46 매일 종일 1일 허용 / 2일 거부', () => {
    expect(
      validateRecurrence(p({ startDate: '2026-12-01', endDate: '2026-12-01' }), rec('DAILY')),
    ).toBeNull();
    expect(
      validateRecurrence(p({ startDate: '2026-12-01', endDate: '2026-12-02' }), rec('DAILY')),
    ).toEqual(EXCEEDS);
  });

  it('BR-46 매주 종일 12-01~12-07(7일) 허용 / 12-01~12-08(8일) 거부', () => {
    expect(
      validateRecurrence(p({ startDate: '2026-12-01', endDate: '2026-12-07' }), rec('WEEKLY')),
    ).toBeNull();
    expect(
      validateRecurrence(p({ startDate: '2026-12-01', endDate: '2026-12-08' }), rec('WEEKLY')),
    ).toEqual(EXCEEDS);
  });

  it('BR-46 매월 종일 28일 허용 / 29일 거부', () => {
    expect(
      validateRecurrence(p({ startDate: '2026-12-01', endDate: '2026-12-28' }), rec('MONTHLY')),
    ).toBeNull();
    expect(
      validateRecurrence(p({ startDate: '2026-12-01', endDate: '2026-12-29' }), rec('MONTHLY')),
    ).toEqual(EXCEEDS);
  });

  it('BR-46 매년 종일 365일 허용 / 366일 거부', () => {
    expect(
      validateRecurrence(p({ startDate: '2026-12-01', endDate: '2027-11-30' }), rec('YEARLY')),
    ).toBeNull();
    expect(
      validateRecurrence(p({ startDate: '2026-12-01', endDate: '2027-12-01' }), rec('YEARLY')),
    ).toEqual(EXCEEDS);
  });

  it('BR-46 시간 일정은 종료일시-시작일시 기준이다 (매일 12-01 10:00~12-02 10:00 허용, 10:01 거부)', () => {
    const t = { startDate: '2026-12-01', startTime: '10:00', endDate: '2026-12-02' };
    expect(validateRecurrence(p({ ...t, endTime: '10:00' }), rec('DAILY'))).toBeNull();
    expect(validateRecurrence(p({ ...t, endTime: '10:01' }), rec('DAILY'))).toEqual(EXCEEDS);
  });

  it('BR-44 until < startDate는 RECURRENCE_UNTIL_BEFORE_START(recurrence.until)다', () => {
    expect(
      validateRecurrence(
        p({ startDate: '2026-12-01', endDate: '2026-12-01' }),
        rec('DAILY', '2026-11-30'),
      ),
    ).toEqual(UNTIL);
  });

  it('BR-44 until == startDate 허용, until null 허용', () => {
    const s = p({ startDate: '2026-12-01', endDate: '2026-12-01' });
    expect(validateRecurrence(s, rec('DAILY', '2026-12-01'))).toBeNull();
    expect(validateRecurrence(s, rec('DAILY', null))).toBeNull();
  });

  it('BR-44 until 위반이 길이 위반보다 먼저 보고된다', () => {
    const s = p({ startDate: '2026-12-01', endDate: '2026-12-09' });
    expect(validateRecurrence(s, rec('WEEKLY', '2026-11-01'))).toEqual(UNTIL);
  });
});

describe('addMinutes / minutesBetween', () => {
  it('BR-36 addMinutes는 자정·월·연 경계를 넘는다', () => {
    expect(addMinutes('2026-12-08T10:00', 90)).toBe('2026-12-08T11:30');
    expect(addMinutes('2026-12-08T23:30', 60)).toBe('2026-12-09T00:30');
    expect(addMinutes('2026-11-30T23:59', 1)).toBe('2026-12-01T00:00');
    expect(addMinutes('2026-12-31T23:30', 60)).toBe('2027-01-01T00:30');
  });

  it('BR-36 addMinutes는 윤일을 처리한다', () => {
    expect(addMinutes('2028-02-28T23:59', 1)).toBe('2028-02-29T00:00');
    expect(addMinutes('2027-02-28T23:59', 1)).toBe('2027-03-01T00:00');
  });

  it('BR-36 addMinutes는 음수·0을 받고 DST 전환일에도 벽시계 그대로 계산한다', () => {
    expect(addMinutes('2026-12-01T00:00', -1)).toBe('2026-11-30T23:59');
    expect(addMinutes('2026-12-01T10:00', 0)).toBe('2026-12-01T10:00');
    expect(addMinutes('2026-03-08T01:00', 120)).toBe('2026-03-08T03:00');
    expect(addMinutes('2026-11-01T00:30', 120)).toBe('2026-11-01T02:30');
  });

  it('BR-36 minutesBetween은 일·시·분 차이를 분으로 센다 (12-08 10:00 ~ 12-10 11:00 = 2940)', () => {
    expect(minutesBetween('2026-12-08T10:00', '2026-12-10T11:00')).toBe(2940);
    expect(minutesBetween('2026-12-08T10:00', '2026-12-08T10:00')).toBe(0);
    expect(minutesBetween('2026-03-08T00:00', '2026-03-09T00:00')).toBe(1440);
    expect(minutesBetween('2026-12-31T23:00', '2027-01-01T01:00')).toBe(120);
  });
});
