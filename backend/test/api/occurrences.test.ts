import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool } from '../../src/db.ts';
import { createTestApp } from '../helpers/app.ts';
import { truncateAll } from '../helpers/db.ts';
import { insertScheduleRow } from '../helpers/schedules.ts';
import { insertShare } from '../helpers/share.ts';
import { addCategory } from '../helpers/share-api.ts';
import { createUsersABC, type TestUser } from '../helpers/users.ts';

const app = createTestApp();
const bearer = (u: TestUser) => `Bearer ${u.accessToken}`;
const occ = (u: TestUser, qs: string) =>
  request(app).get(`/api/v1/occurrences?${qs}`).set('Authorization', bearer(u));
const list = (u: TestUser, qs: string) =>
  request(app).get(`/api/v1/schedules?${qs}`).set('Authorization', bearer(u));
const occIds = (res: request.Response) =>
  (res.body.items as { schedule: { id: number } }[]).map((i) => i.schedule.id);
const sorted = (v: number[]) => [...v].sort((a, b) => a - b);

function expectValidation(res: request.Response, field: string, reason: string) {
  expect(res.status).toBe(400);
  expect(res.body.error.code).toBe('VALIDATION_FAILED');
  expect(res.body.error.details).toContainEqual(expect.objectContaining({ field, reason }));
}

