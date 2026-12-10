import { describe, expect, test } from 'vitest';
import { makeOccurrence, makePage, makeSchedule } from '../../test-support/api-stub';
import { applyCompleted } from './schedule-cache';

const a = makeSchedule({ id: 1, progressStatus: 'IN_PROGRESS' });
const b = makeSchedule({ id: 2 });

describe('applyCompleted', () => {
  test('FE-08 L-09 목록 캐시: 해당 일정의 completed 만 바꾸고 배지(progressStatus)는 건드리지 않는다', () => {
    const data = { pages: [makePage([a, b])], pageParams: [0] };
    const next = applyCompleted(['schedules', 'list', {}], data, 1, true) as typeof data;
    expect(next.pages[0].items[0]).toMatchObject({
      id: 1,
      completed: true,
      progressStatus: 'IN_PROGRESS',
    });
    expect(next.pages[0].items[1]).toEqual(b);
    expect(data.pages[0].items[0].completed).toBe(false); // 원본 불변
  });

  test('FE-07 L-09 상세 캐시: id 가 같을 때만 바꾼다', () => {
    expect(applyCompleted(['schedules', 'detail', 1], a, 1, true)).toMatchObject({
      completed: true,
    });
    expect(applyCompleted(['schedules', 'detail', 1], a, 9, true)).toEqual(a);
  });

  test('FE-09 L-09 회차 캐시: 회차의 일정 completed 만 바꾼다', () => {
    const items = [makeOccurrence({ id: 1 }), makeOccurrence({ id: 2 })];
    const next = applyCompleted(['occurrences', 'range', {}], { items }, 2, true) as {
      items: typeof items;
    };
    expect(next.items[0].schedule.completed).toBe(false);
    expect(next.items[1].schedule.completed).toBe(true);
    expect(next.items[1].startDate).toBe(items[1].startDate);
  });

  test('FE-08 모르는 키는 그대로 돌려준다', () => {
    const data = { x: 1 };
    expect(applyCompleted(['schedules'], data, 1, true)).toBe(data);
    expect(applyCompleted(['categories'], data, 1, true)).toBe(data);
  });
});

describe('applyCompleted 반복 일정', () => {
  test('FE-13 BR-34 L-09 회차 캐시: 같은 일정의 여러 회차가 모두 갱신되고 다른 일정은 그대로', () => {
    const items = [
      makeOccurrence({ id: 1 }, { startDate: '2026-12-01', endDate: '2026-12-01' }),
      makeOccurrence({ id: 1 }, { startDate: '2026-12-02', endDate: '2026-12-02' }),
      makeOccurrence({ id: 1 }, { startDate: '2026-12-03', endDate: '2026-12-03' }),
      makeOccurrence({ id: 2 }),
    ];
    const next = applyCompleted(['occurrences', 'range', {}], { items }, 1, true) as {
      items: typeof items;
    };
    expect(next.items.map((o) => o.schedule.completed)).toEqual([true, true, true, false]);
    expect(next.items.map((o) => o.startDate)).toEqual(items.map((o) => o.startDate));
  });
});
