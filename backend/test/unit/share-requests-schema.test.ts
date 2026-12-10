import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/lib/errors.ts';
import { parseInput } from '../../src/lib/validation.ts';
import * as mod from '../../src/modules/share-requests/share-requests.schema.ts';

type S = Parameters<typeof parseInput>[0];
const parse = (schema: S, input: unknown) => parseInput(schema, input) as Record<string, unknown>;
// 계약에 export 이름이 없어 키워드로 찾는다(create / approve / list|query).
const pick = (re: RegExp) => {
  const k = Object.keys(mod).find((n) => /schema$/i.test(n) && re.test(n));
  if (!k) throw new Error(`schema export not found: ${re}`);
  return (mod as unknown as Record<string, S>)[k];
};
const createSchema = pick(/create/i);
const approveSchema = pick(/approve/i);
const listSchema = pick(/list|query/i);

const fail = (schema: S, input: unknown) => {
  try {
    parseInput(schema, input);
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    return (e as AppError).details;
  }
  return null;
};
const has = (schema: S, input: unknown, field: string, reason: string) =>
  expect(fail(schema, input)).toContainEqual(expect.objectContaining({ field, reason }));
const ok = { ownerEmail: 'b@example.com', reason: '보고 싶어요' };

describe('share-requests schema: create', () => {
  it('BR-20 정상 입력을 통과시킨다', () => {
    expect(parse(createSchema, ok)).toEqual(ok);
  });
  it('AQ-06 ownerEmail은 trim·소문자가 되고 reason은 trim된다', () => {
    expect(parse(createSchema, { ownerEmail: '  B@Example.COM ', reason: '  hi  ' })).toEqual({
      ownerEmail: 'b@example.com',
      reason: 'hi',
    });
  });
  it('FR-17 이메일 형식 오류는 INVALID_FORMAT이다', () => {
    has(createSchema, { ...ok, ownerEmail: 'nope' }, 'ownerEmail', 'INVALID_FORMAT');
  });
  it.each(['ownerEmail', 'reason'])('S-08 %s 누락은 REQUIRED다', (f) => {
    const body: Record<string, string> = { ...ok };
    delete body[f];
    has(createSchema, body, f, 'REQUIRED');
  });
  it('BR-20 사유 200자는 허용된다', () => {
    const reason = '가'.repeat(200);
    expect(parse(createSchema, { ...ok, reason }).reason).toBe(reason);
  });
  it('BR-20 사유 201자는 거부된다(TOO_LONG)', () => {
    has(createSchema, { ...ok, reason: '가'.repeat(201) }, 'reason', 'TOO_LONG');
  });
  it.each(['', '   ', '\n\t'])('BR-20 사유 %j 는 BLANK다', (reason) => {
    has(createSchema, { ...ok, reason }, 'reason', 'BLANK');
  });
  it('BR-20 길이는 grapheme 기준이다(이모지·결합 문자)', () => {
    const fam = '👨‍👩‍👧'.repeat(200);
    expect(parse(createSchema, { ...ok, reason: fam }).reason).toBe(fam);
    has(createSchema, { ...ok, reason: fam + '👨‍👩‍👧' }, 'reason', 'TOO_LONG');
    const combining = 'é'.repeat(200);
    expect(parse(createSchema, { ...ok, reason: combining }).reason).toBe(combining);
  });
  it('BR-20 줄바꿈을 포함한 200자는 허용된다', () => {
    const reason = '가\n'.repeat(100);
    expect(() => parse(createSchema, { ...ok, reason: reason.slice(0, 199) + '나' })).not.toThrow();
  });
  it('S-08 미지 필드는 UNKNOWN_FIELD다', () => {
    expect(fail(createSchema, { ...ok, extra: 1 })).toContainEqual(
      expect.objectContaining({ reason: 'UNKNOWN_FIELD' }),
    );
  });
});

describe('share-requests schema: approve', () => {
  it('BR-23 정상 입력을 통과시킨다', () => {
    expect(parse(approveSchema, { sharedCategoryIds: [1, 2] })).toEqual({
      sharedCategoryIds: [1, 2],
    });
  });
  it('BR-23 빈 배열은 SHARED_CATEGORY_REQUIRED다', () => {
    has(approveSchema, { sharedCategoryIds: [] }, 'sharedCategoryIds', 'SHARED_CATEGORY_REQUIRED');
  });
  it('BR-23 필드 누락은 REQUIRED다', () => {
    has(approveSchema, {}, 'sharedCategoryIds', 'REQUIRED');
  });
  it('BR-23 중복 값은 INVALID_VALUE다', () => {
    has(approveSchema, { sharedCategoryIds: [1, 1] }, 'sharedCategoryIds', 'INVALID_VALUE');
  });
  it.each([['1'], [0], [-1], [1.5]])('BR-23 잘못된 id %j 는 거부된다', (id) => {
    expect(fail(approveSchema, { sharedCategoryIds: [id] })).not.toBeNull();
  });
  it('S-08 미지 필드는 UNKNOWN_FIELD다', () => {
    expect(fail(approveSchema, { sharedCategoryIds: [1], x: 1 })).toContainEqual(
      expect.objectContaining({ reason: 'UNKNOWN_FIELD' }),
    );
  });
});

describe('share-requests schema: list query', () => {
  it('FR-20 role은 필수다', () => {
    has(listSchema, {}, 'role', 'REQUIRED');
  });
  it('FR-20 잘못된 role은 거부된다', () => {
    expect(fail(listSchema, { role: 'admin' })).toContainEqual(
      expect.objectContaining({ field: 'role' }),
    );
  });
  it('FR-20 단일 status 문자열은 배열로 정규화된다', () => {
    const r = parse(listSchema, { role: 'owner', status: 'APPROVED' });
    expect(r.status).toEqual(['APPROVED']);
  });
  it('FR-20 반복 status 배열은 그대로 통과한다', () => {
    const r = parse(listSchema, { role: 'owner', status: ['APPROVED', 'STOPPED'] });
    expect(r.status).toEqual(['APPROVED', 'STOPPED']);
  });
  it('FR-20 status 생략은 통과한다', () => {
    expect(() => parse(listSchema, { role: 'requester' })).not.toThrow();
  });
  it('FR-20 잘못된 status 값은 거부된다', () => {
    expect(fail(listSchema, { role: 'owner', status: 'NOPE' })).toContainEqual(
      expect.objectContaining({ field: 'status' }),
    );
  });
  it('FR-20 중복 status 값은 INVALID_VALUE다', () => {
    has(listSchema, { role: 'owner', status: ['APPROVED', 'APPROVED'] }, 'status', 'INVALID_VALUE');
  });
  it('S-08 모르는 쿼리 키는 UNKNOWN_FIELD다', () => {
    expect(fail(listSchema, { role: 'owner', foo: '1' })).toContainEqual(
      expect.objectContaining({ reason: 'UNKNOWN_FIELD' }),
    );
  });
});
