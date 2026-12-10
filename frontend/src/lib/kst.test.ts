import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import {
  formatKstDate,
  formatKstDateTime,
  formatKstTime,
  formatLocalDate,
  formatLocalTime,
  kstToday,
  kstWallClockAsUtc,
  oneHourFrom,
} from './kst';

test('NFR-04 +09:00 시각을 날짜·시간·일시로 표시한다', () => {
  const iso = '2026-12-09T10:05:00+09:00';
  expect(formatKstDate(iso)).toBe('2026-12-09');
  expect(formatKstTime(iso)).toBe('10:05');
  expect(formatKstDateTime(iso)).toBe('2026-12-09 10:05');
});

test('NFR-04 자정 경계에서 날짜가 KST 로 정해진다', () => {
  expect(formatKstDate('2026-12-09T00:00:00+09:00')).toBe('2026-12-09');
  expect(formatKstTime('2026-12-09T00:00:00+09:00')).toBe('00:00');
  expect(formatKstDate('2026-12-08T23:59:59+09:00')).toBe('2026-12-08');
  expect(formatKstTime('2026-12-08T23:59:59+09:00')).toBe('23:59');
  expect(formatKstDateTime('2026-12-09T24:00')).toBe('');
  expect(formatKstTime('2026-12-09T10:05:00.123+09:00')).toBe('10:05');
});

test('NFR-04 Z·다른 오프셋도 KST 로 환산한다', () => {
  expect(formatKstDateTime('2026-12-08T15:30:00Z')).toBe('2026-12-09 00:30');
  expect(formatKstDateTime('2026-12-09T00:00:00-05:00')).toBe('2026-12-09 14:00');
});

test('NFR-04 오프셋 없는 문자열·잘못된 값은 빈 문자열', () => {
  for (const bad of ['', 'abc', '2026-12-09', '2026-12-09T10:05:00', '2026-13-40T10:05:00+09:00']) {
    expect(formatKstDate(bad), bad).toBe('');
    expect(formatKstTime(bad), bad).toBe('');
    expect(formatKstDateTime(bad), bad).toBe('');
  }
});

test('L-09 서버의 KST 로컬 문자열은 그대로 표시한다', () => {
  expect(formatLocalDate('2026-12-09')).toBe('2026-12-09');
  expect(formatLocalTime('00:00')).toBe('00:00');
  for (const bad of ['12/09', '9:5', '']) {
    expect(formatLocalDate(bad), bad).toBe('');
    expect(formatLocalTime(bad), bad).toBe('');
  }
});

test('NFR-04 kstToday 는 KST 달력 날짜다', () => {
  expect(kstToday(new Date('2026-12-09T14:59:59Z'))).toBe('2026-12-09');
  expect(kstToday(new Date('2026-12-09T15:00:00Z'))).toBe('2026-12-10');
  expect(kstToday()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

test('NFR-04 결과는 Intl 기준 KST 와 모든 순간에서 같다', () => {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const start = Date.parse('2026-01-01T00:00:00Z');
  for (let i = 0; i < 3000; i += 1) {
    const d = new Date(start + i * 37 * 60_000);
    const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
    const expected = `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
    expect(formatKstDateTime(d.toISOString()), d.toISOString()).toBe(expected);
  }
});

test('NFR-04 kst.ts 는 호스트 시간대에 의존하는 Date 메서드를 쓰지 않는다', () => {
  const src = readFileSync(new URL('./kst.ts', import.meta.url), 'utf8');
  expect(
    src.match(
      /\.(getHours|getMinutes|getDate|getDay|getMonth|getFullYear|getTimezoneOffset|toLocale\w*String)\(/g,
    ),
  ).toBeNull();
});

test('NFR-04 시간대 재정의가 실제로 적용됐다', () => {
  const tz = process.env.TZ;
  if (!tz) return;
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(tz);
});

test('FE-14 FR-15 kstWallClockAsUtc: UTC 값이 KST 벽시계(2026-12-10 00:30)가 된다', () => {
  const d = kstWallClockAsUtc(new Date('2026-12-09T15:30:00Z'));
  expect(d.toISOString()).toBe('2026-12-10T00:30:00.000Z');
  expect(kstWallClockAsUtc(new Date('2026-12-10T01:00:00+09:00')).toISOString()).toBe(
    '2026-12-10T01:00:00.000Z',
  );
  expect(kstWallClockAsUtc().toISOString()).toMatch(/^\d{4}-\d{2}-\d{2}T/);
});

test('FE-14 FR-15 oneHourFrom: 시작 +1시간, 23:00 이후 시작은 23:59', () => {
  expect(oneHourFrom('08:30')).toEqual({ startTime: '08:30', endTime: '09:30' });
  expect(oneHourFrom('22:00')).toEqual({ startTime: '22:00', endTime: '23:00' });
  expect(oneHourFrom('23:00')).toEqual({ startTime: '23:00', endTime: '23:59' });
  expect(oneHourFrom('23:30')).toEqual({ startTime: '23:30', endTime: '23:59' });
});
