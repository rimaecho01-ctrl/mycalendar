import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AppError, ERRORS } from '../../src/lib/errors.ts';

function swaggerCodes(): string[] {
  const text = readFileSync(new URL('../../swagger.yaml', import.meta.url), 'utf8');
  const after = text.slice(text.indexOf('\n    ErrorResponse:'));
  const block = after.slice(after.indexOf('enum:'));
  const codes: string[] = [];
  for (const line of block.split('\n').slice(1)) {
    const m = /^\s+- ([A-Z_]+)\s*$/.exec(line);
    if (!m) break;
    codes.push(m[1]);
  }
  return codes;
}

describe('errors', () => {
  it('N-05 ERRORS 코드는 swagger ErrorResponse enum 19개와 같고 모두 UPPER_SNAKE_CASE다', () => {
    const expected = swaggerCodes();
    expect(expected).toHaveLength(19);
    expect(Object.keys(ERRORS).sort()).toEqual([...expected].sort());
    for (const code of Object.keys(ERRORS)) expect(code).toMatch(/^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/);
  });

  it('L-11 상태 코드가 코드 표와 같다', () => {
    expect(ERRORS.VALIDATION_FAILED.status).toBe(400);
    expect(ERRORS.ORIGIN_NOT_ALLOWED.status).toBe(403);
    expect(ERRORS.RESOURCE_NOT_FOUND.status).toBe(404);
    expect(ERRORS.LOGIN_LOCKED.status).toBe(429);
    expect(ERRORS.INTERNAL_ERROR.status).toBe(500);
    expect(ERRORS.SERVICE_UNAVAILABLE.status).toBe(503);
  });

  it('L-11 계약에 적힌 5개 메시지는 정확히 같고 나머지는 비어 있지 않다', () => {
    expect(ERRORS.VALIDATION_FAILED.message).toBe('입력값을 확인해 주세요.');
    expect(ERRORS.ORIGIN_NOT_ALLOWED.message).toBe('허용되지 않은 출처입니다.');
    expect(ERRORS.RESOURCE_NOT_FOUND.message).toBe('요청한 경로를 찾을 수 없습니다.');
    expect(ERRORS.USER_NOT_FOUND.message).toBe('해당 사용자를 찾을 수 없습니다.');
    expect(ERRORS.INTERNAL_ERROR.message).toBe('서버 오류가 발생했습니다.');
    expect(ERRORS.SERVICE_UNAVAILABLE.message).toBe('데이터베이스에 연결할 수 없습니다.');
    for (const v of Object.values(ERRORS)) expect(v.message.length).toBeGreaterThan(0);
  });

  it('L-11 AppError는 코드 표의 status·기본 message를 쓰고 details 기본값은 []다', () => {
    const e = new AppError('CATEGORY_NAME_DUPLICATE');
    expect(e).toBeInstanceOf(Error);
    expect(e.code).toBe('CATEGORY_NAME_DUPLICATE');
    expect(e.status).toBe(409);
    expect(e.message).toBe(ERRORS.CATEGORY_NAME_DUPLICATE.message);
    expect(e.details).toEqual([]);
  });

  it('L-11 AppError에 message·details를 넘기면 그대로 쓴다', () => {
    const details = [{ field: 'name', reason: 'BLANK' }];
    const e = new AppError('VALIDATION_FAILED', { message: '직접 지정', details });
    expect(e.message).toBe('직접 지정');
    expect(e.details).toEqual(details);
    expect(e.status).toBe(400);
  });
});
