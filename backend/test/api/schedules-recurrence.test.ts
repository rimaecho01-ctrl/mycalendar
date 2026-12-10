import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool, query } from '../../src/db.ts';
import { createTestApp } from '../helpers/app.ts';
import { truncateAll } from '../helpers/db.ts';
import { insertScheduleRow } from '../helpers/schedules.ts';
import { insertShare } from '../helpers/share.ts';
import { defaultCategoryId } from '../helpers/share-api.ts';
import { createUsersABC, type TestUser } from '../helpers/users.ts';

const app = createTestApp();
const bearer = (u: TestUser) => `Bearer ${u.accessToken}`;
const post = (u: TestUser, body: object) =>
  request(app).post('/api/v1/schedules').set('Authorization', bearer(u)).send(body);
const get = (u: TestUser, id: number) =>
  request(app).get(`/api/v1/schedules/${id}`).set('Authorization', bearer(u));
const patch = (u: TestUser, id: number, body: object) =>
  request(app).patch(`/api/v1/schedules/${id}`).set('Authorization', bearer(u)).send(body);
const del = (u: TestUser, id: number) =>
  request(app).delete(`/api/v1/schedules/${id}`).set('Authorization', bearer(u));
const list = (u: TestUser, qs = '') =>
  request(app).get(`/api/v1/schedules?${qs}`).set('Authorization', bearer(u));
const december = (u: TestUser) =>
  request(app)
    .get('/api/v1/occurrences?rangeStart=2026-12-01&rangeEnd=2026-12-31')
    .set('Authorization', bearer(u));

type Item = {
  startDate: string;
  schedule: { id: number; progressStatus: string; isReadOnly: boolean; recurrence: unknown };
};
const items = (res: request.Response) => res.body.items as Item[];

const daily = { title: '매일', startDate: '2026-12-01', endDate: '2026-12-01' };
const weekly = { title: '주간', startDate: '2026-12-01', endDate: '2026-12-07' };

function expectValidation(res: request.Response, field: string, reason: string) {
  expect(res.status).toBe(400);
  expect(res.body.error.code).toBe('VALIDATION_FAILED');
  expect(res.body.error.details).toContainEqual(expect.objectContaining({ field, reason }));
}
const row = async (id: number) =>
  (
    await query<{
      recurrence_frequency: string | null;
      recurrence_until: string | null;
      start_date: string;
      end_date: string;
    }>('SELECT * FROM schedules WHERE id = $1', [id])
  ).rows[0]!;

