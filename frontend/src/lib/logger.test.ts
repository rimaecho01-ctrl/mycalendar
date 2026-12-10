import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { logger } from './logger';

const levels = ['debug', 'info', 'warn', 'error'] as const;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test('N-07 개발에서는 각 수준이 대응하는 console을 접두어와 함께 호출한다', () => {
  vi.stubEnv('DEV', true);
  for (const level of levels) {
    const spy = vi.spyOn(console, level).mockImplementation(() => undefined);
    logger[level]('메시지', { a: 1 }, 2);
    expect(spy).toHaveBeenCalledTimes(1);
    const args = spy.mock.calls[0];
    expect(String(args[0])).toContain('[MyCalendar]');
    expect(String(args[0])).toContain('메시지');
    expect(args).toContainEqual({ a: 1 });
    expect(args).toContain(2);
  }
});

test('N-07 운영에서는 아무것도 출력하지 않는다', () => {
  vi.stubEnv('DEV', false);
  const spies = levels.map((l) => vi.spyOn(console, l).mockImplementation(() => undefined));
  for (const level of levels) logger[level]('메시지', 1);
  for (const spy of spies) expect(spy).not.toHaveBeenCalled();
});

test('N-07 로거 파일 밖의 소스에서 console을 직접 호출하지 않는다', () => {
  const srcDir = new URL('../', import.meta.url);
  const files = readdirSync(srcDir, { recursive: true, encoding: 'utf8' })
    .map((f) => f.replaceAll('\\', '/'))
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && f !== 'lib/logger.ts');
  for (const f of files) {
    expect(readFileSync(new URL(f, srcDir), 'utf8'), f).not.toMatch(/\bconsole\./);
  }
});
