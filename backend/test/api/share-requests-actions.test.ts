import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { closePool, query } from '../../src/db.ts';
import { logger } from '../../src/lib/logger.ts';
import { truncateAll } from '../helpers/db.ts';
import { insertShareAny, type AnyShareSeed } from '../helpers/share.ts';
import {
  act,
  addCategory,
  app,
  categoryRowCount,
  createShare,
  defaultCategoryId,
  FIELDS,
  shareRow,
} from '../helpers/share-api.ts';
import { createUsersABC } from '../helpers/users.ts';

type Action = 'approve' | 'reject' | 'cancel' | 'stop' | 'unsubscribe';

async function setup(status: AnyShareSeed['status'] = 'REQUESTED') {
  const u = await createUsersABC();
  const bCat = await defaultCategoryId(u.B);
  const withCats = status === 'APPROVED' || status === 'STOPPED' || status === 'UNSUBSCRIBED';
  const id = await insertShareAny({
    requesterId: u.A.id,
    ownerId: u.B.id,
    status,
    categoryIds: withCats ? [bCat] : [],
  });
  return { ...u, id, bCat };
}
const toApproved = (id: number) =>
  query("UPDATE share_requests SET status = 'APPROVED', decided_at = now() WHERE id = $1", [id]);
const body = (a: Action, cat: number) =>
  a === 'approve' ? { sharedCategoryIds: [cat] } : undefined;
const expectCode = (res: request.Response, status: number, code: string, reason?: string) => {
  expect(res.status).toBe(status);
  expect(res.body.error.code).toBe(code);
  if (reason) expect(res.body.error.details).toContainEqual(expect.objectContaining({ reason }));
};

