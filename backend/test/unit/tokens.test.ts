import { decodeJwt, decodeProtectedHeader, SignJWT } from 'jose';
import { describe, expect, it, vi } from 'vitest';
import { config } from '../../src/config.ts';
import {
  generateRefreshToken,
  hashRefreshToken,
  isWithinReuseGrace,
  issueAccessToken,
  refreshExpiresAt,
  verifyAccessToken,
} from '../../src/modules/auth/tokens.ts';

const key = new TextEncoder().encode(config.jwtSecret);

describe('tokens', () => {
  it('PRD 5.1 액세스 토큰은 HS256이고 클레임이 sub·iat·exp뿐이며 exp-iat=900', async () => {
    const token = await issueAccessToken(42, new Date('2026-01-01T00:00:00Z'));
    expect(decodeProtectedHeader(token).alg).toBe('HS256');
    const claims = decodeJwt(token);
    expect(Object.keys(claims).sort()).toEqual(['exp', 'iat', 'sub']);
    expect(claims.sub).toBe('42');
    expect(claims.exp! - claims.iat!).toBe(900);
  });

  it('PRD 5.1 verifyAccessToken은 899초 뒤 유효, 901초 뒤 null', async () => {
    const iat = new Date('2026-01-01T00:00:00Z');
    const token = await issueAccessToken(7, iat);
    expect(await verifyAccessToken(token, new Date(iat.getTime() + 899_000))).toBe(7);
    expect(await verifyAccessToken(token, new Date(iat.getTime() + 901_000))).toBeNull();
  });

  it('S-05 다른 키·alg none·sub 비정수·쓰레기 문자열은 null', async () => {
    const now = new Date();
    const sign = (secret: Uint8Array, sub: string) =>
      new SignJWT({})
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(sub)
        .setIssuedAt()
        .setExpirationTime('15m')
        .sign(secret);
    const wrongKey = await sign(
      new TextEncoder().encode('wrong-secret-wrong-secret-wrong-secret!'),
      '1',
    );
    expect(await verifyAccessToken(wrongKey, now)).toBeNull();

    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const iat = Math.floor(now.getTime() / 1000);
    const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: '1', iat, exp: iat + 900 })}.`;
    expect(await verifyAccessToken(none, now)).toBeNull();

    for (const sub of ['abc', '-1', '0', '1.5', '']) {
      expect(await verifyAccessToken(await sign(key, sub), now)).toBeNull();
    }
    expect(await verifyAccessToken('not-a-jwt', now)).toBeNull();
    expect(await verifyAccessToken('', now)).toBeNull();
  });

  it('S-05 generateRefreshToken은 43자 base64url이고 매번 다르다', () => {
    const a = generateRefreshToken();
    const b = generateRefreshToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
  });

  it('S-05 hashRefreshToken은 SHA-256 hex 64자이고 결정적이다', () => {
    const h = hashRefreshToken('abc');
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(hashRefreshToken('abc')).toBe(h);
    expect(hashRefreshToken('abd')).not.toBe(h);
  });

  it('NFR-10 refreshExpiresAt WEB 7일·MOBILE 30일', () => {
    const now = new Date('2026-01-01T00:00:00Z');
    expect(refreshExpiresAt('WEB', now).getTime() - now.getTime()).toBe(7 * 86_400_000);
    expect(refreshExpiresAt('MOBILE', now).getTime() - now.getTime()).toBe(30 * 86_400_000);
  });

  it('AQ-01 isWithinReuseGrace 10000ms는 true, 10001ms는 false', () => {
    const t = new Date('2026-01-01T00:00:00Z');
    expect(isWithinReuseGrace(t, new Date(t.getTime() + 10_000))).toBe(true);
    expect(isWithinReuseGrace(t, new Date(t.getTime() + 10_001))).toBe(false);
  });
});

describe('토큰 TTL 환경 변수', () => {
  const env = {
    ACCESS_TOKEN_TTL_SECONDS: '60',
    REFRESH_TOKEN_TTL_WEB_DAYS: '1',
    REFRESH_TOKEN_TTL_MOBILE_DAYS: '2',
  };

  it('S-01 환경 변수를 지정하면 access exp-iat와 refresh 만료가 그 값을 따른다', async () => {
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    vi.resetModules();
    const t = await import('../../src/modules/auth/tokens.ts');
    const jwt = await t.issueAccessToken(1, new Date('2026-01-01T00:00:00Z'));
    const payload = decodeJwt(jwt);
    expect(payload.exp! - payload.iat!).toBe(60);
    expect(t.ACCESS_TOKEN_TTL_SECONDS).toBe(60);
    expect(t.REFRESH_TOKEN_TTL_MS).toEqual({ WEB: 86_400_000, MOBILE: 2 * 86_400_000 });
    vi.unstubAllEnvs();
  });

  it('S-01 지정하지 않으면 기본값 900초·7일·30일이다', async () => {
    vi.resetModules();
    const t = await import('../../src/modules/auth/tokens.ts');
    expect(t.ACCESS_TOKEN_TTL_SECONDS).toBe(900);
    expect(t.REFRESH_TOKEN_TTL_MS).toEqual({ WEB: 604_800_000, MOBILE: 2_592_000_000 });
  });
});
