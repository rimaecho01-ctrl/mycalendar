import { expect, test } from 'vitest';
import { formatLocalDateWithDay } from './kst';
import { formatRecurrence, formatRecurrenceUntil, formatRowPeriod } from './schedule-format';

// 요일은 Date.UTC 기반이라 호스트 시간대와 무관해야 한다(npm run test:tz 두 모드에서도 통과).
test('FE-07 NFR-04 요일 계산: 2026-12-06(일)~12-12(토) 한 주', () => {
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  days.forEach((d, i) => {
    const day = String(6 + i).padStart(2, '0');
    expect(formatLocalDateWithDay(`2026-12-${day}`)).toBe(`2026-12-${day}(${d})`);
  });
});

test('FE-07 NFR-04 요일 계산: 연·월·윤년 경계', () => {
  expect(formatLocalDateWithDay('2026-12-31')).toBe('2026-12-31(목)');
  expect(formatLocalDateWithDay('2027-01-01')).toBe('2027-01-01(금)');
  expect(formatLocalDateWithDay('2028-02-29')).toBe('2028-02-29(화)');
  expect(formatLocalDateWithDay('2026-03-01')).toBe('2026-03-01(일)');
});

test('FE-07 NFR-04 형식이 아닌 날짜는 빈 문자열', () => {
  expect(formatLocalDateWithDay('')).toBe('');
  expect(formatLocalDateWithDay('2026/12/08')).toBe('');
});

const period = (over: Record<string, string | null>) => ({
  startDate: '2026-12-08',
  startTime: '09:00',
  endDate: '2026-12-08',
  endTime: '18:00',
  ...over,
});

test('FE-08 SCR-04 행 기간: 시간 일정은 MM-DD(요일) HH:mm~HH:mm', () => {
  expect(formatRowPeriod(period({}))).toBe('12-08(화) 09:00~18:00');
});

test('FE-08 SCR-04 행 기간: 종일은 MM-DD(요일) 종일', () => {
  expect(
    formatRowPeriod(
      period({ startTime: null, endTime: null, startDate: '2026-12-09', endDate: '2026-12-09' }),
    ),
  ).toBe('12-09(수) 종일');
});

test('FE-13 SCR-04 formatRecurrence: 4개 주기는 ↻ 매일/매주/매월/매년, null 이면 빈 문자열', () => {
  expect(formatRecurrence({ frequency: 'DAILY', until: null })).toBe('↻ 매일');
  expect(formatRecurrence({ frequency: 'WEEKLY', until: null })).toBe('↻ 매주');
  expect(formatRecurrence({ frequency: 'MONTHLY', until: '2026-12-29' })).toBe('↻ 매월');
  expect(formatRecurrence({ frequency: 'YEARLY', until: null })).toBe('↻ 매년');
  expect(formatRecurrence(null)).toBe('');
});

test('FE-13 SCR-08 formatRecurrenceUntil: 종료 YYYY-MM-DD / 무기한', () => {
  expect(formatRecurrenceUntil({ frequency: 'WEEKLY', until: '2026-12-29' })).toBe(
    '종료 2026-12-29',
  );
  expect(formatRecurrenceUntil({ frequency: 'WEEKLY', until: null })).toBe('무기한');
});