describe('share-requests actions', () => {
  beforeEach(truncateAll);
  afterAll(closePool);
  afterEach(() => vi.restoreAllMocks());

  it('BR-23 승인하면 APPROVED, decidedAt 채움, 공유 카테고리 행이 선택 수만큼 생긴다', async () => {
    const { A, B, id, bCat } = await setup();
    const extra = await addCategory(B, '업무');
    const res = await act(B, id, 'approve', { sharedCategoryIds: [extra, bCat] });
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(FIELDS);
    expect(res.body).toMatchObject({ status: 'APPROVED', endedAt: null });
    expect(res.body.decidedAt).toMatch(/\+09:00$/);
    expect(res.body.sharedCategoryIds).toEqual([bCat, extra].sort((x, y) => x - y));
    expect(await categoryRowCount(id)).toBe(2);
    expect((await shareRow(id)).status).toBe('APPROVED');
    expect(A.id).toBe(res.body.requesterId);
  });

  it('BR-23 카테고리 0개로 승인하면 400 SHARED_CATEGORY_REQUIRED다', async () => {
    const { B, id } = await setup();
    expectCode(
      await act(B, id, 'approve', { sharedCategoryIds: [] }),
      400,
      'VALIDATION_FAILED',
      'SHARED_CATEGORY_REQUIRED',
    );
    expect((await shareRow(id)).status).toBe('REQUESTED');
  });

  it('BR-23 남의 카테고리 ID가 섞이면 404 CATEGORY_NOT_FOUND다(상태 REQUESTED 유지·공유 행 0)', async () => {
    const { A, B, id, bCat } = await setup();
    const aCat = await defaultCategoryId(A);
    expectCode(
      await act(B, id, 'approve', { sharedCategoryIds: [bCat, aCat] }),
      404,
      'CATEGORY_NOT_FOUND',
    );
    expect((await shareRow(id)).status).toBe('REQUESTED');
    expect(await categoryRowCount(id)).toBe(0);
  });

  it('BR-23 존재하지 않는 카테고리 ID도 404다', async () => {
    const { B, id } = await setup();
    expectCode(
      await act(B, id, 'approve', { sharedCategoryIds: [999999] }),
      404,
      'CATEGORY_NOT_FOUND',
    );
    expect((await shareRow(id)).status).toBe('REQUESTED');
  });

  it('BR-23 중복 ID는 400이다', async () => {
    const { B, id, bCat } = await setup();
    const res = await act(B, id, 'approve', { sharedCategoryIds: [bCat, bCat] });
    expectCode(res, 400, 'VALIDATION_FAILED');
    expect((await shareRow(id)).status).toBe('REQUESTED');
  });

  it('BR-23 본문 없이 승인하면 400 REQUIRED다', async () => {
    const { B, id } = await setup();
    expectCode(await act(B, id, 'approve', {}), 400, 'VALIDATION_FAILED', 'REQUIRED');
  });

  it('BR-23 거절하면 REJECTED이고 decidedAt이 채워진다', async () => {
    const { B, id } = await setup();
    const res = await act(B, id, 'reject');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'REJECTED', endedAt: null, sharedCategoryIds: null });
    expect(res.body.decidedAt).toMatch(/\+09:00$/);
  });

  it('BR-42 요청됨 상태 취소는 CANCELLED이고 decidedAt이 채워진다', async () => {
    const { A, id } = await setup();
    const res = await act(A, id, 'cancel');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('CANCELLED');
    expect(res.body.decidedAt).toMatch(/\+09:00$/);
    expect(res.body.endedAt).toBeNull();
    const row = await shareRow(id);
    expect(row.status).toBe('CANCELLED');
    expect(row.decided_at).not.toBeNull();
  });

  it('BR-42 승인 상태 취소는 409 ALREADY_PROCESSED이고 상태가 그대로다', async () => {
    const { A, id } = await setup('APPROVED');
    expectCode(await act(A, id, 'cancel'), 409, 'SHARE_REQUEST_ALREADY_PROCESSED');
    expect((await shareRow(id)).status).toBe('APPROVED');
  });

  it('BR-48 중지 후 endedAt이 채워지고 decidedAt은 승인 시각 그대로다', async () => {
    const { B, id } = await setup();
    await act(B, id, 'approve', { sharedCategoryIds: [await defaultCategoryId(B)] });
    const approved = await shareRow(id);
    const res = await act(B, id, 'stop');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'STOPPED', sharedCategoryIds: null });
    expect(res.body.endedAt).toMatch(/\+09:00$/);
    const row = await shareRow(id);
    expect(row.ended_at).not.toBeNull();
    expect(row.decided_at!.getTime()).toBe(approved.decided_at!.getTime());
  });

  it('BR-48 해지 후 endedAt이 채워지고 decidedAt은 승인 시각 그대로다', async () => {
    const { A, B, id } = await setup();
    await act(B, id, 'approve', { sharedCategoryIds: [await defaultCategoryId(B)] });
    const approved = await shareRow(id);
    const res = await act(A, id, 'unsubscribe');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'UNSUBSCRIBED', sharedCategoryIds: null });
    expect(res.body.endedAt).toMatch(/\+09:00$/);
    const row = await shareRow(id);
    expect(row.ended_at).not.toBeNull();
    expect(row.decided_at!.getTime()).toBe(approved.decided_at!.getTime());
  });

  const ENDED = [
    ['거절', 'REJECTED'],
    ['취소', 'CANCELLED'],
    ['중지', 'STOPPED'],
    ['해지', 'UNSUBSCRIBED'],
  ] as const;
  it.each(ENDED)(
    'BR-27 거절·취소·중지·해지로 끝난 공유에 승인을 시도하면 409다 (%s)',
    async (_n, st) => {
      const { B, id, bCat } = await setup(st);
      expectCode(
        await act(B, id, 'approve', { sharedCategoryIds: [bCat] }),
        409,
        'SHARE_REQUEST_ALREADY_PROCESSED',
      );
      expect((await shareRow(id)).status).toBe(st);
    },
  );
  it.each(ENDED)(
    'BR-27 거절·취소·중지·해지로 끝난 공유에 중지를 시도하면 409다 (%s)',
    async (_n, st) => {
      const { B, id } = await setup(st);
      expectCode(await act(B, id, 'stop'), 409, 'SHARE_REQUEST_ALREADY_PROCESSED');
      expect((await shareRow(id)).status).toBe(st);
    },
  );
  it.each(ENDED)(
    'BR-27 거절·취소·중지·해지로 끝난 공유에 해지를 시도하면 409다 (%s)',
    async (_n, st) => {
      const { A, id } = await setup(st);
      expectCode(await act(A, id, 'unsubscribe'), 409, 'SHARE_REQUEST_ALREADY_PROCESSED');
      expect((await shareRow(id)).status).toBe(st);
    },
  );

  it('T-03 A는 승인·거절·중지를 할 수 없다(404)', async () => {
    const r = await setup();
    for (const a of ['approve', 'reject'] as const) {
      expectCode(await act(r.A, r.id, a, body(a, r.bCat)), 404, 'SHARE_REQUEST_NOT_FOUND');
    }
    expect((await shareRow(r.id)).status).toBe('REQUESTED');
    await toApproved(r.id);
    expectCode(await act(r.A, r.id, 'stop'), 404, 'SHARE_REQUEST_NOT_FOUND');
    expect((await shareRow(r.id)).status).toBe('APPROVED');
  });

  it('T-03 B는 해지를 할 수 없다(404)', async () => {
    const r = await setup('APPROVED');
    expectCode(await act(r.B, r.id, 'unsubscribe'), 404, 'SHARE_REQUEST_NOT_FOUND');
    expect((await shareRow(r.id)).status).toBe('APPROVED');
  });

  it('T-03 B와 C는 A의 요청을 취소할 수 없다(404)', async () => {
    const r = await setup();
    for (const u of [r.B, r.C]) {
      expectCode(await act(u, r.id, 'cancel'), 404, 'SHARE_REQUEST_NOT_FOUND');
    }
    expect((await shareRow(r.id)).status).toBe('REQUESTED');
  });

  it('T-03 C는 모든 동작이 404다', async () => {
    const r = await setup();
    for (const a of ['approve', 'reject', 'cancel'] as const) {
      expectCode(await act(r.C, r.id, a, body(a, r.bCat)), 404, 'SHARE_REQUEST_NOT_FOUND');
    }
    expect((await shareRow(r.id)).status).toBe('REQUESTED');
    await toApproved(r.id);
    for (const a of ['stop', 'unsubscribe'] as const) {
      expectCode(await act(r.C, r.id, a), 404, 'SHARE_REQUEST_NOT_FOUND');
    }
    expect((await shareRow(r.id)).status).toBe('APPROVED');
  });

  // 허용 상태에서 수행(3-3 표). 셀 = [A, B, C]
  const TABLE: [Action, AnyShareSeed['status'], number, number, number][] = [
    ['approve', 'REQUESTED', 404, 200, 404],
    ['reject', 'REQUESTED', 404, 200, 404],
    ['cancel', 'REQUESTED', 200, 404, 404],
    ['stop', 'APPROVED', 404, 200, 404],
    ['unsubscribe', 'APPROVED', 200, 404, 404],
  ];
  it.each(
    TABLE.flatMap(([a, s, ...cells]) =>
      (['A', 'B', 'C'] as const).map((w, i) => [a, s, w, cells[i]!] as const),
    ),
  )('T-03 %s(%s) 주체 %s는 %i다', async (action, st, who, expected) => {
    const r = await setup(st);
    const res = await act(r[who], r.id, action, body(action, r.bCat));
    expect(res.status).toBe(expected);
    if (expected === 404) {
      expect(res.body.error.code).toBe('SHARE_REQUEST_NOT_FOUND');
      expect((await shareRow(r.id)).status).toBe(st);
    }
  });

  it('AQ-04 주체가 아닌 사용자는 상태가 끝났어도 404다', async () => {
    const { A, id, bCat } = await setup('STOPPED');
    expectCode(
      await act(A, id, 'approve', { sharedCategoryIds: [bCat] }),
      404,
      'SHARE_REQUEST_NOT_FOUND',
    );
  });

  it('AQ-04 존재하지 않는 요청 ID는 404', async () => {
    const { B, bCat } = await setup();
    for (const a of ['approve', 'reject', 'cancel', 'stop', 'unsubscribe'] as const) {
      expectCode(await act(B, 999999, a, body(a, bCat)), 404, 'SHARE_REQUEST_NOT_FOUND');
    }
  });

  it('AQ-04 숫자 아닌 요청 ID는 404 SHARE_REQUEST_NOT_FOUND', async () => {
    const { B, bCat } = await setup();
    expectCode(await act(B, 'abc', 'reject'), 404, 'SHARE_REQUEST_NOT_FOUND');
    expectCode(
      await act(B, '1x', 'approve', { sharedCategoryIds: [bCat] }),
      404,
      'SHARE_REQUEST_NOT_FOUND',
    );
  });

  it.each([
    ['approve', 'B'],
    ['reject', 'B'],
    ['cancel', 'A'],
  ] as const)('APQ-03 같은 동작 2회째는 409다 (%s)', async (action, who) => {
    const r = await setup();
    const b = body(action, r.bCat);
    expect((await act(r[who], r.id, action, b)).status).toBe(200);
    expectCode(await act(r[who], r.id, action, b), 409, 'SHARE_REQUEST_ALREADY_PROCESSED');
  });

  it.each([
    ['stop', 'B'],
    ['unsubscribe', 'A'],
  ] as const)('APQ-03 같은 동작 2회째는 409다 (%s)', async (action, who) => {
    const r = await setup('APPROVED');
    expect((await act(r[who], r.id, action)).status).toBe(200);
    expectCode(await act(r[who], r.id, action), 409, 'SHARE_REQUEST_ALREADY_PROCESSED');
  });

  it('L-11 미인증은 401이다', async () => {
    const { id } = await setup();
    const res = await request(app).post(`/api/v1/share-requests/${id}/reject`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('T-02 전이 로그에 이메일·사유가 없다', async () => {
    const info = vi.spyOn(logger, 'info');
    const { A, B } = await createUsersABC();
    const reason = '비밀사유-xyz-123';
    const created = await createShare(A, { ownerEmail: B.email, reason });
    expect(created.status).toBe(201);
    const ap = await act(B, created.body.id, 'approve', {
      sharedCategoryIds: [await defaultCategoryId(B)],
    });
    expect(ap.status).toBe(200);
    const dump = JSON.stringify(info.mock.calls);
    expect(dump).toContain('share transition');
    for (const s of [A.email, B.email, reason]) expect(dump).not.toContain(s);
  });
});
