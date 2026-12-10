import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool, query } from '../../src/db.ts';
import { truncateAll } from '../helpers/db.ts';
import { insertScheduleRow, snapshot } from '../helpers/schedules.ts';
import { insertShareAny, type AnyShareSeed } from '../helpers/share.ts';
import { act, addCategory, app, categoryRowCount, FIELDS, shareRow } from '../helpers/share-api.ts';
import { createUsersABC, type TestUser } from '../helpers/users.ts';

const put = (u: TestUser, id: number | string, body: object) =>
  request(app)
    .put(`/api/v1/share-requests/${id}/shared-categories`)
    .set('Authorization', `Bearer ${u.accessToken}`)
    .send(body);
const listSchedules = (u: TestUser) =>
  request(app).get('/api/v1/schedules').set('Authorization', `Bearer ${u.accessToken}`);
const titles = (res: request.Response) =>
  (res.body.items as { title: string }[]).map((i) => i.title).sort();
const catIds = async (id: number) =>
  (
    await query<{ category_id: number }>(
      'SELECT category_id FROM share_request_categories WHERE share_request_id = $1 ORDER BY category_id',
      [id],
    )
  ).rows.map((r) => Number(r.category_id));
const expectCode = (res: request.Response, status: number, code: string, reason?: string) => {
  expect(res.status).toBe(status);
  expect(res.body.error.code).toBe(code);
  if (reason) expect(res.body.error.details).toContainEqual(expect.objectContaining({ reason }));
};

// 2000-01-01~2999-12-31은 항상 진행 중이라 목록에 나온다.
const ONGOING = { startDate: '2000-01-01', endDate: '2999-12-31' };

async function setup(status: AnyShareSeed['status'] = 'APPROVED') {
  const u = await createUsersABC();
  const work = await addCategory(u.B, '업무');
  const personal = await addCategory(u.B, '개인');
  const withCats = status === 'APPROVED' || status === 'STOPPED' || status === 'UNSUBSCRIBED';
  const id = await insertShareAny({
    requesterId: u.A.id,
    ownerId: u.B.id,
    status,
    categoryIds: withCats ? [work] : [],
  });
  return { ...u, id, work, personal };
}

