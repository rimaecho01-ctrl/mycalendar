import { describe, expect, it } from 'vitest';
import { nowKst, toKstIso, toKstLocal } from '../../src/lib/time.ts';

const sample = new Date('2026-12-08T15:30:45.678Z');

describe('time', () => {
  it('P-06 toKstIso는 +09:00 ISO 8601(초 단위)로 바꾼다', () => {
    const s = toKstIso(sample);
    expect(s).toBe('2026-12-09T00:30:45+09:00');
    expect(s).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/);
  });

  it('P-06 toKstLocal은 KST 날짜·HH:mm을 준다(UTC 자정 경계 넘김)', () => {
    expect(toKstLocal(sample)).toEqual({ date: '2026-12-09', time: '00:30' });
    expect(toKstLocal(new Date('2026-12-31T15:00:00Z'))).toEqual({
      date: '2027-01-01',
      time: '00:00',
    });
  });

  it('P-06 nowKst는 YYYY-MM-DD·HH:mm 형식이다', () => {
    const n = nowKst();
    expect(n.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(n.time).toMatch(/^\d{2}:\d{2}$/);
  });

  it('T-04 결과가 프로세스 TZ(UTC)와 무관하다', () => {
    expect(process.env.TZ).toBe('UTC');
    expect(toKstLocal(new Date('2026-12-09T14:59:00Z'))).toEqual({
      date: '2026-12-09',
      time: '23:59',
    });
    expect(toKstLocal(new Date('2026-12-09T15:00:00Z'))).toEqual({
      date: '2026-12-10',
      time: '00:00',
    });
  });
});
