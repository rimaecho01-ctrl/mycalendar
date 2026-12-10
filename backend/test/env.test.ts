import { describe, expect, it } from 'vitest';
import { config } from '../src/config.ts';

describe('env', () => {
  it('BE-01 npm test 실행 중 process.env.TZ는 UTC다', () => {
    expect(process.env.TZ).toBe('UTC');
    expect(new Date(0).getTimezoneOffset()).toBe(0);
  });

  it('T-05 테스트 프로세스의 config.databaseUrl은 TEST_DATABASE_URL(mycalendar_test)이다', () => {
    expect(config.databaseUrl.endsWith('/mycalendar_test')).toBe(true);
  });
});