describe('schedules recurrence', () => {
  beforeEach(truncateAll);
  afterAll(closePool);

  it('BR-14 매일 반복 1건: 목록 1건, 12월 캘린더 31개 회차', async () => {
    const { A } = await createUsersABC();
    const created = await post(A, { ...daily, recurrence: { frequency: 'DAILY', until: null } });
    expect(created.status).toBe(201);
    expect(created.body.recurrence).toEqual({ frequency: 'DAILY', until: null });
    expect(created.body.startDate).toBe('2026-12-01');

    const l = await list(A);
    expect(l.body.items).toHaveLength(1);
    expect(l.body.page.totalCount).toBe(1);

    const o = await december(A);
    expect(o.status).toBe(200);
    expect(items(o)).toHaveLength(31);
    expect(items(o)[0]!.startDate).toBe('2026-12-01');
    expect(items(o)[30]!.startDate).toBe('2026-12-31');
    expect(new Set(items(o).map((i) => i.schedule.id))).toEqual(new Set([created.body.id]));
  });

  it('BR-28 목록 기간 필터는 시리즈의 어느 회차든 겹치면 포함하고 아니면 제외한다', async () => {
    const { A } = await createUsersABC();
    await post(A, {
      ...daily,
      title: '주 1회',
      recurrence: { frequency: 'WEEKLY', until: '2026-12-29' },
    });
    const hit = await list(A, 'rangeStart=2026-12-10&rangeEnd=2026-12-16');
    expect(hit.body.items).toHaveLength(1);
    const gap = await list(A, 'rangeStart=2026-12-02&rangeEnd=2026-12-07');
    expect(gap.body.items).toHaveLength(0);
    const after = await list(A, 'rangeStart=2026-12-30&rangeEnd=2027-01-31');
    expect(after.body.items).toHaveLength(0);
  });

  it('BR-14 응답 recurrence는 {frequency, until} 중첩이고 until 날짜는 YYYY-MM-DD다', async () => {
    const { A } = await createUsersABC();
    const res = await post(A, {
      ...daily,
      recurrence: { frequency: 'WEEKLY', until: '2026-12-29' },
    });
    expect(res.body.recurrence).toEqual({ frequency: 'WEEKLY', until: '2026-12-29' });
    expect(Object.keys(res.body.recurrence).sort()).toEqual(['frequency', 'until']);
    const r = await row(res.body.id);
    expect(r.recurrence_frequency).toBe('WEEKLY');
    expect(String(r.recurrence_until)).toBe('2026-12-29');
    expect((await get(A, res.body.id)).body.recurrence).toEqual({
      frequency: 'WEEKLY',
      until: '2026-12-29',
    });
  });

  it('BR-46 매주 8일 기간 등록은 400 RECURRENCE_PERIOD_EXCEEDS_FREQUENCY(recurrence.frequency)다', async () => {
    const { A } = await createUsersABC();
    const res = await post(A, {
      title: '길다',
      startDate: '2026-12-01',
      endDate: '2026-12-08',
      recurrence: { frequency: 'WEEKLY', until: null },
    });
    expectValidation(res, 'recurrence.frequency', 'RECURRENCE_PERIOD_EXCEEDS_FREQUENCY');
    expect((await query('SELECT 1 FROM schedules')).rowCount).toBe(0);
  });

  it('BR-46 7일 기간 매주는 허용(경계)이다', async () => {
    const { A } = await createUsersABC();
    expect(
      (await post(A, { ...weekly, recurrence: { frequency: 'WEEKLY', until: null } })).status,
    ).toBe(201);
  });

  it('BR-46 수정: 반복 일정의 endDate만 늘려 상한을 넘으면 400이고 값은 그대로다', async () => {
    const { A } = await createUsersABC();
    const id = (await post(A, { ...weekly, recurrence: { frequency: 'WEEKLY', until: null } })).body
      .id;
    expectValidation(
      await patch(A, id, { endDate: '2026-12-08' }),
      'recurrence.frequency',
      'RECURRENCE_PERIOD_EXCEEDS_FREQUENCY',
    );
    expect((await row(id)).end_date).toBe('2026-12-07');
  });

  it('BR-46 수정: 단건에 긴 기간 반복을 붙이면 400이다', async () => {
    const { A } = await createUsersABC();
    const id = (await post(A, { ...weekly, endDate: '2026-12-10' })).body.id;
    expectValidation(
      await patch(A, id, { recurrence: { frequency: 'DAILY', until: null } }),
      'recurrence.frequency',
      'RECURRENCE_PERIOD_EXCEEDS_FREQUENCY',
    );
    expect((await row(id)).recurrence_frequency).toBeNull();
  });

  it('BR-44 until < startDate는 400 RECURRENCE_UNTIL_BEFORE_START(recurrence.until)다 (등록·수정)', async () => {
    const { A } = await createUsersABC();
    expectValidation(
      await post(A, { ...daily, recurrence: { frequency: 'DAILY', until: '2026-11-30' } }),
      'recurrence.until',
      'RECURRENCE_UNTIL_BEFORE_START',
    );
    const id = (
      await post(A, { ...daily, recurrence: { frequency: 'DAILY', until: '2026-12-29' } })
    ).body.id;
    expectValidation(
      await patch(A, id, { startDate: '2026-12-30', endDate: '2026-12-30' }),
      'recurrence.until',
      'RECURRENCE_UNTIL_BEFORE_START',
    );
    expect(
      (await post(A, { ...daily, recurrence: { frequency: 'DAILY', until: '2026-12-01' } })).status,
    ).toBe(201);
  });

  it('BR-13 recurrence 형식 오류는 400이다 (열거 외 주기·존재하지 않는 날짜·count·누락)', async () => {
    const { A } = await createUsersABC();
    expectValidation(
      await post(A, { ...daily, recurrence: { frequency: 'HOURLY', until: null } }),
      'recurrence.frequency',
      'INVALID_VALUE',
    );
    expectValidation(
      await post(A, { ...daily, recurrence: { frequency: 'DAILY', until: '2026-02-30' } }),
      'recurrence.until',
      'INVALID_FORMAT',
    );
    expectValidation(
      await post(A, { ...daily, recurrence: { frequency: 'DAILY' } }),
      'recurrence.until',
      'REQUIRED',
    );
    const count = await post(A, {
      ...daily,
      recurrence: { frequency: 'DAILY', until: null, count: 3 },
    });
    expect(count.status).toBe(400);
    expect(count.body.error.details).toContainEqual(
      expect.objectContaining({ reason: 'UNKNOWN_FIELD' }),
    );
  });

  it('BR-34 완료 PATCH {completed:true}가 모든 회차 schedule.progressStatus DONE', async () => {
    const { A } = await createUsersABC();
    const id = (
      await post(A, { ...daily, recurrence: { frequency: 'DAILY', until: '2026-12-05' } })
    ).body.id;
    const done = await patch(A, id, { completed: true });
    expect(done.status).toBe(200);
    expect(done.body.progressStatus).toBe('DONE');
    expect(done.body.recurrence).toEqual({ frequency: 'DAILY', until: '2026-12-05' });
    const o = await december(A);
    expect(items(o)).toHaveLength(5);
    expect(items(o).every((i) => i.schedule.progressStatus === 'DONE')).toBe(true);
  });

  it('BR-15 삭제하면 시리즈 전체(모든 회차)가 사라진다', async () => {
    const { A } = await createUsersABC();
    const id = (await post(A, { ...daily, recurrence: { frequency: 'DAILY', until: null } })).body
      .id;
    expect((await del(A, id)).status).toBe(204);
    expect(items(await december(A))).toHaveLength(0);
    expect((await get(A, id)).status).toBe(404);
  });

  it('F-07 PATCH {recurrence:null} -> recurrence null, 기간 불변(첫 회차 기간)', async () => {
    const { A } = await createUsersABC();
    const id = (
      await post(A, {
        title: '주간',
        startDate: '2026-12-01',
        startTime: '10:00',
        endDate: '2026-12-01',
        endTime: '11:00',
        recurrence: { frequency: 'WEEKLY', until: '2026-12-29' },
      })
    ).body.id;
    const res = await patch(A, id, { recurrence: null });
    expect(res.status).toBe(200);
    expect(res.body.recurrence).toBeNull();
    expect(res.body).toMatchObject({
      startDate: '2026-12-01',
      startTime: '10:00',
      endDate: '2026-12-01',
      endTime: '11:00',
    });
    const r = await row(id);
    expect(r.recurrence_frequency).toBeNull();
    expect(r.recurrence_until).toBeNull();
    expect(items(await december(A))).toHaveLength(1);
  });

  it('F-07 단건 -> 반복 PATCH {recurrence:{...}}가 반영되고 캘린더에 전개된다', async () => {
    const { A } = await createUsersABC();
    const id = (await post(A, daily)).body.id;
    const res = await patch(A, id, { recurrence: { frequency: 'WEEKLY', until: null } });
    expect(res.body.recurrence).toEqual({ frequency: 'WEEKLY', until: null });
    expect(items(await december(A))).toHaveLength(5);
  });

  it('FR-07 PATCH에서 recurrence를 생략하면 반복이 유지된다', async () => {
    const { A } = await createUsersABC();
    const id = (
      await post(A, { ...daily, recurrence: { frequency: 'DAILY', until: '2026-12-05' } })
    ).body.id;
    const res = await patch(A, id, { title: '새 제목' });
    expect(res.body.recurrence).toEqual({ frequency: 'DAILY', until: '2026-12-05' });
    expect((await row(id)).recurrence_frequency).toBe('DAILY');
  });

  it('BR-35 SQL로 시드한 until 있는 반복은 응답에 중첩으로 나오고 지난 시리즈는 OVERDUE다', async () => {
    const { A } = await createUsersABC();
    const id = await insertScheduleRow(A.id, null, {
      title: '지난 반복',
      startDate: '2000-01-03',
      endDate: '2000-01-03',
      recurrenceFrequency: 'WEEKLY',
      recurrenceUntil: '2000-01-31',
    });
    const res = await get(A, id);
    expect(res.body.recurrence).toEqual({ frequency: 'WEEKLY', until: '2000-01-31' });
    expect(res.body.progressStatus).toBe('OVERDUE');
    const open = await insertScheduleRow(A.id, null, {
      title: '끝없는 반복',
      startDate: '2000-01-03',
      endDate: '2000-01-03',
      recurrenceFrequency: 'WEEKLY',
    });
    expect((await get(A, open)).body.progressStatus).toBe('IN_PROGRESS');
  });

  it('T-03 공유된 반복 일정이 A 캘린더 회차로 보이고 A의 PATCH·DELETE는 404 (C에게는 보이지 않음)', async () => {
    const { A, B, C } = await createUsersABC();
    const bCat = await defaultCategoryId(B);
    await insertShare({
      requesterId: A.id,
      ownerId: B.id,
      status: 'APPROVED',
      categoryIds: [bCat],
    });
    const id = (await post(B, { ...daily, recurrence: { frequency: 'WEEKLY', until: null } })).body
      .id;

    const asA = await december(A);
    expect(items(asA).map((i) => i.startDate)).toEqual([
      '2026-12-01',
      '2026-12-08',
      '2026-12-15',
      '2026-12-22',
      '2026-12-29',
    ]);
    expect(items(asA).every((i) => i.schedule.isReadOnly && i.schedule.id === id)).toBe(true);
    expect(items(asA)[0]!.schedule.recurrence).toEqual({ frequency: 'WEEKLY', until: null });
    expect((await get(A, id)).body.recurrence).toEqual({ frequency: 'WEEKLY', until: null });

    expect((await patch(A, id, { recurrence: null })).status).toBe(404);
    expect((await patch(A, id, { title: 'x' })).body.error.code).toBe('SCHEDULE_NOT_FOUND');
    expect((await del(A, id)).status).toBe(404);
    expect((await row(id)).recurrence_frequency).toBe('WEEKLY');

    expect(items(await december(C))).toHaveLength(0);
    expect((await get(C, id)).status).toBe(404);
    expect((await december(B)).body.items).toHaveLength(5);
  });
});
