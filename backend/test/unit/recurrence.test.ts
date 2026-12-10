import { describe, expect, it } from 'vitest';
import {
  expandOccurrences,
  lastOccurrence,
  overlapsRange,
  overlapsSeries,
} from '../../src/modules/schedules/recurrence.ts';
import type { Frequency, Period } from '../../src/modules/schedules/period.ts';

type S = Period & { recurrence?: { frequency: Frequency; until: string | null } | null };

/** 종일 반복 일정. */
const allDay = (
  startDate: string,
  frequency: Frequency | null,
  until: string | null = null,
  endDate = startDate,
): S => ({
  startDate,
  startTime: null,
  endDate,
  endTime: null,
  recurrence: frequency ? { frequency, until } : null,
});
const timed = (
  startDate: string,
  startTime: string,
  endDate: string,
  endTime: string,
  frequency: Frequency,
  until: string | null = null,
): S => ({ startDate, startTime, endDate, endTime, recurrence: { frequency, until } });
const range = (start: string, end: string) => ({ start, end });
const starts = (o: Period[]) => o.map((x) => x.startDate);

describe('expandOccurrences 기본 전개', () => {
  it('BR-14 매일 12-01 시작 종료일 없음, 12월 범위 -> 31개 회차', () => {
    const r = expandOccurrences(allDay('2026-12-01', 'DAILY'), range('2026-12-01', '2026-12-31'));
    expect(r).toHaveLength(31);
    expect(r[0]!.startDate).toBe('2026-12-01');
    expect(r[30]!.startDate).toBe('2026-12-31');
  });

  it('BR-14 range null -> 첫 회차 1개', () => {
    const s = allDay('2026-12-01', 'DAILY');
    expect(expandOccurrences(s, null)).toEqual([
      { startDate: '2026-12-01', startTime: null, endDate: '2026-12-01', endTime: null },
    ]);
  });

  it('BR-14 매주 12-01(화) 종료일 없음, 12월 -> 12-01 08 15 22 29', () => {
    const r = expandOccurrences(allDay('2026-12-01', 'WEEKLY'), range('2026-12-01', '2026-12-31'));
    expect(starts(r)).toEqual([
      '2026-12-01',
      '2026-12-08',
      '2026-12-15',
      '2026-12-22',
      '2026-12-29',
    ]);
  });

  it('BR-14 매월 12-15, 12월~다음 해 1월 -> 12-15, 01-15 (연말 경계)', () => {
    const r = expandOccurrences(allDay('2026-12-15', 'MONTHLY'), range('2026-12-01', '2027-01-31'));
    expect(starts(r)).toEqual(['2026-12-15', '2027-01-15']);
  });

  it('BR-14 매년 12-31, 2027년 범위 -> 2027-12-31', () => {
    const r = expandOccurrences(allDay('2026-12-31', 'YEARLY'), range('2027-01-01', '2027-12-31'));
    expect(starts(r)).toEqual(['2027-12-31']);
  });

  it('BR-14 매일 12-31 시작, 연말~연초 범위 -> 12-31, 01-01, 01-02', () => {
    const r = expandOccurrences(allDay('2026-12-31', 'DAILY'), range('2026-12-30', '2027-01-02'));
    expect(starts(r)).toEqual(['2026-12-31', '2027-01-01', '2027-01-02']);
  });

  it('BR-14 시작 훨씬 뒤의 범위(2999-12)도 올바르게 전개한다', () => {
    const daily = expandOccurrences(
      allDay('2026-12-01', 'DAILY'),
      range('2999-12-01', '2999-12-07'),
    );
    expect(starts(daily)).toEqual([
      '2999-12-01',
      '2999-12-02',
      '2999-12-03',
      '2999-12-04',
      '2999-12-05',
      '2999-12-06',
      '2999-12-07',
    ]);
    const yearly = expandOccurrences(
      allDay('2026-12-01', 'YEARLY'),
      range('2999-12-01', '2999-12-07'),
    );
    expect(starts(yearly)).toEqual(['2999-12-01']);
    const monthly = expandOccurrences(
      allDay('2026-12-31', 'MONTHLY'),
      range('2999-02-01', '2999-02-28'),
    );
    expect(starts(monthly)).toEqual(['2999-02-28']);
  });

  it('BR-14 시간 일정은 시간을 유지하고 종일은 null을 유지한다', () => {
    const t = expandOccurrences(
      timed('2026-12-01', '10:00', '2026-12-01', '11:00', 'DAILY'),
      range('2026-12-02', '2026-12-03'),
    );
    expect(t).toEqual([
      { startDate: '2026-12-02', startTime: '10:00', endDate: '2026-12-02', endTime: '11:00' },
      { startDate: '2026-12-03', startTime: '10:00', endDate: '2026-12-03', endTime: '11:00' },
    ]);
    const a = expandOccurrences(allDay('2026-12-01', 'DAILY'), range('2026-12-02', '2026-12-02'));
    expect(a).toEqual([
      { startDate: '2026-12-02', startTime: null, endDate: '2026-12-02', endTime: null },
    ]);
  });

  it('BR-14 여러 날 회차는 기간 길이를 유지한다 (3일짜리 매주)', () => {
    const r = expandOccurrences(
      allDay('2026-12-01', 'WEEKLY', null, '2026-12-03'),
      range('2026-12-08', '2026-12-08'),
    );
    expect(r).toEqual([
      { startDate: '2026-12-08', startTime: null, endDate: '2026-12-10', endTime: null },
    ]);
  });

  it('BR-14 자정을 넘는 시간 회차는 다음 날 종료로 전개한다', () => {
    const r = expandOccurrences(
      timed('2026-12-01', '22:00', '2026-12-02', '02:00', 'DAILY'),
      range('2026-12-03', '2026-12-03'),
    );
    // 12-02 22:00~12-03 02:00 이 범위에 걸치고 12-03 22:00~12-04 02:00 도 시작일이 범위 안
    expect(r).toEqual([
      { startDate: '2026-12-02', startTime: '22:00', endDate: '2026-12-03', endTime: '02:00' },
      { startDate: '2026-12-03', startTime: '22:00', endDate: '2026-12-04', endTime: '02:00' },
    ]);
  });

  it('BR-14 입력의 추가 필드는 결과에 섞이지 않는다', () => {
    const s = { ...allDay('2026-12-01', 'DAILY'), id: 7, title: 'x' };
    const r = expandOccurrences(s, range('2026-12-01', '2026-12-01'));
    expect(Object.keys(r[0]!).sort()).toEqual(['endDate', 'endTime', 'startDate', 'startTime']);
  });
});

