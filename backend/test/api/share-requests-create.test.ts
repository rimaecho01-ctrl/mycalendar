import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool, query } from '../../src/db.ts';
import { createShareRequest } from '../../src/modules/share-requests/share-requests.service.ts';
import { truncateAll } from '../helpers/db.ts';
import { insertShareAny } from '../helpers/share.ts';
import { app, createShare, FIELDS, listShares } from '../helpers/share-api.ts';
import { createUsersABC } from '../helpers/users.ts';
import request from 'supertest';

const count = async () =>
  Number((await query<{ n: number }>('SELECT count(*) AS n FROM share_requests')).rows[0]!.n);
const expectErr = (res: request.Response, status: number, code: string, reason?: string) => {
  expect(res.status).toBe(status);
  expect(res.body.error.code).toBe(code);
  if (reason) expect(res.body.error.details).toContainEqual(expect.objectContaining({ reason }));
};

describe('share-requests create', () => {
  beforeEach(truncateAll);
  afterAll(closePool);

  it('FR-17 생성 응답은 201, Location, 11필드, REQUESTED, 나머지 null이다', async () => {
    const { A, B } = await createUsersABC();
    const res = await createShare(A, { ownerEmail: B.email, reason: '보고 싶어요' });
    expect(res.status).toBe(201);
    expect(res.headers.location).toBe(`/api/v1/share-requests/${res.body.id}`);
    expect(Object.keys(res.body).sort()).toEqual(FIELDS);
    expect(res.body).toMatchObject({
      requesterId: A.id,
      ownerId: B.id,
      reason: '보고 싶어요',
      status: 'REQUESTED',
      sharedCategoryIds: null,
      decidedAt: null,
      endedAt: null,
    });
    expect(res.body.requester).toEqual({ id: A.id, email: A.email, displayName: A.displayName });
    expect(res.body.owner).toEqual({ id: B.id, email: B.email, displayName: B.displayName });
    expect(res.body.requestedAt).toMatch(/\+09:00$/);
  });

  it('L-11 미인증은 401이다', async () => {
    const res = await request(app).post('/api/v1/share-requests').send({});
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('BR-20 사유 200자는 허용된다', async () => {
    const { A, B } = await createUsersABC();
    const res = await createShare(A, { ownerEmail: B.email, reason: '가'.repeat(200) });
    expect(res.status).toBe(201);
  });

  it('BR-20 사유 201자는 거부된다(TOO_LONG)', async () => {
    const { A, B } = await createUsersABC();
    expectErr(
      await createShare(A, { ownerEmail: B.email, reason: '가'.repeat(201) }),
      400,
      'VALIDATION_FAILED',
      'TOO_LONG',
    );
    expect(await count()).toBe(0);
  });

  it('BR-20 사유가 공백만이면 거부된다(BLANK)', async () => {
    const { A, B } = await createUsersABC();
    expectErr(
      await createShare(A, { ownerEmail: B.email, reason: '   ' }),
      400,
      'VALIDATION_FAILED',
      'BLANK',
    );
  });

  it('BR-20 사유는 trim해서 저장한다', async () => {
    const { A, B } = await createUsersABC();
    const res = await createShare(A, { ownerEmail: B.email, reason: '  안녕  ' });
    expect(res.body.reason).toBe('안녕');
    const { rows } = await query<{ reason: string }>('SELECT reason FROM share_requests');
    expect(rows[0]!.reason).toBe('안녕');
  });

  it('FR-17 미가입 이메일은 404 USER_NOT_FOUND이고 요청이 생기지 않는다', async () => {
    const { A } = await createUsersABC();
    expectErr(
      await createShare(A, { ownerEmail: 'nobody@example.com', reason: 'x' }),
      404,
      'USER_NOT_FOUND',
    );
    expect(await count()).toBe(0);
  });

  it('FR-17 자기 이메일은 400 SHARE_REQUEST_SELF다', async () => {
    const { A } = await createUsersABC();
    expectErr(
      await createShare(A, { ownerEmail: A.email, reason: 'x' }),
      400,
      'SHARE_REQUEST_SELF',
    );
    expect(await count()).toBe(0);
  });

  it('FR-17 대문자·앞뒤 공백 섞인 상대 이메일도 찾는다', async () => {
    const { A, B } = await createUsersABC();
    const res = await createShare(A, { ownerEmail: '  B@Example.COM ', reason: 'x' });
    expect(res.status).toBe(201);
    expect(res.body.ownerId).toBe(B.id);
  });

  it('AQ-06 ownerEmail은 소문자·trim되어 비교된다(자기 이메일도 변형해도 SELF)', async () => {
    const { A } = await createUsersABC();
    expectErr(
      await createShare(A, { ownerEmail: ' A@EXAMPLE.com ', reason: 'x' }),
      400,
      'SHARE_REQUEST_SELF',
    );
  });

  it('FR-17 이메일 형식 오류는 400 INVALID_FORMAT이다', async () => {
    const { A } = await createUsersABC();
    expectErr(
      await createShare(A, { ownerEmail: 'not-an-email', reason: 'x' }),
      400,
      'VALIDATION_FAILED',
      'INVALID_FORMAT',
    );
  });

  it('S-08 미지 필드는 UNKNOWN_FIELD다', async () => {
    const { A, B } = await createUsersABC();
    expectErr(
      await createShare(A, { ownerEmail: B.email, reason: 'x', status: 'APPROVED' }),
      400,
      'VALIDATION_FAILED',
      'UNKNOWN_FIELD',
    );
  });

  it('BR-22 REQUESTED 중복은 409 SHARE_REQUEST_DUPLICATE다', async () => {
    const { A, B } = await createUsersABC();
    expect((await createShare(A, { ownerEmail: B.email, reason: 'x' })).status).toBe(201);
    expectErr(
      await createShare(A, { ownerEmail: B.email, reason: 'y' }),
      409,
      'SHARE_REQUEST_DUPLICATE',
    );
    expect(await count()).toBe(1);
  });

  it('BR-22 APPROVED 중복도 409다', async () => {
    const { A, B } = await createUsersABC();
    await insertShareAny({ requesterId: A.id, ownerId: B.id, status: 'APPROVED' });
    expectErr(
      await createShare(A, { ownerEmail: B.email, reason: 'x' }),
      409,
      'SHARE_REQUEST_DUPLICATE',
    );
  });

  it('BR-25 반대 방향 B→A 요청은 별개로 생성된다', async () => {
    const { A, B } = await createUsersABC();
    expect((await createShare(A, { ownerEmail: B.email, reason: 'x' })).status).toBe(201);
    expect((await createShare(B, { ownerEmail: A.email, reason: 'x' })).status).toBe(201);
    expect(await count()).toBe(2);
  });

  it.each([
    ['거절', 'REJECTED'],
    ['취소', 'CANCELLED'],
    ['중지', 'STOPPED'],
    ['해지', 'UNSUBSCRIBED'],
  ] as const)('BR-27 %s로 끝난 상대에게 다시 요청하면 생성된다 (%s)', async (_n, status) => {
    const { A, B } = await createUsersABC();
    await insertShareAny({ requesterId: A.id, ownerId: B.id, status });
    expect((await createShare(A, { ownerEmail: B.email, reason: 'x' })).status).toBe(201);
  });

  it('T-04 createShareRequest는 주입한 now를 requestedAt으로 쓴다', async () => {
    const { A, B } = await createUsersABC();
    const sr = await createShareRequest(
      A.id,
      { ownerEmail: B.email, reason: 'x' },
      { now: new Date('2026-03-01T00:00:00Z') },
    );
    expect(sr.requestedAt).toBe('2026-03-01T09:00:00+09:00');
    const res = await listShares(A, 'role=requester');
    expect(res.body.items[0].requestedAt).toBe('2026-03-01T09:00:00+09:00');
  });
});
