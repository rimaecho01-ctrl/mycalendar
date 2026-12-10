import { describe, expect, it } from 'vitest';
import { compareSchedules } from '../../src/modules/schedules/schedule-sort.ts';

type S = {
  id: number;
  title: string;
  startDate: string;
  startTime: string | null;
  endDate: string;
  endTime: string | null;
};
const s = (
  id: number,
  title: string,
  startDate: string,
  startTime: string | null,
  endDate: string,
  endTime: string | null,
): S => ({ id, title, startDate, startTime, endDate, endTime });
const order = (items: S[], sort: 'start' | 'end', dir: 'asc' | 'desc') =>
  [...items].sort(compareSchedules(sort, dir)).map((i) => i.id);

describe('compareSchedules', () => {
  it('BR-29 sort=start는 시작, 동률이면 종료, 동률이면 제목 순이다', () => {
    const items = [
      s(1, '나', '2999-01-01', '09:00', '2999-01-01', '10:00'),
      s(2, '가', '2999-01-01', '09:00', '2999-01-01', '10:00'),
      s(3, '다', '2999-01-01', '09:00', '2999-01-01', '09:30'),
      s(4, '라', '2999-01-01', '08:00', '2999-01-05', '10:00'),
    ];
    expect(order(items, 'start', 'asc')).toEqual([4, 3, 2, 1]);
  });

  it('BR-29 sort=end는 종료, 동률이면 시작, 동률이면 제목 순이다', () => {
    const items = [
      s(1, '가', '2999-01-01', '09:00', '2999-01-01', '10:00'),
      s(2, '나', '2999-01-01', '08:00', '2999-01-01', '10:00'),
      s(3, '다', '2999-01-01', '08:00', '2999-01-01', '10:00'),
      s(4, '라', '2999-01-01', '07:00', '2999-01-01', '09:00'),
    ];
    expect(order(items, 'end', 'asc')).toEqual([4, 2, 3, 1]);
  });

  it('BR-29 종일 일정은 시작 00:00, 종료는 종료일 다음날 00:00이다', () => {
    const allDay = s(1, '종일', '2999-01-04', null, '2999-01-04', null);
    const timed = s(2, '시간', '2999-01-04', '00:00', '2999-01-04', '12:00');
    const late = s(3, '늦음', '2999-01-04', '20:00', '2999-01-05', '00:00');
    expect(order([allDay, timed, late], 'start', 'asc')).toEqual([2, 1, 3]);
    expect(order([late, allDay, timed], 'end', 'asc')).toEqual([2, 1, 3]);
  });

  it('FR-13 direction=desc는 세 키를 모두 뒤집고 최종 id는 오름차순을 유지한다', () => {
    const items = [
      s(1, '가', '2999-01-01', '09:00', '2999-01-01', '10:00'),
      s(2, '가', '2999-01-01', '09:00', '2999-01-01', '10:00'),
      s(3, '나', '2999-01-01', '09:00', '2999-01-01', '10:00'),
      s(4, '다', '2999-01-02', '09:00', '2999-01-02', '10:00'),
    ];
    expect(order(items, 'start', 'desc')).toEqual([4, 3, 1, 2]);
    expect(order(items, 'start', 'asc')).toEqual([1, 2, 3, 4]);
    expect(order(items, 'end', 'desc')).toEqual([4, 3, 1, 2]);
  });

  it('BR-29 제목은 코드 단위로 비교한다(로케일 무관)', () => {
    const items = [
      s(1, 'b', '2999-01-01', null, '2999-01-01', null),
      s(2, 'B', '2999-01-01', null, '2999-01-01', null),
      s(3, '가', '2999-01-01', null, '2999-01-01', null),
      s(4, 'a', '2999-01-01', null, '2999-01-01', null),
    ];
    expect(order(items, 'start', 'asc')).toEqual([2, 4, 1, 3]);
  });

  it('PA-07 완전 동률이면 id 오름차순이라 입력 순서와 무관하게 같은 결과다', () => {
    const items = [1, 2, 3].map((id) => s(id, '같음', '2999-01-01', null, '2999-01-01', null));
    expect(order([...items].reverse(), 'start', 'asc')).toEqual([1, 2, 3]);
    expect(order([...items].reverse(), 'end', 'desc')).toEqual([1, 2, 3]);
  });
});