describe('occurrences', () => {
  beforeEach(truncateAll);
  afterAll(closePool);

  async function seedDecember() {
    const { A, B, C } = await createUsersABC();
    const bWork = await addCategory(B, '업무');
    await insertShare({
      requesterId: A.id,
      ownerId: B.id,
      status: 'APPROVED',
      categoryIds: [bWork],
    });
    const p = (title: string, s: string, e: string) =>
      insertScheduleRow(A.id, null, { title, startDate: s, endDate: e });
    const s1 = await p('11-30~12-01', '2999-11-30', '2999-12-01');
    const s2 = await p('12-31~01-02', '2999-12-31', '3000-01-02');
    await p('01-01~', '3000-01-01', '3000-01-03');
    await p('11-29~11-30', '2999-11-29', '2999-11-30');
    const s5 = await p('62일 걸침', '2999-11-01', '2999-12-31'); // 범위 전체를 덮는 긴 일정
    const bIn = await insertScheduleRow(B.id, bWork, {
      title: 'B 12-15',
      startDate: '2999-12-15',
      endDate: '2999-12-15',
    });
    await insertScheduleRow(B.id, bWork, {
      title: 'B 11월',
      startDate: '2999-11-01',
      endDate: '2999-11-30',
    });
    await insertScheduleRow(C.id, null, {
      title: 'C',
      startDate: '2999-12-10',
      endDate: '2999-12-10',
    });
    return { A, B, C, s1, s2, s5, bIn };
  }

  it('BE-12 12월 범위 조회에 겹치는 내·공유 일정만 나오고 범위 밖은 제외, 12-01과 12-31 경계 포함이다', async () => {
    const { A, s1, s2, s5, bIn } = await seedDecember();
    const res = await occ(A, 'rangeStart=2999-12-01&rangeEnd=2999-12-31');
    expect(res.status).toBe(200);
    expect(sorted(occIds(res))).toEqual(sorted([s1, s2, s5, bIn]));
  });

  it('APQ-24 items가 회차 시작일시 오름차순이고 각 schedule에 progressStatus·owner가 있고 공유는 categoryId null이다', async () => {
    const { A, B, s1, s2, s5, bIn } = await seedDecember();
    const res = await occ(A, 'rangeStart=2999-12-01&rangeEnd=2999-12-31');
    expect(occIds(res)).toEqual([s5, s1, bIn, s2]);
    const starts = res.body.items.map((i: { startDate: string }) => i.startDate);
    expect(starts).toEqual([...starts].sort());
    for (const it of res.body.items) {
      expect(Object.keys(it).sort()).toEqual([
        'endDate',
        'endTime',
        'schedule',
        'startDate',
        'startTime',
      ]);
      expect(it.schedule.progressStatus).toBe('NOT_STARTED');
      expect(it.schedule.owner).toEqual(
        expect.objectContaining({ id: expect.any(Number), email: expect.any(String) }),
      );
    }
    const shared = res.body.items.find((i: { schedule: { id: number } }) => i.schedule.id === bIn);
    expect(shared.schedule).toMatchObject({ isReadOnly: true, categoryId: null, ownerId: B.id });
    const mine = res.body.items.find((i: { schedule: { id: number } }) => i.schedule.id === s1);
    expect(mine.schedule).toMatchObject({ isReadOnly: false, ownerId: A.id });
  });

  async function seedJune() {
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
    const d = { startDate: '2999-06-10', endDate: '2999-06-11' };
    await insertScheduleRow(A.id, aWork, { title: 'A업무', ...d });
    await insertScheduleRow(A.id, aPersonal, { title: 'A개인', ...d });
    await insertScheduleRow(A.id, null, { title: 'A기본', ...d });
    await insertScheduleRow(B.id, bWork, { title: 'B업무', ...d });
    await insertScheduleRow(B.id, bPersonal, { title: 'B개인', ...d });
    await insertScheduleRow(B.id, null, { title: 'B기본(비공유)', ...d });
    await insertScheduleRow(C.id, null, { title: 'C', ...d });
    await insertScheduleRow(A.id, aWork, {
      title: '범위 밖',
      startDate: '2999-07-10',
      endDate: '2999-07-10',
    });
    return { A, B, aWork };
  }

  it.each([
    ['필터 없음', () => ''],
    ['소유자 B', (s: { B: TestUser }) => `&ownerIds=${s.B.id}`],
    ['소유자 나', (s: { A: TestUser }) => `&ownerIds=${s.A.id}`],
    ['카테고리 업무(공유엔 무시)', (s: { aWork: number }) => `&categoryIds=${s.aWork}`],
    [
      '소유자 나 + 카테고리 업무',
      (s: { A: TestUser; aWork: number }) => `&ownerIds=${s.A.id}&categoryIds=${s.aWork}`,
    ],
  ])('BR-33 캘린더의 소유자·카테고리 필터는 목록과 같은 결과 집합이다 (%s)', async (_n, extra) => {
    const seed = await seedJune();
    const qs = `rangeStart=2999-06-01&rangeEnd=2999-06-30${extra(seed as never)}`;
    const o = await occ(seed.A, qs);
    const l = await list(seed.A, qs);
    expect(o.status).toBe(200);
    expect(l.status).toBe(200);
    expect(sorted(occIds(o))).toEqual(sorted((l.body.items as { id: number }[]).map((i) => i.id)));
    expect(occIds(o).length).toBeGreaterThan(0);
  });

  it('BR-32 카테고리 필터는 공유 일정에 적용되지 않는다', async () => {
    const seed = await seedJune();
    const res = await occ(
      seed.A,
      `rangeStart=2999-06-01&rangeEnd=2999-06-30&categoryIds=${seed.aWork}`,
    );
    const titles = res.body.items
      .map((i: { schedule: { title: string } }) => i.schedule.title)
      .sort();
    expect(titles).toEqual(['A업무', 'B개인', 'B업무']);
  });

  it('T-03 C의 캘린더에 B 일정이 없다', async () => {
    const { C } = await seedDecember();
    const res = await occ(C, 'rangeStart=2999-12-01&rangeEnd=2999-12-31');
    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { schedule: { title: string } }) => i.schedule.title)).toEqual([
      'C',
    ]);
  });

  it('T-03 승인 전(요청됨) A의 캘린더에도 B 일정이 없다', async () => {
    const { A, B } = await createUsersABC();
    const work = await addCategory(B, '업무');
    await insertShare({
      requesterId: A.id,
      ownerId: B.id,
      status: 'REQUESTED',
      categoryIds: [work],
    });
    await insertScheduleRow(B.id, work, {
      title: 'B',
      startDate: '2999-12-15',
      endDate: '2999-12-15',
    });
    const res = await occ(A, 'rangeStart=2999-12-01&rangeEnd=2999-12-31');
    expect(res.body.items).toEqual([]);
  });

  it('PA-09 rangeEnd - rangeStart + 1이 62일이면 200, 63일이면 400 VALIDATION_FAILED RANGE_TOO_LARGE다', async () => {
    const { A } = await createUsersABC();
    expect((await occ(A, 'rangeStart=2999-01-01&rangeEnd=2999-03-03')).status).toBe(200);
    expectValidation(
      await occ(A, 'rangeStart=2999-01-01&rangeEnd=2999-03-04'),
      'rangeEnd',
      'RANGE_TOO_LARGE',
    );
  });

  it('W-03 rangeEnd가 rangeStart보다 빠르면 RANGE_END_BEFORE_START다', async () => {
    const { A } = await createUsersABC();
    expectValidation(
      await occ(A, 'rangeStart=2999-01-02&rangeEnd=2999-01-01'),
      'rangeEnd',
      'RANGE_END_BEFORE_START',
    );
  });

  it('BE-12 rangeStart·rangeEnd 필수 누락은 REQUIRED다', async () => {
    const { A } = await createUsersABC();
    expectValidation(await occ(A, 'rangeStart=2999-01-01'), 'rangeEnd', 'REQUIRED');
    expectValidation(await occ(A, 'rangeEnd=2999-01-01'), 'rangeStart', 'REQUIRED');
    expectValidation(await occ(A, ''), 'rangeStart', 'REQUIRED');
  });

  it('BE-12 정의 외 쿼리는 UNKNOWN_FIELD다', async () => {
    const { A } = await createUsersABC();
    const res = await occ(A, 'rangeStart=2999-01-01&rangeEnd=2999-01-02&limit=10');
    expect(res.status).toBe(400);
    expect(res.body.error.details).toContainEqual(
      expect.objectContaining({ reason: 'UNKNOWN_FIELD' }),
    );
  });

  it('BE-12 인증 없으면 401이다', async () => {
    const res = await request(app).get(
      '/api/v1/occurrences?rangeStart=2999-01-01&rangeEnd=2999-01-02',
    );
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });
});
