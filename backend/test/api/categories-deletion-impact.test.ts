import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool, query } from '../../src/db.ts';
import { createTestApp } from '../helpers/app.ts';
import { truncateAll } from '../helpers/db.ts';
import { insertMany, snapshot } from '../helpers/schedules.ts';
import { insertShare } from '../helpers/share.ts';
import { addCategory, defaultCategoryId } from '../helpers/share-api.ts';
import { createUser, createUsersABC, type TestUser } from '../helpers/users.ts';

const app = createTestApp();
const bearer = (u: TestUser) => `Bearer ${u.accessToken}`;
const preview = (u: TestUser, id: number | string) =>
  request(app).get(`/api/v1/categories/${id}/deletion-impact`).set('Authorization', bearer(u));
const del = (u: TestUser, id: number) =>
  request(app).delete(`/api/v1/categories/${id}`).set('Authorization', bearer(u));
const count = async (u: TestUser) =>
  (await request(app).get('/api/v1/schedules').set('Authorization', bearer(u))).body.page
    .totalCount as number;
const idsOf = (arr: { shareRequestId: number }[]) => arr.map((x) => x.shareRequestId);
const day = { startDate: '2999-05-01', endDate: '2999-05-01' };

const FIELDS = [
  'autoStoppedShareRequests',
  'categoryId',
  'movedScheduleCount',
  'narrowedShareRequests',
  'newlyExposedShareRequests',
];

describe('categories deletion impact', () => {
  beforeEach(truncateAll);
  afterAll(closePool);

  async function seed() {
    const { A, B, C } = await createUsersABC();
    const D = await createUser();
    const E = await createUser();
    const F = await createUser();
    const work = await addCategory(B, '업무');
    const personal = await addCategory(B, '개인');
    const def = await defaultCategoryId(B);
    const approved = (requesterId: number, categoryIds: number[]) =>
      insertShare({ requesterId, ownerId: B.id, status: 'APPROVED', categoryIds });
    // F를 먼저 만들어 narrowed 정렬이 requesterId가 아닌 shareRequestId 기준임을 확인한다
    const s6 = await approved(F.id, [work, personal]);
    const s1 = await approved(A.id, [work]);
    const s2 = await approved(C.id, [work, personal]);
    const s3 = await approved(D.id, [def]);
    const s4 = await approved(E.id, [personal]);
    const moved = await insertMany(
      B.id,
      work,
      ['a', 'b', 'c'].map((title) => ({ title, ...day })),
    );
    return { A, B, C, D, E, F, work, personal, def, s1, s2, s3, s4, s6, moved };
  }

  it('BE-13 미리보기와 실제 삭제 결과가 같다', async () => {
    const s = await seed();
    const dBefore = await count(s.D);
    const res = await preview(s.B, s.work);
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(FIELDS);
    const p = res.body;
    expect(p.categoryId).toBe(s.work);
    expect(p.movedScheduleCount).toBe(3);
    expect(idsOf(p.autoStoppedShareRequests)).toEqual([s.s1]);
    expect(idsOf(p.narrowedShareRequests)).toEqual([s.s6, s.s2]);
    expect(idsOf(p.newlyExposedShareRequests)).toEqual([s.s3]);
    expect(p.autoStoppedShareRequests[0]).toEqual({
      shareRequestId: s.s1,
      requesterId: s.A.id,
      requester: { id: s.A.id, email: s.A.email, displayName: s.A.displayName },
    });
    // S4(개인만)는 어디에도 없다
    const all = [
      ...idsOf(p.autoStoppedShareRequests),
      ...idsOf(p.narrowedShareRequests),
      ...idsOf(p.newlyExposedShareRequests),
    ];
    expect(all).not.toContain(s.s4);
    expect(new Set(all).size).toBe(all.length);

    expect((await del(s.B, s.work)).status).toBe(204);

    const movedAfter = await query(
      'SELECT id FROM schedules WHERE owner_id = $1 AND category_id = $2',
      [s.B.id, s.def],
    );
    expect(movedAfter.rowCount).toBe(p.movedScheduleCount);
    expect(movedAfter.rows.map((r) => Number(r.id)).sort()).toEqual([...s.moved].sort());

    const stopped = await query('SELECT id FROM share_requests WHERE status = $1', ['STOPPED']);
    expect(stopped.rows.map((r) => Number(r.id))).toEqual(idsOf(p.autoStoppedShareRequests));

    const kept = await query<{ id: number; cats: number[] }>(
      `SELECT r.id, array_agg(c.category_id ORDER BY c.category_id) AS cats
         FROM share_requests r JOIN share_request_categories c ON c.share_request_id = r.id
        WHERE r.status = 'APPROVED' AND r.id = ANY($1) GROUP BY r.id ORDER BY r.id`,
      [idsOf(p.narrowedShareRequests)],
    );
    expect(kept.rows.map((r) => Number(r.id))).toEqual(idsOf(p.narrowedShareRequests));
    for (const r of kept.rows) expect(r.cats.map(Number)).toEqual([s.personal]);

    expect((await count(s.D)) - dBefore).toBe(p.movedScheduleCount);
  });

  it('BE-13 이동 일정이 0건이면 newlyExposed가 빈 배열이다', async () => {
    const s = await seed();
    const empty = await addCategory(s.B, '빈 카테고리');
    const res = await preview(s.B, empty);
    expect(res.status).toBe(200);
    expect(res.body.movedScheduleCount).toBe(0);
    expect(res.body.newlyExposedShareRequests).toEqual([]);
  });

  it('T-03 A·C가 B의 카테고리 미리보기를 요청하면 404이고 B 데이터는 그대로다', async () => {
    const s = await seed();
    const before = await snapshot();
    for (const u of [s.A, s.C]) {
      const res = await preview(u, s.work);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('CATEGORY_NOT_FOUND');
      expect((await del(u, s.work)).status).toBe(404);
    }
    expect(await snapshot()).toEqual(before);
  });

  it('BE-13 없는 id·잘못된 id 미리보기는 404 CATEGORY_NOT_FOUND다', async () => {
    const { B } = await createUsersABC();
    for (const id of ['999999', 'abc']) {
      const res = await preview(B, id);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('CATEGORY_NOT_FOUND');
    }
  });

  it('BR-05 기본 카테고리 미리보기는 409 DEFAULT_CATEGORY_IMMUTABLE이다', async () => {
    const s = await seed();
    const res = await preview(s.B, s.def);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DEFAULT_CATEGORY_IMMUTABLE');
  });

  it('BE-13 미리보기는 데이터를 바꾸지 않는다', async () => {
    const s = await seed();
    const before = await snapshot();
    expect((await preview(s.B, s.work)).status).toBe(200);
    expect(await snapshot()).toEqual(before);
  });

  it('BE-13 인증 없으면 401이다', async () => {
    const res = await request(app).get('/api/v1/categories/1/deletion-impact');
    expect(res.status).toBe(401);
  });
});