describe('share-requests change shared categories', () => {
  beforeEach(truncateAll);
  afterAll(closePool);

  it('BR-40 카테고리 0개 -> 400 SHARED_CATEGORY_REQUIRED, 기존 집합 유지', async () => {
    const { B, id, work } = await setup();
    expectCode(
      await put(B, id, { sharedCategoryIds: [] }),
      400,
      'VALIDATION_FAILED',
      'SHARED_CATEGORY_REQUIRED',
    );
    expect(await catIds(id)).toEqual([work]);
    expect((await shareRow(id)).status).toBe('APPROVED');
  });

  it("BR-24 '업무'만 -> '업무'+'개인' 변경 후 A의 GET /schedules에 '개인' 일정 노출", async () => {
    const { A, B, id, work, personal } = await setup();
    await insertScheduleRow(B.id, work, { title: '업무 일정', ...ONGOING });
    await insertScheduleRow(B.id, personal, { title: '개인 일정', ...ONGOING });
    expect(titles(await listSchedules(A))).toEqual(['업무 일정']);

    const res = await put(B, id, { sharedCategoryIds: [personal, work] });
    expect(res.status).toBe(200);
    expect(res.body.sharedCategoryIds).toEqual([work, personal].sort((x, y) => x - y));
    expect(titles(await listSchedules(A))).toEqual(['개인 일정', '업무 일정']);
  });

  it("BR-24 '개인'으로 교체하면 '업무' 일정은 다음 조회부터 사라진다", async () => {
    const { A, B, id, work, personal } = await setup();
    await insertScheduleRow(B.id, work, { title: '업무 일정', ...ONGOING });
    await insertScheduleRow(B.id, personal, { title: '개인 일정', ...ONGOING });
    expect((await put(B, id, { sharedCategoryIds: [personal] })).status).toBe(200);
    expect(await catIds(id)).toEqual([personal]);
    expect(titles(await listSchedules(A))).toEqual(['개인 일정']);
  });

  it('UC-16 응답은 ShareRequest(소유자 시점)이고 status APPROVED, decidedAt·endedAt 불변이다', async () => {
    const { A, B, id, personal, work } = await setup();
    const before = await shareRow(id);
    const res = await put(B, id, { sharedCategoryIds: [work, personal] });
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(FIELDS);
    expect(res.body).toMatchObject({
      id,
      status: 'APPROVED',
      ownerId: B.id,
      requesterId: A.id,
      endedAt: null,
    });
    const after = await shareRow(id);
    expect(after.status).toBe('APPROVED');
    expect(after.decided_at).toEqual(before.decided_at);
    expect(after.ended_at).toBeNull();
    expect(Math.floor(new Date(res.body.decidedAt).getTime() / 1000)).toBe(
      Math.floor(before.decided_at!.getTime() / 1000),
    );
  });

  it('UC-16 같은 본문을 두 번 보내도 결과가 같다 (멱등)', async () => {
    const { B, id, work, personal } = await setup();
    const first = await put(B, id, { sharedCategoryIds: [work, personal] });
    const second = await put(B, id, { sharedCategoryIds: [work, personal] });
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(second.body).toEqual(first.body);
    expect(await categoryRowCount(id)).toBe(2);
  });

  it('UC-16 STOPPED·UNSUBSCRIBED 공유 변경 -> 409 SHARE_REQUEST_ALREADY_PROCESSED, REQUESTED도 409', async () => {
    for (const status of ['STOPPED', 'UNSUBSCRIBED', 'REQUESTED'] as const) {
      await truncateAll();
      const { B, id, personal, work } = await setup(status);
      const before = await snapshot();
      expectCode(
        await put(B, id, { sharedCategoryIds: [work, personal] }),
        409,
        'SHARE_REQUEST_ALREADY_PROCESSED',
      );
      expect(await snapshot()).toEqual(before);
    }
  });

  it('UC-16 REJECTED·CANCELLED 공유도 409다', async () => {
    for (const status of ['REJECTED', 'CANCELLED'] as const) {
      await truncateAll();
      const { B, id, work } = await setup(status);
      expectCode(
        await put(B, id, { sharedCategoryIds: [work] }),
        409,
        'SHARE_REQUEST_ALREADY_PROCESSED',
      );
    }
  });

  it('T-03 A 변경 시도 404, C 404 (APPROVED·STOPPED 모두, 변경 없음)', async () => {
    for (const status of ['APPROVED', 'STOPPED'] as const) {
      await truncateAll();
      const { A, C, id, personal, work } = await setup(status);
      const before = await snapshot();
      for (const u of [A, C]) {
        expectCode(
          await put(u, id, { sharedCategoryIds: [work, personal] }),
          404,
          'SHARE_REQUEST_NOT_FOUND',
        );
      }
      expect(await snapshot()).toEqual(before);
    }
  });

  it('T-03 없는 공유 요청 id는 404 SHARE_REQUEST_NOT_FOUND다', async () => {
    const { B, work } = await setup();
    expectCode(await put(B, 999999, { sharedCategoryIds: [work] }), 404, 'SHARE_REQUEST_NOT_FOUND');
  });

  it('DQ-05 남의 카테고리 포함 -> 404 CATEGORY_NOT_FOUND, 집합 불변', async () => {
    const { A, B, id, work } = await setup();
    const aCat = await addCategory(A, 'A의 카테고리');
    expectCode(await put(B, id, { sharedCategoryIds: [work, aCat] }), 404, 'CATEGORY_NOT_FOUND');
    expect(await catIds(id)).toEqual([work]);
    expectCode(await put(B, id, { sharedCategoryIds: [999999] }), 404, 'CATEGORY_NOT_FOUND');
    expect(await catIds(id)).toEqual([work]);
  });

  it('BR-40 요청 형식 오류는 400이다 (중복·정수 아님·모르는 키·본문 없음)', async () => {
    const { B, id, work } = await setup();
    for (const body of [
      { sharedCategoryIds: [work, work] },
      { sharedCategoryIds: ['1'] },
      { sharedCategoryIds: [work], extra: 1 },
      {},
    ]) {
      expectCode(await put(B, id, body), 400, 'VALIDATION_FAILED');
    }
    expect(await catIds(id)).toEqual([work]);
  });

  it('FR-01 인증 없이 변경하면 401이다', async () => {
    const { id, work } = await setup();
    const res = await request(app)
      .put(`/api/v1/share-requests/${id}/shared-categories`)
      .send({ sharedCategoryIds: [work] });
    expect(res.status).toBe(401);
  });

  it('T-06 동시 stop과 change는 직렬화되어 상태와 공유 카테고리 행이 모순되지 않는다', async () => {
    const { B, work, personal, A } = await setup();
    for (let round = 0; round < 8; round++) {
      await query('DELETE FROM share_requests WHERE requester_id = $1', [A.id]);
      const id = await insertShareAny({
        requesterId: A.id,
        ownerId: B.id,
        status: 'APPROVED',
        categoryIds: [work],
      });
      const [stop, change] = await Promise.all([
        act(B, id, 'stop'),
        put(B, id, { sharedCategoryIds: [work, personal] }),
      ]);
      expect(stop.status).toBe(200);
      expect([200, 409]).toContain(change.status);
      if (change.status === 409)
        expect(change.body.error.code).toBe('SHARE_REQUEST_ALREADY_PROCESSED');
      expect((await shareRow(id)).status).toBe('STOPPED');
      // 행 수는 변경 전(1) 또는 변경 후(2)의 온전한 집합 중 하나여야 한다
      expect(await catIds(id)).toEqual(
        change.status === 200 ? [work, personal].sort((x, y) => x - y) : [work],
      );
    }
  });
});
