import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool, query } from '../../src/db.ts';
import { createTestApp } from '../helpers/app.ts';
import { truncateAll } from '../helpers/db.ts';
import { insertScheduleRow } from '../helpers/schedules.ts';
import { insertShare, insertShareAny } from '../helpers/share.ts';
import { act, addCategory, defaultCategoryId } from '../helpers/share-api.ts';
import { createUsersABC, type TestUser } from '../helpers/users.ts';

const app = createTestApp();
const bearer = (u: TestUser) => `Bearer ${u.accessToken}`;
const list = (u: TestUser, qs = '') =>
  request(app).get(`/api/v1/schedules?${qs}`).set('Authorization', bearer(u));
const one = (u: TestUser, id: number) =>
  request(app).get(`/api/v1/schedules/${id}`).set('Authorization', bearer(u));
const ids = (res: request.Response) => (res.body.items as { id: number }[]).map((i) => i.id);
const sorted = (v: number[]) => [...v].sort((a, b) => a - b);

// 2000-01-01~2999-12-31은 실행 시각과 무관하게 항상 진행 중이다.
const ONGOING = { startDate: '2000-01-01', endDate: '2999-12-31' };
const FUTURE = { startDate: '2999-06-01', endDate: '2999-06-01' };

describe('schedules shared view', () => {
  beforeEach(truncateAll);
  afterAll(closePool);

  it('BR-33 소유자 나·B + 카테고리 업무 + 진행 중이면 내 업무 중 진행 중과 B의 진행 중 일정만 나온다', async () => {
    const { A, B, C } = await createUsersABC();
    const aWork = await addCategory(A, '업무');
    const aPersonal = await addCategory(A, '개인');
    const bWork = await addCategory(B, '업무');
    const bPersonal = await addCategory(B, '개인');
    await insertShare({
      requesterId: A.id,
      ownerId: B.id,
      status: 'APPROVED',
      categoryIds: [bWork, bPersonal],
    });

    const aWorkIP = await insertScheduleRow(A.id, aWork, { title: 'A업무 진행', ...ONGOING });
    await insertScheduleRow(A.id, aWork, { title: 'A업무 예정', ...FUTURE });
    await insertScheduleRow(A.id, aPersonal, { title: 'A개인 진행', ...ONGOING });
    const bWorkIP = await insertScheduleRow(B.id, bWork, { title: 'B업무 진행', ...ONGOING });
    const bPersonalIP = await insertScheduleRow(B.id, bPersonal, {
      title: 'B개인 진행',
      ...ONGOING,
    });
    await insertScheduleRow(B.id, bWork, { title: 'B업무 예정', ...FUTURE });
    await insertScheduleRow(C.id, null, { title: 'C 진행', ...ONGOING });

    const res = await list(
      A,
      `ownerIds=${A.id}&ownerIds=${B.id}&categoryIds=${aWork}&progressStatuses=IN_PROGRESS`,
    );
    expect(res.status).toBe(200);
    // 공유 일정에는 카테고리 필터가 적용되지 않는다(BR-32)
    expect(sorted(ids(res))).toEqual(sorted([aWorkIP, bWorkIP, bPersonalIP]));

    const onlyB = await list(A, `ownerIds=${B.id}&progressStatuses=IN_PROGRESS`);
    expect(sorted(ids(onlyB))).toEqual(sorted([bWorkIP, bPersonalIP]));

    const onlyC = await list(A, `ownerIds=${C.id}`);
    expect(onlyC.status).toBe(200);
    expect(onlyC.body.items).toEqual([]);
  });

  it('BR-24 B가 업무만 승인한 뒤 업무에 일정을 추가하면 A의 다음 조회에 보이고 개인 일정은 안 보인다', async () => {
    const { A, B } = await createUsersABC();
    const work = await addCategory(B, '업무');
    const personal = await addCategory(B, '개인');
    await insertShare({
      requesterId: A.id,
      ownerId: B.id,
      status: 'APPROVED',
      categoryIds: [work],
    });
    expect((await list(A)).body.items).toEqual([]);

    const post = (categoryId: number, title: string) =>
      request(app)
        .post('/api/v1/schedules')
        .set('Authorization', bearer(B))
        .send({ title, categoryId, startDate: '2999-01-01', endDate: '2999-01-01' });
    const w = await post(work, '업무 일정');
    const p = await post(personal, '개인 일정');
    expect(w.status).toBe(201);
    expect(p.status).toBe(201);

    const res = await list(A);
    expect(ids(res)).toEqual([w.body.id]);
  });

  async function setupShare(A: TestUser, B: TestUser) {
    const work = await addCategory(B, '업무');
    const shareId = await insertShare({
      requesterId: A.id,
      ownerId: B.id,
      status: 'APPROVED',
      categoryIds: [work],
    });
    const sid = await insertScheduleRow(B.id, work, { title: 'B 공유', ...FUTURE });
    return { work, shareId, sid };
  }

  it('BR-26 B가 중지하면 A 목록의 B 일정은 0건이다', async () => {
    const { A, B } = await createUsersABC();
    const { shareId } = await setupShare(A, B);
    expect((await list(A)).body.items).toHaveLength(1);
    expect((await act(B, shareId, 'stop')).status).toBe(200);
    expect((await list(A)).body.items).toHaveLength(0);
  });

  it('BR-26 해지해도 0건이다', async () => {
    const { A, B } = await createUsersABC();
    const { shareId } = await setupShare(A, B);
    expect((await act(A, shareId, 'unsubscribe')).status).toBe(200);
    expect((await list(A)).body.items).toHaveLength(0);
  });

  it.each(['REQUESTED', 'REJECTED', 'CANCELLED', 'STOPPED', 'UNSUBSCRIBED'] as const)(
    'BR-26 거절·취소·요청됨 상태(%s)에서도 0건이다',
    async (status) => {
      const { A, B } = await createUsersABC();
      const work = await addCategory(B, '업무');
      await insertShareAny({ requesterId: A.id, ownerId: B.id, status, categoryIds: [work] });
      await insertScheduleRow(B.id, work, { title: 'B', ...FUTURE });
      expect((await list(A)).body.items).toHaveLength(0);
    },
  );

  it('T-03 C의 목록에 B 일정이 없다', async () => {
    const { A, B, C } = await createUsersABC();
    await setupShare(A, B);
    expect((await list(C)).body.items).toEqual([]);
    expect((await list(A)).body.items).toHaveLength(1);
  });

  it('T-03 C가 B 일정 ID로 단건 조회하면 404 SCHEDULE_NOT_FOUND다', async () => {
    const { A, B, C } = await createUsersABC();
    const { sid } = await setupShare(A, B);
    const res = await one(C, sid);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('SCHEDULE_NOT_FOUND');
  });

  it('T-03 승인 전(요청됨) A가 단건 조회하면 404다', async () => {
    const { A, B } = await createUsersABC();
    const work = await addCategory(B, '업무');
    await insertShare({
      requesterId: A.id,
      ownerId: B.id,
      status: 'REQUESTED',
      categoryIds: [work],
    });
    const sid = await insertScheduleRow(B.id, work, { title: 'B', ...FUTURE });
    const res = await one(A, sid);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('SCHEDULE_NOT_FOUND');
  });

  it('T-03 중지·해지 후 A의 단건 조회는 404다', async () => {
    const { A, B } = await createUsersABC();
    const { shareId, sid } = await setupShare(A, B);
    expect((await one(A, sid)).status).toBe(200);
    await act(B, shareId, 'stop');
    expect((await one(A, sid)).status).toBe(404);

    const work2 = await addCategory(B, '개인');
    const share2 = await insertShare({
      requesterId: A.id,
      ownerId: B.id,
      status: 'APPROVED',
      categoryIds: [work2],
    });
    const sid2 = await insertScheduleRow(B.id, work2, { title: 'B', ...FUTURE });
    expect((await one(A, sid2)).status).toBe(200);
    await act(A, share2, 'unsubscribe');
    expect((await one(A, sid2)).status).toBe(404);
  });

  it('BR-43 공유 단건은 isReadOnly true·categoryId null·categoryName null·owner 채움이다', async () => {
    const { A, B } = await createUsersABC();
    const { sid } = await setupShare(A, B);
    const res = await one(A, sid);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: sid,
      ownerId: B.id,
      owner: { id: B.id, email: B.email, displayName: B.displayName },
      isReadOnly: true,
      categoryId: null,
      categoryName: null,
      progressStatus: 'NOT_STARTED',
    });
    // 목록의 공유 일정도 같은 형태
    const item = (await list(A)).body.items[0];
    expect(item).toMatchObject({
      isReadOnly: true,
      categoryId: null,
      categoryName: null,
      ownerId: B.id,
    });
  });

  it('T-03 A가 B 공유 일정을 PATCH·DELETE하면 404다', async () => {
    const { A, B } = await createUsersABC();
    const { sid } = await setupShare(A, B);
    const patch = await request(app)
      .patch(`/api/v1/schedules/${sid}`)
      .set('Authorization', bearer(A))
      .send({ title: '변조' });
    expect(patch.status).toBe(404);
    expect(patch.body.error.code).toBe('SCHEDULE_NOT_FOUND');
    const del = await request(app)
      .delete(`/api/v1/schedules/${sid}`)
      .set('Authorization', bearer(A));
    expect(del.status).toBe(404);
    const { rows } = await query<{ title: string }>('SELECT title FROM schedules WHERE id = $1', [
      sid,
    ]);
    expect(rows[0]!.title).toBe('B 공유');
  });

  it('BR-32 공유 일정은 B의 기본 카테고리를 공유하지 않으면 보이지 않는다', async () => {
    const { A, B } = await createUsersABC();
    const { work } = await setupShare(A, B);
    await insertScheduleRow(B.id, await defaultCategoryId(B), { title: '기본', ...FUTURE });
    expect(work).toBeGreaterThan(0);
    expect((await list(A)).body.items).toHaveLength(1);
  });
});