describe('expandOccurrences 말일 대체', () => {
  it('BR-16 매월 2027-01-31, 2~4월 -> 02-28, 03-31, 04-30', () => {
    const r = expandOccurrences(allDay('2027-01-31', 'MONTHLY'), range('2027-02-01', '2027-04-30'));
    expect(starts(r)).toEqual(['2027-02-28', '2027-03-31', '2027-04-30']);
  });

  it('BR-16 매월 2028-01-31(윤년), 2월 -> 02-29', () => {
    const r = expandOccurrences(allDay('2028-01-31', 'MONTHLY'), range('2028-02-01', '2028-02-29'));
    expect(starts(r)).toEqual(['2028-02-29']);
  });

  it('BR-16 매월 31일은 1~5월에 말일로 대체되었다가 31일로 돌아온다 (기준일 불변)', () => {
    const r = expandOccurrences(allDay('2027-01-31', 'MONTHLY'), range('2027-01-01', '2027-05-31'));
    expect(starts(r)).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
      '2027-05-31',
    ]);
  });

  it('BR-16 매월 12-31 시작, 12월~3월 -> 12-31, 01-31, 02-28, 03-31', () => {
    const r = expandOccurrences(allDay('2026-12-31', 'MONTHLY'), range('2026-12-01', '2027-03-31'));
    expect(starts(r)).toEqual(['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31']);
  });

  it('BR-16 매월 30일은 2월에만 대체된다', () => {
    const r = expandOccurrences(allDay('2027-01-30', 'MONTHLY'), range('2027-01-01', '2027-03-31'));
    expect(starts(r)).toEqual(['2027-01-30', '2027-02-28', '2027-03-30']);
  });

  it('BR-16 매년 2028-02-29, 2029년 -> 2029-02-28', () => {
    const r = expandOccurrences(allDay('2028-02-29', 'YEARLY'), range('2029-01-01', '2029-12-31'));
    expect(starts(r)).toEqual(['2029-02-28']);
  });

  it('BR-16 매년 2028-02-29, 2032년 -> 02-29로 윤년 복귀', () => {
    const r = expandOccurrences(allDay('2028-02-29', 'YEARLY'), range('2032-01-01', '2032-12-31'));
    expect(starts(r)).toEqual(['2032-02-29']);
  });

  it('BR-16 매년 2028-02-29, 2028~2032 -> 02-29, 02-28, 02-28, 02-28, 02-29', () => {
    const r = expandOccurrences(allDay('2028-02-29', 'YEARLY'), range('2028-01-01', '2032-12-31'));
    expect(starts(r)).toEqual([
      '2028-02-29',
      '2029-02-28',
      '2030-02-28',
      '2031-02-28',
      '2032-02-29',
    ]);
  });

  it('BR-16 매월 31일 3일짜리는 대체일 회차도 길이를 유지한다', () => {
    const r = expandOccurrences(
      allDay('2027-01-31', 'MONTHLY', null, '2027-02-02'),
      range('2027-02-28', '2027-02-28'),
    );
    expect(r).toEqual([
      { startDate: '2027-02-28', startTime: null, endDate: '2027-03-02', endTime: null },
    ]);
  });
});

