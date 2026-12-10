import { describe, expect, test } from 'vitest';
import { KIM, makeOccurrence } from '../../test-support/api-stub';
import {
  dotsOf,
  groupByDate,
  slotClickTarget,
  toFcEvents,
  toTimeGridEvents,
} from './occurrence-events';

const occ = makeOccurrence;
const get = (grouped: unknown, date: string): unknown[] =>
  ((grouped instanceof Map ? grouped.get(date) : (grouped as Record<string, unknown[]>)[date]) ??
    []) as unknown[];
const titles = (list: unknown[]) => list.map((o) => (o as ReturnType<typeof occ>).schedule.title);

describe('toFcEvents', () => {
  test('FE-09 BR-14 모두 종일 이벤트이고 end 는 종료일 다음 날(배타)', () => {
    const [single, multi] = toFcEvents([
      occ({ id: 1, startDate: '2026-12-08', endDate: '2026-12-08' }),
      occ({
        id: 2,
        startDate: '2026-12-08',
        endDate: '2026-12-10',
        startTime: null,
        endTime: null,
      }),
    ]);
    expect(single).toMatchObject({ allDay: true, start: '2026-12-08', end: '2026-12-09' });
    expect(multi).toMatchObject({ allDay: true, start: '2026-12-08', end: '2026-12-11' });
  });

  test('FE-09 BR-14 월말·연말·윤일 경계의 end', () => {
    const ends = toFcEvents([
      occ({ id: 1, startDate: '2026-12-31', endDate: '2026-12-31' }),
      occ({ id: 2, startDate: '2028-02-28', endDate: '2028-02-28' }),
      occ({ id: 3, startDate: '2026-02-28', endDate: '2026-02-28' }),
    ]).map((e) => e.end);
    expect(ends).toEqual(['2027-01-01', '2028-02-29', '2026-03-01']);
  });

  test('FE-09 BR-14 같은 일정의 회차도 id 가 유일하다(일정 id:시작일)', () => {
    const events = toFcEvents([
      occ({ id: 5 }, { startDate: '2026-12-01', endDate: '2026-12-01' }),
      occ({ id: 5 }, { startDate: '2026-12-08', endDate: '2026-12-08' }),
      occ({ id: 6 }, { startDate: '2026-12-01', endDate: '2026-12-01' }),
    ]);
    expect(events.map((e) => e.id)).toEqual(['5:2026-12-01', '5:2026-12-08', '6:2026-12-01']);
    expect(new Set(events.map((e) => e.id)).size).toBe(3);
  });

  test('FE-09 BR-19 extendedProps 에 일정·회차 시간·서버 순서를 담는다', () => {
    const a = occ({ id: 1, title: 'A', startTime: '09:00', endTime: '10:00' });
    const b = occ({ id: 2, title: 'B', owner: KIM });
    const [ea, eb] = toFcEvents([a, b]);
    expect(ea.extendedProps.schedule).toEqual(a.schedule);
    expect(ea.extendedProps.startTime).toBe('09:00');
    expect(ea.extendedProps.endTime).toBe('10:00');
    expect(eb.extendedProps.schedule.isReadOnly).toBe(true);
    expect(ea.extendedProps.order).toBeLessThan(eb.extendedProps.order);
  });

  test('FE-09 빈 목록은 빈 배열', () => {
    expect(toFcEvents([])).toEqual([]);
  });
});

