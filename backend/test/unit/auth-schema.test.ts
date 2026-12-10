import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/lib/errors.ts';
import { logInSchema, refreshSchema, signUpSchema } from '../../src/modules/auth/auth.schema.ts';
import { parseInput } from '../../src/lib/validation.ts';

const base = { email: 'kim@example.com', password: 'password1', displayName: 'Kim' };

function details(fn: () => unknown) {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    return (e as AppError).details;
  }
  throw new Error('did not throw');
}

describe('auth-schema', () => {
  it('AQ-06 email은 앞뒤 공백 제거·소문자로 정규화된다', () => {
    const out = parseInput(signUpSchema, { ...base, email: '  Kim@Example.COM ' });
    expect(out.email).toBe('kim@example.com');
  });

  it('AQ-06 형식 틀린 email은 INVALID_FORMAT', () => {
    expect(
      details(() => parseInput(signUpSchema, { ...base, email: 'not-an-email' })),
    ).toContainEqual(expect.objectContaining({ field: 'email', reason: 'INVALID_FORMAT' }));
  });

  it('APQ-21 비밀번호는 코드 포인트로 센다(이모지 8개 = 8자 통과)', () => {
    const out = parseInput(signUpSchema, { ...base, password: '😀'.repeat(8) });
    expect(out.password).toBe('😀'.repeat(8));
    expect(
      details(() => parseInput(signUpSchema, { ...base, password: '😀'.repeat(7) })),
    ).toContainEqual(expect.objectContaining({ field: 'password', reason: 'TOO_SHORT' }));
  });

  it('PQ-05 비밀번호 8·64자 경계 통과, 7·65자 실패', () => {
    expect(parseInput(signUpSchema, { ...base, password: 'a'.repeat(8) }).password).toHaveLength(8);
    expect(parseInput(signUpSchema, { ...base, password: 'a'.repeat(64) }).password).toHaveLength(
      64,
    );
    expect(
      details(() => parseInput(signUpSchema, { ...base, password: 'a'.repeat(7) }))[0]?.reason,
    ).toBe('TOO_SHORT');
    expect(
      details(() => parseInput(signUpSchema, { ...base, password: 'a'.repeat(65) }))[0]?.reason,
    ).toBe('TOO_LONG');
  });

  it('BR-47 표시 이름 이모지·결합 문자 30자는 통과하고 trim된 값이 나온다', () => {
    const emoji30 = '😀'.repeat(30);
    expect(parseInput(signUpSchema, { ...base, displayName: ` ${emoji30} ` }).displayName).toBe(
      emoji30,
    );
    const combined30 = 'é'.repeat(30);
    expect(parseInput(signUpSchema, { ...base, displayName: combined30 }).displayName).toBe(
      combined30,
    );
    expect(
      details(() => parseInput(signUpSchema, { ...base, displayName: '😀'.repeat(31) }))[0]?.reason,
    ).toBe('TOO_LONG');
    expect(
      details(() => parseInput(signUpSchema, { ...base, displayName: '   ' }))[0]?.reason,
    ).toBe('BLANK');
  });

  it('S-08 정의 안 된 키는 UNKNOWN_FIELD', () => {
    for (const schema of [signUpSchema, logInSchema]) {
      expect(details(() => parseInput(schema, { ...base, admin: true }))).toContainEqual(
        expect.objectContaining({ field: 'admin', reason: 'UNKNOWN_FIELD' }),
      );
    }
    expect(details(() => parseInput(refreshSchema, { foo: 1 }))[0]?.reason).toBe('UNKNOWN_FIELD');
  });

  it("S-08 clientType 기본 WEB, 'TABLET'은 INVALID_VALUE", () => {
    expect(parseInput(signUpSchema, base).clientType).toBe('WEB');
    expect(parseInput(signUpSchema, { ...base, clientType: 'MOBILE' }).clientType).toBe('MOBILE');
    expect(
      details(() => parseInput(signUpSchema, { ...base, clientType: 'TABLET' })),
    ).toContainEqual(expect.objectContaining({ field: 'clientType', reason: 'INVALID_VALUE' }));
  });

  it('PQ-05 로그인 비밀번호는 길이 제한이 없다(65자 통과)', () => {
    const out = parseInput(logInSchema, { email: 'kim@example.com', password: 'a'.repeat(65) });
    expect(out.password).toHaveLength(65);
    expect(out.clientType).toBe('WEB');
  });

  it('S-08 필수 필드 누락은 REQUIRED', () => {
    expect(details(() => parseInput(signUpSchema, {}))).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'email', reason: 'REQUIRED' }),
        expect.objectContaining({ field: 'password', reason: 'REQUIRED' }),
        expect.objectContaining({ field: 'displayName', reason: 'REQUIRED' }),
      ]),
    );
  });

  it('FR-02 refresh 스키마는 빈 객체 허용, 빈 문자열 refreshToken은 거부', () => {
    expect(parseInput(refreshSchema, {})).toEqual({});
    expect(() => parseInput(refreshSchema, { refreshToken: '' })).toThrow(AppError);
  });
});
