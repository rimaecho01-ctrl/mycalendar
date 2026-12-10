import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigError, loadConfig, parseConfig } from '../../src/config.ts';

const valid = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  JWT_SECRET: 'x'.repeat(32),
  APP_ORIGIN: 'http://localhost:5173',
  PORT: '3000',
};

function keysOf(env: Record<string, string | undefined>): string[] {
  try {
    parseConfig(env);
  } catch (e) {
    expect(e).toBeInstanceOf(ConfigError);
    return (e as ConfigError).keys;
  }
  throw new Error('ConfigError가 던져지지 않음');
}

afterEach(() => vi.restoreAllMocks());

describe('config', () => {
  it('S-01 필수 키가 모두 있으면 Config를 반환한다(port는 number, LOG_LEVEL 없으면 info)', () => {
    expect(parseConfig(valid)).toEqual({
      databaseUrl: valid.DATABASE_URL,
      jwtSecret: valid.JWT_SECRET,
      appOrigin: valid.APP_ORIGIN,
      port: 3000,
      logLevel: 'info',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlWebDays: 7,
      refreshTokenTtlMobileDays: 30,
      healthCheckUrls: [],
      healthCheckTimeoutMs: 3000,
    });
    expect(parseConfig({ ...valid, PORT: '0', LOG_LEVEL: 'debug' })).toMatchObject({
      port: 0,
      logLevel: 'debug',
    });
  });

  it('S-01 빈 env면 DATABASE_URL·JWT_SECRET·APP_ORIGIN·PORT를 모두 담아 ConfigError를 던진다', () => {
    let err: ConfigError | undefined;
    try {
      parseConfig({});
    } catch (e) {
      err = e as ConfigError;
    }
    expect(err).toBeInstanceOf(ConfigError);
    expect(err!.keys).toEqual(['DATABASE_URL', 'JWT_SECRET', 'APP_ORIGIN', 'PORT']);
    expect(err!.message).toBe(
      '필수 환경 변수가 없거나 잘못되었습니다: DATABASE_URL, JWT_SECRET, APP_ORIGIN, PORT',
    );
  });

  it('S-01 빈 문자열·공백뿐인 값은 누락으로 본다', () => {
    expect(keysOf({ DATABASE_URL: '', JWT_SECRET: '   ', APP_ORIGIN: ' ', PORT: '' })).toEqual([
      'DATABASE_URL',
      'JWT_SECRET',
      'APP_ORIGIN',
      'PORT',
    ]);
    expect(keysOf({ ...valid, DATABASE_URL: '  ' })).toEqual(['DATABASE_URL']);
  });

  it('S-01 PORT가 정수가 아니거나 범위 밖(abc, 70000, -1)이면 PORT를 keys에 담는다', () => {
    for (const port of ['abc', '70000', '-1', '1.5']) {
      expect(keysOf({ ...valid, PORT: port })).toEqual(['PORT']);
    }
    expect(parseConfig({ ...valid, PORT: '65535' }).port).toBe(65535);
  });

  it('S-01 JWT_SECRET이 32자 미만이면 거부한다', () => {
    expect(keysOf({ ...valid, JWT_SECRET: 'x'.repeat(31) })).toEqual(['JWT_SECRET']);
  });

  it('S-01 APP_ORIGIN에 끝 슬래시·경로가 있으면 거부한다', () => {
    for (const origin of ['http://localhost:5173/', 'http://localhost:5173/app', 'not a url']) {
      expect(keysOf({ ...valid, APP_ORIGIN: origin })).toEqual(['APP_ORIGIN']);
    }
  });

  it('S-01 LOG_LEVEL이 pino 레벨이 아니면 거부한다', () => {
    expect(keysOf({ ...valid, LOG_LEVEL: 'verbose' })).toEqual(['LOG_LEVEL']);
    for (const level of ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']) {
      expect(parseConfig({ ...valid, LOG_LEVEL: level }).logLevel).toBe(level);
    }
  });

  it('S-01 토큰 TTL·헬스 타임아웃은 선택이며 지정하면 양의 정수로 파싱한다', () => {
    expect(
      parseConfig({
        ...valid,
        ACCESS_TOKEN_TTL_SECONDS: '60',
        REFRESH_TOKEN_TTL_WEB_DAYS: '1',
        REFRESH_TOKEN_TTL_MOBILE_DAYS: '90',
        HEALTH_CHECK_TIMEOUT_MS: '500',
      }),
    ).toMatchObject({
      accessTokenTtlSeconds: 60,
      refreshTokenTtlWebDays: 1,
      refreshTokenTtlMobileDays: 90,
      healthCheckTimeoutMs: 500,
    });
  });

  it('S-01 토큰 TTL·타임아웃이 0·음수·소수·문자·공백 섞임이면 해당 키만 거부한다', () => {
    for (const key of [
      'ACCESS_TOKEN_TTL_SECONDS',
      'REFRESH_TOKEN_TTL_WEB_DAYS',
      'REFRESH_TOKEN_TTL_MOBILE_DAYS',
      'HEALTH_CHECK_TIMEOUT_MS',
    ]) {
      for (const v of ['0', '-1', '1.5', 'abc', '1e3', '99999999999999999999']) {
        expect(keysOf({ ...valid, [key]: v })).toEqual([key]);
      }
    }
  });

  it('S-01 HEALTH_CHECK_URLS는 이름=URL 쉼표 목록으로 파싱하고 없으면 빈 배열이다', () => {
    expect(parseConfig({ ...valid, HEALTH_CHECK_URLS: '  ' }).healthCheckUrls).toEqual([]);
    expect(
      parseConfig({
        ...valid,
        HEALTH_CHECK_URLS: 'pay=https://a.example/ping?x=1, mail_2=http://127.0.0.1:8025/',
      }).healthCheckUrls,
    ).toEqual([
      { name: 'pay', url: 'https://a.example/ping?x=1' },
      { name: 'mail_2', url: 'http://127.0.0.1:8025/' },
    ]);
  });

  it('S-01 HEALTH_CHECK_URLS 형식 오류(이름·URL·스킴·중복·database)는 키만 담아 거부한다', () => {
    for (const v of [
      'noequals',
      '=http://a.example',
      'a b=http://a.example',
      'a=ftp://a.example',
      'a=not-a-url',
      'a=http://a.example,',
      'a=http://a.example,a=http://b.example',
      'database=http://a.example',
    ]) {
      expect(keysOf({ ...valid, HEALTH_CHECK_URLS: v })).toEqual(['HEALTH_CHECK_URLS']);
    }
  });

  it('S-01 loadConfig는 ConfigError면 빠진 키 이름을 stderr에 출력하고 exit(1)한다', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`exit:${code}`);
    }) as never);
    expect(() => loadConfig({ ...valid, JWT_SECRET: undefined })).toThrow('exit:1');
    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(String(errSpy.mock.calls[0][0])).toContain('JWT_SECRET');
  });

  it('S-01 loadConfig는 정상 env면 Config를 반환한다', () => {
    expect(loadConfig(valid).port).toBe(3000);
  });
});