describe('expandOccurrences 종료일', () => {
  const wk = (until: string | null) => allDay('2026-12-01', 'WEEKLY', until);
  const wide = range('2026-12-01', '2027-01-31');

  it('BR-44 until 당일 시작 회차는 포함한다 (매주 12-01, until 12-29)', () => {
    const r = expandOccurrences(wk('2026-12-29'), wide);
    expect(starts(r).at(-1)).toBe('2026-12-29');
    expect(r).toHaveLength(5);
  });

  it('BR-44 until 하루 전이면 다음 회차를 제외한다 (until 12-28 -> 마지막 12-22)', () => {
    expect(starts(expandOccurrences(wk('2026-12-28'), wide)).at(-1)).toBe('2026-12-22');
  });

  it('BR-44 until이 회차 일자가 아니면 그 이전 마지막 회차까지다 (until 12-30 -> 12-29)', () => {
    expect(starts(expandOccurrences(wk('2026-12-30'), wide)).at(-1)).toBe('2026-12-29');
  });

  it('BR-44 until == startDate면 회차 1개다', () => {
    expect(starts(expandOccurrences(wk('2026-12-01'), wide))).toEqual(['2026-12-01']);
  });

  it('BR-44 range가 until 이후면 빈 배열이다', () => {
    expect(expandOccurrences(wk('2026-12-29'), range('2027-01-01', '2027-01-31'))).toEqual([]);
  });

  it('BR-44 until이 있어도 range가 먼저 끝나면 range까지만이다', () => {
    const r = expandOccurrences(
      allDay('2026-12-01', 'DAILY', '2026-12-31'),
      range('2026-12-01', '2026-12-03'),
    );
    expect(starts(r)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
  });

  it('BR-44 매월 until 2027-02-28(대체일) 당일 회차 포함', () => {
    const r = expandOccurrences(
      allDay('2027-01-31', 'MONTHLY', '2027-02-28'),
      range('2027-01-01', '2027-12-31'),
    );
    expect(starts(r)).toEqual(['2027-01-31', '2027-02-28']);
  });

  it('BR-44 매년 until 해당 연도 당일 포함, 다음 해 제외', () => {
    const r = expandOccurrences(
      allDay('2026-12-01', 'YEARLY', '2028-12-01'),
      range('2026-01-01', '2030-12-31'),
    );
    expect(starts(r)).toEqual(['2026-12-01', '2027-12-01', '2028-12-01']);
  });
});

describe('expandOccurrences 범위 판정', () => {
  it('BR-28 필터 12-01~12-07, 매주 11-25 1일짜리 -> 12-02 회차 포함', () => {
    const r = expandOccurrences(allDay('2026-11-25', 'WEEKLY'), range('2026-12-01', '2026-12-07'));
    expect(r).toHaveLength(1);
    expect(r[0]!.startDate).toBe('2026-12-02');
  });

  it('BR-28 범위 시작 전에 시작해 걸친 다일 회차를 포함한다 (11-30~12-02 매주, 범위 12-01~12-06)', () => {
    const r = expandOccurrences(
      allDay('2026-11-30', 'WEEKLY', null, '2026-12-02'),
      range('2026-12-01', '2026-12-06'),
    );
    expect(r).toEqual([
      { startDate: '2026-11-30', startTime: null, endDate: '2026-12-02', endTime: null },
    ]);
  });

  it('BR-28 걸친 회차와 범위 끝 당일 시작 회차를 함께 포함한다 (범위 12-01~12-07)', () => {
    const r = expandOccurrences(
      allDay('2026-11-30', 'WEEKLY', null, '2026-12-02'),
      range('2026-12-01', '2026-12-07'),
    );
    expect(starts(r)).toEqual(['2026-11-30', '2026-12-07']);
  });

  it('BR-28 회차 종료일이 범위 시작일 하루 전이면 제외한다', () => {
    // 매주 11-25~11-30 6일: 회차 12-02~12-07 은 걸치지만 11-25~11-30 은 범위(12-01~) 밖
    const r = expandOccurrences(
      allDay('2026-11-25', 'WEEKLY', null, '2026-11-30'),
      range('2026-12-01', '2026-12-01'),
    );
    expect(r).toEqual([]);
  });

  it('BR-28 범위 끝 당일 시작 회차는 포함, 다음 날 시작이면 제외한다', () => {
    expect(
      starts(expandOccurrences(allDay('2026-12-01', 'WEEKLY'), range('2026-12-02', '2026-12-08'))),
    ).toEqual(['2026-12-08']);
    expect(
      expandOccurrences(allDay('2026-12-01', 'WEEKLY'), range('2026-12-02', '2026-12-07')),
    ).toEqual([]);
  });

  it('BR-28 범위 시작 당일 시작 회차는 포함한다', () => {
    expect(
      starts(expandOccurrences(allDay('2026-12-01', 'WEEKLY'), range('2026-12-08', '2026-12-08'))),
    ).toEqual(['2026-12-08']);
  });

  it('BR-28 시리즈 시작이 범위 끝 다음 날이면 빈 배열, 범위 앞이면 시작 회차만 첫 회차다', () => {
    expect(
      expandOccurrences(allDay('2026-12-10', 'DAILY'), range('2026-12-01', '2026-12-09')),
    ).toEqual([]);
    expect(
      starts(expandOccurrences(allDay('2026-12-10', 'DAILY'), range('2026-12-01', '2026-12-10'))),
    ).toEqual(['2026-12-10']);
  });

  it('BR-28 recurrence가 null/undefined면 단건 판정과 같다 (겹치면 [first], 아니면 [])', () => {
    const noRec: S = {
      startDate: '2026-12-02',
      startTime: null,
      endDate: '2026-12-03',
      endTime: null,
    };
    const first = {
      startDate: '2026-12-02',
      startTime: null,
      endDate: '2026-12-03',
      endTime: null,
    };
    expect(expandOccurrences(noRec, range('2026-12-03', '2026-12-09'))).toEqual([first]);
    expect(expandOccurrences(noRec, range('2026-12-04', '2026-12-09'))).toEqual([]);
    expect(
      expandOccurrences({ ...noRec, recurrence: null }, range('2026-12-03', '2026-12-09')),
    ).toEqual([first]);
    expect(expandOccurrences({ ...noRec, recurrence: null }, null)).toEqual([first]);
  });
});

describe('expandOccurrences 시간대 독립 (test:tz-ny)', () => {
  it('BR-14 DST 전환일(2026-03-08)을 지나는 매일 전개가 하루도 빠지거나 겹치지 않는다', () => {
    const r = expandOccurrences(
      timed('2026-03-01', '02:30', '2026-03-01', '03:30', 'DAILY'),
      range('2026-03-07', '2026-03-10'),
    );
    expect(starts(r)).toEqual(['2026-03-07', '2026-03-08', '2026-03-09', '2026-03-10']);
    expect(r.every((o) => o.startTime === '02:30' && o.endTime === '03:30')).toBe(true);
  });

  it('BR-14 DST 종료일(2026-11-01)을 지나는 매일·매주 전개가 일정하다', () => {
    const d = expandOccurrences(allDay('2026-10-30', 'DAILY'), range('2026-10-30', '2026-11-03'));
    expect(starts(d)).toEqual([
      '2026-10-30',
      '2026-10-31',
      '2026-11-01',
      '2026-11-02',
      '2026-11-03',
    ]);
    const w = expandOccurrences(allDay('2026-10-25', 'WEEKLY'), range('2026-10-25', '2026-11-15'));
    expect(starts(w)).toEqual(['2026-10-25', '2026-11-01', '2026-11-08', '2026-11-15']);
  });
});

describe('lastOccurrence', () => {
  it('BR-35 until이 없으면 null이다', () => {
    expect(lastOccurrence(allDay('2026-12-01', 'WEEKLY'))).toBeNull();
  });

  it('BR-35 recurrence가 없으면 null이다', () => {
    expect(lastOccurrence(allDay('2026-12-01', null))).toBeNull();
  });

  it('BR-35 매주 12-01 10:00~11:00 until 12-29 -> 12-29 10:00~11:00', () => {
    expect(
      lastOccurrence(timed('2026-12-01', '10:00', '2026-12-01', '11:00', 'WEEKLY', '2026-12-29')),
    ).toEqual({
      startDate: '2026-12-29',
      startTime: '10:00',
      endDate: '2026-12-29',
      endTime: '11:00',
    });
  });

  it('BR-44 until이 회차 일자가 아니면 그 이전 마지막 회차다 (until 12-30 -> 12-29)', () => {
    expect(lastOccurrence(allDay('2026-12-01', 'WEEKLY', '2026-12-30'))!.startDate).toBe(
      '2026-12-29',
    );
  });

  it('BR-44 until == startDate면 첫 회차다', () => {
    expect(lastOccurrence(allDay('2026-12-01', 'DAILY', '2026-12-01'))!.startDate).toBe(
      '2026-12-01',
    );
  });

  it('BR-16 매월 31일 until 2027-02-28 -> 말일 대체 회차 02-28, 종료일은 길이만큼 더한다', () => {
    const l = lastOccurrence(allDay('2027-01-31', 'MONTHLY', '2027-03-01', '2027-02-01'));
    expect(l).toEqual({
      startDate: '2027-02-28',
      startTime: null,
      endDate: '2027-03-01',
      endTime: null,
    });
  });

  it('BR-44 매년 2028-02-29 until 2030-03-01 -> 2030-02-28', () => {
    expect(lastOccurrence(allDay('2028-02-29', 'YEARLY', '2030-03-01'))!.startDate).toBe(
      '2030-02-28',
    );
  });
});

describe('overlapsRange / overlapsSeries', () => {
  it('BR-28 overlapsRange는 양끝 포함이다', () => {
    const p = { startDate: '2026-12-01', startTime: null, endDate: '2026-12-03', endTime: null };
    expect(overlapsRange(p, range('2026-12-03', '2026-12-09'))).toBe(true);
    expect(overlapsRange(p, range('2026-11-20', '2026-12-01'))).toBe(true);
    expect(overlapsRange(p, range('2026-12-04', '2026-12-09'))).toBe(false);
    expect(overlapsRange(p, range('2026-11-20', '2026-11-30'))).toBe(false);
  });

  it('BR-28 overlapsSeries는 어느 회차든 겹치면 true다', () => {
    const s = allDay('2026-11-25', 'WEEKLY');
    expect(overlapsSeries(s, range('2026-12-01', '2026-12-07'))).toBe(true);
    expect(overlapsSeries(s, range('2026-12-03', '2026-12-08'))).toBe(false);
  });

  it('BR-44 overlapsSeries는 until 이후 범위에서 false다', () => {
    const s = allDay('2026-12-01', 'WEEKLY', '2026-12-29');
    expect(overlapsSeries(s, range('2026-12-29', '2026-12-31'))).toBe(true);
    expect(overlapsSeries(s, range('2026-12-30', '2027-12-31'))).toBe(false);
  });

  it('BR-28 overlapsSeries는 recurrence가 없으면 단건 판정이다', () => {
    const s = allDay('2026-12-01', null, null, '2026-12-02');
    expect(overlapsSeries(s, range('2026-12-02', '2026-12-05'))).toBe(true);
    expect(overlapsSeries(s, range('2026-12-03', '2026-12-05'))).toBe(false);
  });

  it('BR-28 overlapsSeries와 expandOccurrences는 같은 결론을 낸다', () => {
    const s = allDay('2027-01-31', 'MONTHLY', '2027-04-30');
    for (const [a, b] of [
      ['2027-02-01', '2027-02-27'],
      ['2027-02-28', '2027-02-28'],
      ['2027-05-01', '2027-06-01'],
      ['2026-12-01', '2027-01-30'],
    ] as const) {
      expect(overlapsSeries(s, range(a, b))).toBe(expandOccurrences(s, range(a, b)).length > 0);
    }
  });
});
