import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool, query } from '../../src/db.ts';
import { parseInput } from '../../src/lib/validation.ts';
import { scheduleCreateSchema } from '../../src/modules/schedules/schedules.schema.ts';
import { toKstLocal } from '../../src/lib/time.ts';
import { createSchedule } from '../../src/modules/schedules/schedules.service.ts';
import { createTestApp } from '../helpers/app.ts';
import { truncateAll } from '../helpers/db.ts';
import { createUsersABC, type TestUser } from '../helpers/users.ts';

const app = createTestApp();
const bearer = (u: TestUser) => `Bearer ${u.accessToken}`;
const post = (u: TestUser, body: object) =>
  request(app).post('/api/v1/schedules').set('Authorization', bearer(u)).send(body);
const get = (u: TestUser, id: number | string) =>
  request(app).get(`/api/v1/schedules/${id}`).set('Authorization', bearer(u));
const patch = (u: TestUser, id: number | string, body: object) =>
  request(app).patch(`/api/v1/schedules/${id}`).set('Authorization', bearer(u)).send(body);
const del = (u: TestUser, id: number | string) =>
  request(app).delete(`/api/v1/schedules/${id}`).set('Authorization', bearer(u));

const base = { title: '회의', startDate: '2000-01-01', endDate: '2000-01-01' };

async function defaultId(u: TestUser): Promise<number> {
  const { rows } = await query<{ id: number }>(
    'SELECT id FROM categories WHERE owner_id = $1 AND is_default',
    [u.id],
  );
  return Number(rows[0]!.id);
}
async function newCategory(u: TestUser, name: string): Promise<number> {
  const res = await request(app)
    .post('/api/v1/categories')
    .set('Authorization', bearer(u))
    .send({ name });
  return res.body.id as number;
}
const row = async (id: number) =>
  (await query('SELECT * FROM schedules WHERE id = $1', [id])).rows[0];
async function create(u: TestUser, extra: object = {}): Promise<number> {
  const res = await post(u, { ...base, ...extra });
  expect(res.status).toBe(201);
  return res.body.id as number;
}
function expectValidation(res: request.Response, field: string | undefined, reason: string) {
  expect(res.status).toBe(400);
  expect(res.body.error.code).toBe('VALIDATION_FAILED');
  expect(res.body.error.details).toContainEqual(
    expect.objectContaining({ ...(field ? { field } : {}), reason }),
  );
}

