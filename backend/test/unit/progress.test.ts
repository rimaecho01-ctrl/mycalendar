import { describe, expect, it } from 'vitest';
import { getProgressStatus, type ProgressInput } from '../../src/modules/schedules/progress.ts';

const timed: ProgressInput = {
  startDate: '2026-12-08',
  startTime: '09:00',
  endDate: '2026-12-08',
  endTime: '18:00',
  completed: false,
};
const allDay: ProgressInput = {
  startDate: '2026-12-08',
  startTime: null,
  endDate: '2026-12-08',
  endTime: null,
  completed: false,
};
const at = (date: string, time: string) => ({ date, time });

const weekly = {
  startDate: '2026-12-01',
  startTime: '10:00',
  endDate: '2026-12-01',
  endTime: '11:00',
  completed: false,
  recurrence: { frequency: 'WEEKLY' as const, until: '2026-12-29' },
};
const weeklyAllDay = { ...weekly, startTime: null, endTime: null };
const forever = { ...weekly, recurrence: { frequency: 'WEEKLY' as const, until: null } };

describe('progress 반복 일정', () => {
  it('BR-35 매주 12-01 10:00~11:00 until 12-29: 12-29T10:30 진행 중 / 12-29T11:00 기한 초과', () => {
    expect(getProgressStatus(weekly, at('2026-12-29', '10:30'))).toBe('IN_PROGRESS');
    expect(getProgressStatus(weekly, at('2026-12-29', '11:00'))).toBe('OVERDUE');
  });

  it('BR-35 until 없음 -> 2027-06-01에도 IN_PROGRESS', () => {
    expect(getProgressStatus(forever, at('2027-06-01', '00:00'))).toBe('IN_PROGRESS');
    expect(getProgressStatus(forever, at('2999-12-31', '23:59'))).toBe('IN_PROGRESS');
  });

  it('BR-35 첫 회차 시작 전이면 NOT_STARTED다 (until 있음·없음 모두)', () => {
    expect(getProgressStatus(weekly, at('2026-12-01', '09:59'))).toBe('NOT_STARTED');
    expect(getProgressStatus(forever, at('2026-12-01', '09:59'))).toBe('NOT_STARTED');
    expect(getProgressStatus(forever, at('2026-12-01', '10:00'))).toBe('IN_PROGRESS');
  });

  it('BR-35 회차 사이 공백(12-03)도 시리즈 기준으로 IN_PROGRESS다', () => {
    expect(getProgressStatus(weekly, at('2026-12-03', '12:00'))).toBe('IN_PROGRESS');
    expect(getProgressStatus(weekly, at('2026-12-28', '23:59'))).toBe('IN_PROGRESS');
  });

  it('BR-35 완료된 반복 일정은 언제나 DONE이다', () => {
    const done = { ...weekly, completed: true };
    expect(getProgressStatus(done, at('2026-11-01', '00:00'))).toBe('DONE');
    expect(getProgressStatus(done, at('2027-06-01', '00:00'))).toBe('DONE');
  });

  it('BR-35 until이 회차 일자가 아니면 마지막 회차 종료 기준이다 (until 12-30 -> 12-29 11:00)', () => {
    const s = { ...weekly, recurrence: { frequency: 'WEEKLY' as const, until: '2026-12-30' } };
    expect(getProgressStatus(s, at('2026-12-29', '10:59'))).toBe('IN_PROGRESS');
    expect(getProgressStatus(s, at('2026-12-29', '11:00'))).toBe('OVERDUE');
  });

  it('BR-35 종일 반복은 마지막 회차 다음 날 00:00에 기한 초과다', () => {
    expect(getProgressStatus(weeklyAllDay, at('2026-12-29', '23:59'))).toBe('IN_PROGRESS');
    expect(getProgressStatus(weeklyAllDay, at('2026-12-30', '00:00'))).toBe('OVERDUE');
  });

  it('BR-35 recurrence가 null이면 단건과 같다', () => {
    const s = { ...timed, recurrence: null };
    expect(getProgressStatus(s, at('2026-12-08', '18:00'))).toBe('OVERDUE');
    expect(getProgressStatus(s, at('2026-12-08', '08:59'))).toBe('NOT_STARTED');
  });
});

describe('progress', () => {
  it.each([
    ['08:59', 'NOT_STARTED'],
    ['09:00', 'IN_PROGRESS'],
    ['17:59', 'IN_PROGRESS'],
    ['18:00', 'OVERDUE'],
  ])(
    'BR-11 12-08 09:00~18:00 미완료 일정은 %s에 %s다 (시작 전 08:59, 진행 중 09:00·17:59, 기한 초과 18:00)',
    (time, expected) => {
      expect(getProgressStatus(timed, at('2026-12-08', time))).toBe(expected);
    },
  );

  it('BR-11 12-08 종일 미완료 일정은 12-08 23:59 진행 중, 12-09 00:00 기한 초과 미완료다', () => {
    expect(getProgressStatus(allDay, at('2026-12-07', '23:59'))).toBe('NOT_STARTED');
    expect(getProgressStatus(allDay, at('2026-12-08', '00:00'))).toBe('IN_PROGRESS');
    expect(getProgressStatus(allDay, at('2026-12-08', '23:59'))).toBe('IN_PROGRESS');
    expect(getProgressStatus(allDay, at('2026-12-09', '00:00'))).toBe('OVERDUE');
  });

  it('BR-11 완료된 일정은 시작 전·진행 중·기한 지난 시각 모두 DONE이다', () => {
    for (const s of [timed, allDay]) {
      const done = { ...s, completed: true };
      expect(getProgressStatus(done, at('2026-12-01', '00:00'))).toBe('DONE');
      expect(getProgressStatus(done, at('2026-12-08', '12:00'))).toBe('DONE');
      expect(getProgressStatus(done, at('2030-01-01', '00:00'))).toBe('DONE');
    }
  });

  it('BR-11 여러 날 종일 일정(12-08~12-10)은 12-10 23:59 진행 중, 12-11 00:00 기한 초과다', () => {
    const s = { ...allDay, endDate: '2026-12-10' };
    expect(getProgressStatus(s, at('2026-12-10', '23:59'))).toBe('IN_PROGRESS');
    expect(getProgressStatus(s, at('2026-12-11', '00:00'))).toBe('OVERDUE');
  });

  it('NFR-04 실행 시간대가 설정값과 같다', () => {
    expect(new Date(2026, 11, 8).getTimezoneOffset()).toBe(
      process.env.TZ === 'America/New_York' ? 300 : 0,
    );
  });
});