describe('groupByDate', () => {
  const START = '2026-11-29';
  const END = '2027-01-09';

  test('FE-09 BR-19 여러 날 일정은 걸친 모든 날짜에 들어간다', () => {
    const g = groupByDate(
      [occ({ id: 1, title: '출장', startDate: '2026-12-08', endDate: '2026-12-10' })],
      START,
      END,
    );
    for (const d of ['2026-12-08', '2026-12-09', '2026-12-10'])
      expect(titles(get(g, d)), d).toEqual(['출장']);
    expect(get(g, '2026-12-07')).toEqual([]);
    expect(get(g, '2026-12-11')).toEqual([]);
  });

  test('FE-09 BR-19 범위 밖 날짜는 버린다(앞쪽에서 걸쳐 들어오는 일정 포함)', () => {
    const g = groupByDate(
      [
        occ({ id: 1, title: '앞', startDate: '2026-11-27', endDate: '2026-11-30' }),
        occ({ id: 2, title: '뒤', startDate: '2027-01-08', endDate: '2027-01-12' }),
        occ({ id: 3, title: '밖', startDate: '2027-02-01', endDate: '2027-02-01' }),
      ],
      START,
      END,
    );
    expect(get(g, '2026-11-27')).toEqual([]);
    expect(get(g, '2026-11-28')).toEqual([]);
    expect(titles(get(g, '2026-11-29'))).toEqual(['앞']);
    expect(titles(get(g, '2026-11-30'))).toEqual(['앞']);
    expect(titles(get(g, '2027-01-09'))).toEqual(['뒤']);
    expect(get(g, '2027-01-10')).toEqual([]);
    expect(get(g, '2027-02-01')).toEqual([]);
  });

  test('FE-09 BR-19 같은 날은 서버가 준 순서를 유지한다', () => {
    const g = groupByDate(
      [occ({ id: 3, title: 'C' }), occ({ id: 1, title: 'A' }), occ({ id: 2, title: 'B' })],
      START,
      END,
    );
    expect(titles(get(g, '2026-12-08'))).toEqual(['C', 'A', 'B']);
  });

  test('FE-09 월 경계를 넘는 일정도 연속 날짜로 나뉜다', () => {
    const g = groupByDate(
      [occ({ id: 1, title: '연말', startDate: '2026-12-30', endDate: '2027-01-02' })],
      START,
      END,
    );
    for (const d of ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
      expect(titles(get(g, d)), d).toEqual(['연말']);
  });
});

describe('dotsOf', () => {
  const mine = (id: number) => occ({ id });
  const shared = (id: number) => occ({ id, owner: KIM });

  test('FE-09 NFR-01 내 일정은 mine, 공유는 소유자 id 로 점을 만든다(판정은 isReadOnly)', () => {
    expect(dotsOf([mine(1), shared(2), mine(3)]).dots).toEqual(['mine', KIM.id, 'mine']);
  });

  test('FE-09 NFR-01 3건까지는 점만, 추가 개수는 없다', () => {
    const r = dotsOf([mine(1), mine(2), mine(3)]);
    expect(r.dots.length).toBe(3);
    expect(r.extra ?? 0).toBe(0);
    expect(dotsOf([]).dots).toEqual([]);
    expect(dotsOf([mine(1)]).dots.length).toBe(1);
  });

  test('FE-09 NFR-01 4건 이상이면 점은 3개, 총 개수를 함께 돌려준다', () => {
    const r4 = dotsOf([mine(1), mine(2), mine(3), shared(4)]);
    expect(r4.dots.length).toBe(3);
    expect(r4.extra).toBe(4);
    const r7 = dotsOf(Array.from({ length: 7 }, (_, i) => mine(i + 1)));
    expect(r7.dots.length).toBe(3);
    expect(r7.extra).toBe(7);
  });
});

describe('toTimeGridEvents', () => {
  const on = (d: string, e = d) => ({ startDate: d, endDate: e });

  test('FE-14 FR-15 시간 일정은 allDay:false 이고 start/end 는 KST 벽시계 문자열', () => {
    const [e] = toTimeGridEvents([
      occ({ id: 1, title: '회의', ...on('2026-12-09'), startTime: '10:00', endTime: '11:30' }),
    ]);
    expect(e).toMatchObject({
      id: '1:2026-12-09',
      title: '회의',
      allDay: false,
      start: '2026-12-09T10:00:00',
      end: '2026-12-09T11:30:00',
    });
  });

  test('FE-14 FR-15 종일·여러 날 종일은 allDay:true, end 는 종료일 다음 날', () => {
    const [a, b] = toTimeGridEvents([
      occ({ id: 1, ...on('2026-12-09'), startTime: null, endTime: null }),
      occ({ id: 2, ...on('2026-12-09', '2026-12-11'), startTime: null, endTime: null }),
    ]);
    expect(a).toMatchObject({ allDay: true, start: '2026-12-09', end: '2026-12-10' });
    expect(b).toMatchObject({ allDay: true, start: '2026-12-09', end: '2026-12-12' });
  });

  test('FE-14 FR-15 한쪽 시간만 null 이면 종일로 취급한다', () => {
    const [a, b] = toTimeGridEvents([
      occ({ id: 1, ...on('2026-12-09'), startTime: '09:00', endTime: null }),
      occ({ id: 2, ...on('2026-12-09'), startTime: null, endTime: '09:00' }),
    ]);
    expect(a.allDay).toBe(true);
    expect(b.allDay).toBe(true);
  });

  test('FE-14 SCR-06 여러 날 시간 일정은 시작·종료 문자열을 그대로 둔다', () => {
    const [e] = toTimeGridEvents([
      occ({ id: 1, ...on('2026-12-09', '2026-12-10'), startTime: '22:00', endTime: '02:00' }),
    ]);
    expect(e).toMatchObject({
      allDay: false,
      start: '2026-12-09T22:00:00',
      end: '2026-12-10T02:00:00',
    });
  });

  test('FE-14 BR-14 id 는 회차마다 유일하고 extendedProps 는 월 뷰와 같다', () => {
    const events = toTimeGridEvents([
      occ({ id: 5 }, on('2026-12-08')),
      occ({ id: 5 }, on('2026-12-09')),
      occ({ id: 6 }, on('2026-12-08')),
    ]);
    expect(events.map((e) => e.id)).toEqual(['5:2026-12-08', '5:2026-12-09', '6:2026-12-08']);
    expect(events[0].extendedProps).toMatchObject({ startTime: '09:00', endTime: '18:00' });
    expect(events[0].extendedProps.order).toBeLessThan(events[1].extendedProps.order);
    expect(toTimeGridEvents([])).toEqual([]);
  });
});

describe('slotClickTarget', () => {
  test('FE-14 FR-15 시간 칸은 날짜와 HH:mm, 종일 줄은 날짜만', () => {
    expect(slotClickTarget(new Date(Date.UTC(2026, 11, 9, 8, 30)), false)).toEqual({
      date: '2026-12-09',
      time: '08:30',
    });
    const all = slotClickTarget(new Date(Date.UTC(2026, 11, 9)), true);
    expect(all).toEqual({ date: '2026-12-09' });
    expect(all).not.toHaveProperty('time');
  });
});

describe('주 범위 점 계산', () => {
  test('FE-14 BR-14 BR-19 groupByDate 를 7일 범위로 쓰면 그 주 밖은 버리고 dotsOf 가 점을 만든다', () => {
    const g = groupByDate(
      [
        occ({ id: 1, title: '주 안', startDate: '2026-12-09', endDate: '2026-12-09' }),
        occ({ id: 2, title: '주 밖', startDate: '2026-12-13', endDate: '2026-12-13' }),
        occ({ id: 3, title: '걸침', startDate: '2026-12-11', endDate: '2026-12-14' }),
      ],
      '2026-12-06',
      '2026-12-12',
    );
    expect(titles(get(g, '2026-12-09'))).toEqual(['주 안']);
    expect(get(g, '2026-12-13')).toEqual([]);
    expect(titles(get(g, '2026-12-12'))).toEqual(['걸침']);
    expect(dotsOf(get(g, '2026-12-09') as never).dots).toEqual(['mine']);
  });
});