describe('schedules', () => {
  beforeEach(truncateAll);
  afterAll(closePool);

  it("FR-06 카테고리 없이 등록하면 '기본'에 들어간다", async () => {
    const { A } = await createUsersABC();
    const def = await defaultId(A);
    for (const extra of [{}, { categoryId: null }]) {
      const res = await post(A, { ...base, ...extra });
      expect(res.status).toBe(201);
      expect(res.body.categoryName).toBe('기본');
      expect(res.body.categoryId).toBe(def);
      expect((await row(res.body.id)).category_id).toBe(def);
      expect(res.headers.location).toBe(`/api/v1/schedules/${res.body.id}`);
    }
  });

  it('FR-06 제목이 공백만이면 400 BLANK다', async () => {
    const { A } = await createUsersABC();
    expectValidation(await post(A, { ...base, title: '   ' }), 'title', 'BLANK');
  });

  it('FR-06 제목 101자는 400 TOO_LONG이다 (100자는 허용)', async () => {
    const { A } = await createUsersABC();
    expectValidation(await post(A, { ...base, title: '가'.repeat(101) }), 'title', 'TOO_LONG');
    expect((await post(A, { ...base, title: '가'.repeat(100) })).status).toBe(201);
  });

  it('FR-06 설명 2,001자는 400 TOO_LONG이다 (2,000자는 허용)', async () => {
    const { A } = await createUsersABC();
    expectValidation(
      await post(A, { ...base, description: 'a'.repeat(2001) }),
      'description',
      'TOO_LONG',
    );
    expect((await post(A, { ...base, description: 'a'.repeat(2000) })).status).toBe(201);
  });

  it('FR-06 시간 한쪽만 있으면 400 TIME_PAIR_REQUIRED다', async () => {
    const { A } = await createUsersABC();
    expectValidation(
      await post(A, { ...base, startTime: '09:00' }),
      'endTime',
      'TIME_PAIR_REQUIRED',
    );
    expectValidation(await post(A, { ...base, endTime: '09:00' }), 'endTime', 'TIME_PAIR_REQUIRED');
  });

  it('FR-06 시작이 종료보다 늦으면 400 PERIOD_END_BEFORE_START다', async () => {
    const { A } = await createUsersABC();
    expectValidation(
      await post(A, { ...base, startDate: '2000-01-02' }),
      'endDate',
      'PERIOD_END_BEFORE_START',
    );
    expectValidation(
      await post(A, { ...base, startTime: '10:00', endTime: '09:00' }),
      'endDate',
      'PERIOD_END_BEFORE_START',
    );
  });

  it('FR-06 기존 일정과 겹치는 기간도 등록된다', async () => {
    const { A } = await createUsersABC();
    const t = { startTime: '09:00', endTime: '10:00' };
    await create(A, t);
    expect((await post(A, { ...base, ...t })).status).toBe(201);
    expect((await post(A, { ...base, startTime: '09:30', endTime: '10:30' })).status).toBe(201);
  });

  it('FR-06 어제 날짜 일정도 등록된다', async () => {
    const { A } = await createUsersABC();
    const date = toKstLocal(new Date(Date.now() - 86_400_000)).date;
    expect((await post(A, { title: '어제', startDate: date, endDate: date })).status).toBe(201);
  });

  it('FR-08 완료 표시·해제를 반복해도 매번 반영되고 progressStatus가 바로 바뀐다', async () => {
    const { A } = await createUsersABC();
    const id = await create(A);
    for (const completed of [true, false, true, false]) {
      const res = await patch(A, id, { completed });
      expect(res.status).toBe(200);
      expect(res.body.completed).toBe(completed);
      expect(res.body.progressStatus).toBe(completed ? 'DONE' : 'OVERDUE');
      const g = await get(A, id);
      expect(g.body.completed).toBe(completed);
      expect(g.body.progressStatus).toBe(completed ? 'DONE' : 'OVERDUE');
    }
  });

  it('FR-06 completed: true로 등록하면 DONE이다', async () => {
    const { A } = await createUsersABC();
    const res = await post(A, { ...base, completed: true });
    expect(res.body.progressStatus).toBe('DONE');
  });

  it('T-03 A가 B의 일정을 조회·수정·삭제·완료 표시하면 모두 404이고 B의 데이터는 그대로다', async () => {
    const { A, B } = await createUsersABC();
    const id = await create(B, { description: '비밀' });
    const before = await row(id);
    const results = [
      await get(A, id),
      await patch(A, id, { title: '탈취' }),
      await patch(A, id, { completed: true }),
      await del(A, id),
    ];
    for (const res of results) {
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('SCHEDULE_NOT_FOUND');
    }
    expect(await row(id)).toEqual(before);
  });

  it('T-03 C도 B의 일정에 대해 모두 404다', async () => {
    const { B, C } = await createUsersABC();
    const id = await create(B);
    const before = await row(id);
    for (const res of [
      await get(C, id),
      await patch(C, id, { title: 'x' }),
      await patch(C, id, { completed: true }),
      await del(C, id),
    ]) {
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('SCHEDULE_NOT_FOUND');
    }
    expect(await row(id)).toEqual(before);
  });

  it("DQ-07 빈 설명('', '   ')은 DB에 NULL, 응답에 null로 나온다", async () => {
    const { A } = await createUsersABC();
    for (const description of ['', '   ']) {
      const res = await post(A, { ...base, description });
      expect(res.status).toBe(201);
      expect(res.body.description).toBeNull();
      expect((await row(res.body.id)).description).toBeNull();
    }
    const id = await create(A, { description: '내용' });
    for (const description of ['', '   ']) {
      await patch(A, id, { description: '내용' });
      const res = await patch(A, id, { description });
      expect(res.status).toBe(200);
      expect(res.body.description).toBeNull();
      expect((await row(id)).description).toBeNull();
    }
  });

  it('FR-07 GET은 Schedule 17개 필드를 돌려준다', async () => {
    const { A } = await createUsersABC();
    const id = await create(A, { startTime: '09:00', endTime: '10:30', description: '메모' });
    const res = await get(A, id);
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(
      [
        'id',
        'ownerId',
        'owner',
        'isReadOnly',
        'categoryId',
        'categoryName',
        'title',
        'description',
        'startDate',
        'startTime',
        'endDate',
        'endTime',
        'completed',
        'progressStatus',
        'recurrence',
        'createdAt',
        'updatedAt',
      ].sort(),
    );
    expect(res.body).toMatchObject({
      ownerId: A.id,
      owner: { id: A.id, email: A.email, displayName: A.displayName },
      isReadOnly: false,
      recurrence: null,
      startDate: '2000-01-01',
      startTime: '09:00',
      endDate: '2000-01-01',
      endTime: '10:30',
      description: '메모',
      completed: false,
    });
    expect(Object.keys(res.body.owner).sort()).toEqual(['displayName', 'email', 'id']);
    expect(res.body.createdAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+09:00$/);
    expect(res.body.updatedAt).toMatch(/\+09:00$/);
  });

  it('FR-07 종일 일정은 startTime·endTime이 null이다', async () => {
    const { A } = await createUsersABC();
    const res = await get(A, await create(A));
    expect(res.body.startTime).toBeNull();
    expect(res.body.endTime).toBeNull();
  });

  it('FR-09 progressStatus는 서버 시각 기준이다', async () => {
    const { A } = await createUsersABC();
    const status = async (s: string, e: string) =>
      (await post(A, { title: 't', startDate: s, endDate: e })).body.progressStatus;
    expect(await status('2000-01-01', '2000-01-02')).toBe('OVERDUE');
    expect(await status('2999-01-01', '2999-01-02')).toBe('NOT_STARTED');
    expect(await status('2000-01-01', '2999-12-31')).toBe('IN_PROGRESS');
  });

  it('FR-09 createSchedule에 now를 주입하면 그 시각 기준 progressStatus다', async () => {
    const { A } = await createUsersABC();
    const input = parseInput(scheduleCreateSchema, {
      title: 't',
      startDate: '2026-12-08',
      endDate: '2026-12-08',
    });
    const at = async (time: string) =>
      (await createSchedule(A.id, input, { date: '2026-12-08', time })).progressStatus;
    expect(await at('12:00')).toBe('IN_PROGRESS');
    const before = await createSchedule(A.id, input, {
      date: '2026-12-07',
      time: '23:59',
    });
    expect(before.progressStatus).toBe('NOT_STARTED');
    const after = await createSchedule(A.id, input, { date: '2026-12-09', time: '00:00' });
    expect(after.progressStatus).toBe('OVERDUE');
  });

  it('FR-07 PATCH는 보낸 필드만 바꾸고 나머지는 유지한다', async () => {
    const { A } = await createUsersABC();
    const cat = await newCategory(A, '업무');
    const id = await create(A, {
      description: '메모',
      categoryId: cat,
      startTime: '09:00',
      endTime: '10:00',
    });
    const res = await patch(A, id, { title: '새 제목' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      title: '새 제목',
      description: '메모',
      categoryId: cat,
      startDate: '2000-01-01',
      startTime: '09:00',
      endDate: '2000-01-01',
      endTime: '10:00',
      completed: false,
    });
  });

  it('BR-09 PATCH로 startTime만 null로 바꾸면 400 TIME_PAIR_REQUIRED다', async () => {
    const { A } = await createUsersABC();
    const id = await create(A, { startTime: '09:00', endTime: '10:00' });
    expectValidation(await patch(A, id, { startTime: null }), 'endTime', 'TIME_PAIR_REQUIRED');
    expect((await row(id)).start_time).toBe('09:00:00');
  });

  it('BR-09 PATCH로 시간 둘 다 null로 바꾸면 종일이 된다', async () => {
    const { A } = await createUsersABC();
    const id = await create(A, { startTime: '09:00', endTime: '10:00' });
    const res = await patch(A, id, { startTime: null, endTime: null });
    expect(res.status).toBe(200);
    expect(res.body.startTime).toBeNull();
    expect(res.body.endTime).toBeNull();
  });

  it('BR-08 PATCH로 endDate만 시작보다 앞으로 바꾸면 400이다', async () => {
    const { A } = await createUsersABC();
    const id = await create(A);
    expectValidation(
      await patch(A, id, { endDate: '1999-12-31' }),
      'endDate',
      'PERIOD_END_BEFORE_START',
    );
    expect((await row(id)).end_date).toBe('2000-01-01');
  });

  it("BR-06 PATCH categoryId null이면 '기본'으로 옮겨진다", async () => {
    const { A } = await createUsersABC();
    const cat = await newCategory(A, '업무');
    const id = await create(A, { categoryId: cat });
    const res = await patch(A, id, { categoryId: null });
    expect(res.status).toBe(200);
    expect(res.body.categoryName).toBe('기본');
    expect(res.body.categoryId).toBe(await defaultId(A));
  });

  it('APQ-19 남의 카테고리 ID로 등록·수정하면 404 CATEGORY_NOT_FOUND다', async () => {
    const { A, B } = await createUsersABC();
    const bCat = await newCategory(B, 'B것');
    const id = await create(A);
    for (const categoryId of [bCat, 999999]) {
      const r1 = await post(A, { ...base, categoryId });
      expect(r1.status).toBe(404);
      expect(r1.body.error.code).toBe('CATEGORY_NOT_FOUND');
      const r2 = await patch(A, id, { categoryId });
      expect(r2.status).toBe(404);
      expect(r2.body.error.code).toBe('CATEGORY_NOT_FOUND');
    }
    expect((await row(id)).category_id).toBe(await defaultId(A));
    const { rows } = await query('SELECT 1 FROM schedules WHERE owner_id = $1', [A.id]);
    expect(rows).toHaveLength(1);
  });

  it('FR-07 다른 카테고리로 수정하면 categoryName이 바뀐다', async () => {
    const { A } = await createUsersABC();
    const cat = await newCategory(A, '업무');
    const id = await create(A);
    const res = await patch(A, id, { categoryId: cat });
    expect(res.body.categoryName).toBe('업무');
    expect(res.body.categoryId).toBe(cat);
  });

  it('FR-07 DELETE는 204이고 이후 GET은 404다', async () => {
    const { A } = await createUsersABC();
    const id = await create(A);
    const res = await del(A, id);
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(await row(id)).toBeUndefined();
    expect((await get(A, id)).status).toBe(404);
    expect((await del(A, id)).status).toBe(404);
  });

  it('APQ-17 빈 PATCH 본문은 400 INVALID_VALUE다', async () => {
    const { A } = await createUsersABC();
    const id = await create(A);
    expectValidation(await patch(A, id, {}), undefined, 'INVALID_VALUE');
  });

  it('S-08 recurrence 안의 모르는 키는 400 UNKNOWN_FIELD다 (BE-15로 변경)', async () => {
    const { A } = await createUsersABC();
    const id = await create(A);
    const bad = { frequency: 'DAILY', until: null, count: 3 };
    const field = expect.stringMatching(/^recurrence(\.count)?$/);
    for (const res of [
      await post(A, { ...base, recurrence: bad }),
      await patch(A, id, { recurrence: bad }),
    ]) {
      expect(res.status).toBe(400);
      expect(res.body.error.details).toContainEqual(
        expect.objectContaining({ field, reason: 'UNKNOWN_FIELD' }),
      );
    }
  });

  it('DQ-10 PATCH 시 updatedAt이 바뀐다', async () => {
    const { A } = await createUsersABC();
    const id = await create(A);
    await query("UPDATE schedules SET updated_at = '2000-01-01T00:00:00Z' WHERE id = $1", [id]);
    const res = await patch(A, id, { completed: true });
    expect(res.status).toBe(200);
    expect(res.body.updatedAt).not.toMatch(/^2000-/);
    const { rows } = await query<{ ok: boolean }>(
      "SELECT updated_at > '2000-01-02' AS ok FROM schedules WHERE id = $1",
      [id],
    );
    expect(rows[0]!.ok).toBe(true);
  });

  it('T-06 같은 일정에 동시에 PATCH 두 건(startDate·endDate 각각)을 보내도 DB에 시작>종료가 남지 않는다', async () => {
    const { A } = await createUsersABC();
    const id = await create(A, { startDate: '2000-01-10', endDate: '2000-01-10' });
    // 단독으로는 각각 유효하지만 합치면 start(01-20) > end(01-05)가 되는 조합
    const [r1, r2] = await Promise.all([
      patch(A, id, { startDate: '2000-01-20', endDate: '2000-01-25' }),
      patch(A, id, { endDate: '2000-01-05' }),
    ]);
    for (const r of [r1, r2]) expect([200, 400]).toContain(r.status);
    const r = await row(id);
    expect(String(r.start_date) <= String(r.end_date)).toBe(true);
  });

  it('FR-07 숫자 아닌 scheduleId는 404다', async () => {
    const { A } = await createUsersABC();
    for (const id of ['abc', '0', '-1', '1.5', '999999']) {
      for (const res of [await get(A, id), await patch(A, id, { title: 'x' }), await del(A, id)]) {
        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe('SCHEDULE_NOT_FOUND');
      }
    }
  });

  it('T-03 토큰 없이 401이다', async () => {
    await createUsersABC();
    expect((await request(app).post('/api/v1/schedules').send(base)).status).toBe(401);
    expect((await request(app).get('/api/v1/schedules/1')).status).toBe(401);
    expect((await request(app).patch('/api/v1/schedules/1').send({ title: 'x' })).status).toBe(401);
    expect((await request(app).delete('/api/v1/schedules/1')).status).toBe(401);
  });
});
