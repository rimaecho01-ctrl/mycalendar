import { describe, expect, it } from 'vitest';
import { expandOccurrences } from '../../src/modules/schedules/occurrences.ts';

const p = (
  startDate: string,
  endDate: string,
  startTime: string | null = null,
  endTime: string | null = null,
) => ({
  startDate,
  startTime,
  endDate,
  endTime,
});
const range = { start: '2999-12-01', end: '2999-12-07' };

describe('expandOccurrences', () => {
  it('BR-28 범위가 null이면 일정 기간 한 회차를 그대로 돌려준다', () => {
    const s = p('2999-01-01', '2999-01-02', '09:00', '10:00');
    expect(expandOccurrences(s, null)).toEqual([s]);
  });

  it('BR-28 일정 종료일이 범위 시작일과 같으면 포함한다', () => {
    const s = p('2999-11-30', '2999-12-01');
    expect(expandOccurrences(s, range)).toEqual([s]);
  });

  it('BR-28 일정 시작일이 범위 종료일과 같으면 포함한다', () => {
    const s = p('2999-12-07', '2999-12-08', '23:00', '01:00');
    expect(expandOccurrences(s, range)).toEqual([s]);
  });

  it('BR-28 일정 종료일이 범위 시작일 하루 전이면 제외한다', () => {
    expect(expandOccurrences(p('2999-11-29', '2999-11-30'), range)).toEqual([]);
  });

  it('BR-28 일정 시작일이 범위 종료일 하루 뒤이면 제외한다', () => {
    expect(expandOccurrences(p('2999-12-08', '2999-12-09'), range)).toEqual([]);
  });

  it('BR-28 범위를 완전히 덮는 일정과 범위 안의 일정은 포함한다', () => {
    expect(expandOccurrences(p('2999-11-01', '2999-12-31'), range)).toHaveLength(1);
    expect(expandOccurrences(p('2999-12-03', '2999-12-03'), range)).toHaveLength(1);
  });
});
