import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool, query } from '../../src/db.ts';
import { createTestApp } from '../helpers/app.ts';
import { truncateAll } from '../helpers/db.ts';
import { snapshot } from '../helpers/schedules.ts';
import { insertShare } from '../helpers/share.ts';
import { defaultCategoryId } from '../helpers/share-api.ts';
import { createUsersABC, type TestUser } from '../helpers/users.ts';

const app = createTestApp();
const bearer = (u: TestUser) => `Bearer ${u.accessToken}`;
const post = (u: TestUser, body: object) =>
  request(app).post('/api/v1/schedules').set('Authorization', bearer(u)).send(body);
const move = (u: TestUser, id: number | string, body: object) =>
  request(app).post(`/api/v1/schedules/${id}/move`).set('Authorization', bearer(u)).send(body);
const get = (u: TestUser, id: number) =>
  request(app).get(`/api/v1/schedules/${id}`).set('Authorization', bearer(u));

function expectValidation(res: request.Response, field: string, reason: string) {
  expect(res.status).toBe(400);
  expect(res.body.error.code).toBe('VALIDATION_FAILED');
  expect(res.body.error.details).toContainEqual(expect.objectContaining({ field, reason }));
}
const period = (b: Record<string, unknown>) => [b.startDate, b.startTime, b.endDate, b.endTime];

const multiDay = {
  title: '출장',
  startDate: '2026-12-08',
  startTime: '10:00',
  endDate: '2026-12-10',
  endTime: '11:00',
};
const meeting = {
  title: '회의',
  startDate: '2026-12-08',
  startTime: '10:00',
  endDate: '2026-12-08',
  endTime: '11:30',
};
const allDay = { title: '휴가', startDate: '2026-12-08', endDate: '2026-12-09' };
const weeklyBody = {
  title: '주간',
  startDate: '2026-12-01',
  startTime: '10:00',
  endDate: '2026-12-01',
  endTime: '11:00',
  recurrence: { frequency: 'WEEKLY', until: '2026-12-29' },
};

describe('schedules move', () => {
  beforeEach(truncateAll);
  afterAll(closePool);

  it('BR-36 월 뷰: 단건 12-08~12-10 10:00~11:00, target 12-15 -> 12-15 10:00 ~ 12-17 11:00', async () => {
    const { A } = await createUsersABC();
    const id = (await post(A, multiDay)).body.id;
    const res = await move(A, id, {
      occurrenceStartDate: '2026-12-08',
      targetStartDate: '2026-12-15',
    });
    expect(res.status).toBe(200);
    expect(period(res.body)).toEqual(['2026-12-15', '10:00', '2026-12-17', '11:00']);
    expect(res.body.id).toBe(id);
    expect(period((await get(A, id)).body)).toEqual(['2026-12-15', '10:00', '2026-12-17', '11:00']);
  });

  it('BR-36 주 뷰: 12-08 10:00~11:30 -> target 12-09 t 14:00 -> 12-09 14:00~15:30', async () => {
    const { A } = await createUsersABC();
    const id = (await post(A, meeting)).body.id;
    const res = await move(A, id, {
      occurrenceStartDate: '2026-12-08',
      targetStartDate: '2026-12-09',
      targetStartTime: '14:00',
    });
    expect(res.status).toBe(200);
    expect(period(res.body)).toEqual(['2026-12-09', '14:00', '2026-12-09', '15:30']);
  });

  it('BR-36 시작 시각을 늦춰 자정을 넘기면 종료일이 다음 날로 재계산된다', async () => {
    const { A } = await createUsersABC();
    const id = (await post(A, meeting)).body.id;
    const res = await move(A, id, {
      occurrenceStartDate: '2026-12-08',
      targetStartDate: '2026-12-08',
      targetStartTime: '23:00',
    });
    expect(period(res.body)).toEqual(['2026-12-08', '23:00', '2026-12-09', '00:30']);
  });

  it('BR-36 종일 일정은 날짜만 이동하고 길이·종일(null)을 유지한다, 과거 방향 이동도 된다', async () => {
    const { A } = await createUsersABC();
    const id = (await post(A, allDay)).body.id;
    const res = await move(A, id, {
      occurrenceStartDate: '2026-12-08',
      targetStartDate: '2026-12-01',
    });
    expect(res.status).toBe(200);
    expect(period(res.body)).toEqual(['2026-12-01', null, '2026-12-02', null]);
  });

  it('BR-36 같은 날로 이동해도 200이고 기간이 그대로다 (겹침 허용 BR-45)', async () => {
    const { A } = await createUsersABC();
    const id = (await post(A, meeting)).body.id;
    await post(A, meeting);
    const res = await move(A, id, {
      occurrenceStartDate: '2026-12-08',
      targetStartDate: '2026-12-08',
    });
    expect(res.status).toBe(200);
    expect(period(res.body)).toEqual(['2026-12-08', '10:00', '2026-12-08', '11:30']);
  });

  it('BR-18 매주 반복 +2일: 시리즈 start·until +2일', async () => {
    const { A } = await createUsersABC();
    const id = (await post(A, weeklyBody)).body.id;
    const res = await move(A, id, {
      occurrenceStartDate: '2026-12-01',
      targetStartDate: '2026-12-03',
    });
    expect(res.status).toBe(200);
    expect(res.body.startDate).toBe('2026-12-03');
    expect(res.body.endDate).toBe('2026-12-03');
    expect(res.body.recurrence).toEqual({ frequency: 'WEEKLY', until: '2026-12-31' });
    expect(res.body.startTime).toBe('10:00');
  });

  it('BR-18 중간 회차(12-08)를 12-10으로 끌어도 시리즈 전체가 +2일이다', async () => {
    const { A } = await createUsersABC();
    const id = (await post(A, weeklyBody)).body.id;
    const res = await move(A, id, {
      occurrenceStartDate: '2026-12-08',
      targetStartDate: '2026-12-10',
    });
    expect(res.status).toBe(200);
    expect(res.body.startDate).toBe('2026-12-03');
    expect(res.body.recurrence).toEqual({ frequency: 'WEEKLY', until: '2026-12-31' });
  });

  it('BR-18 until 없는 반복은 until null을 유지하고 시작일만 이동한다', async () => {
    const { A } = await createUsersABC();
    const id = (await post(A, { ...weeklyBody, recurrence: { frequency: 'WEEKLY', until: null } }))
      .body.id;
    const res = await move(A, id, {
      occurrenceStartDate: '2026-12-01',
      targetStartDate: '2026-11-29',
    });
    expect(res.body.startDate).toBe('2026-11-29');
    expect(res.body.recurrence).toEqual({ frequency: 'WEEKLY', until: null });
  });

  it('BR-18 말일 대체 회차(2027-02-28)를 잡고 끌어도 허용되고 시리즈 시작일 기준으로 이동한다', async () => {
    const { A } = await createUsersABC();
    const id = (
      await post(A, {
        title: '월말',
        startDate: '2027-01-31',
        endDate: '2027-01-31',
        recurrence: { frequency: 'MONTHLY', until: null },
      })
    ).body.id;
    const res = await move(A, id, {
      occurrenceStartDate: '2027-02-28',
      targetStartDate: '2027-03-02',
    });
    expect(res.status).toBe(200);
    expect(res.body.startDate).toBe('2027-02-02');
  });

  it('BR-17 A가 B의 공유 일정 move -> 404 SCHEDULE_NOT_FOUND, DB 변경 없음 (C도 404)', async () => {
    const { A, B, C } = await createUsersABC();
    const bCat = await defaultCategoryId(B);
    await insertShare({
      requesterId: A.id,
      ownerId: B.id,
      status: 'APPROVED',
      categoryIds: [bCat],
    });
    const id = (await post(B, meeting)).body.id;
    const before = await snapshot();
    for (const u of [A, C]) {
      const res = await move(u, id, {
        occurrenceStartDate: '2026-12-08',
        targetStartDate: '2026-12-15',
      });
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('SCHEDULE_NOT_FOUND');
    }
    expect(await snapshot()).toEqual(before);
    expect((await get(B, id)).body.startDate).toBe('2026-12-08');
  });

  it('BR-17 없는 일정 id는 404 SCHEDULE_NOT_FOUND다', async () => {
    const { A } = await createUsersABC();
    const res = await move(A, 999999, {
      occurrenceStartDate: '2026-12-08',
      targetStartDate: '2026-12-15',
    });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('SCHEDULE_NOT_FOUND');
  });

  it('F-10 종일 일정 + targetStartTime -> 400 ALL_DAY_CONVERSION_NOT_ALLOWED, 변경 없음', async () => {
    const { A } = await createUsersABC();
    const id = (await post(A, allDay)).body.id;
    const before = await snapshot();
    const res = await move(A, id, {
      occurrenceStartDate: '2026-12-08',
      targetStartDate: '2026-12-15',
      targetStartTime: '14:00',
    });
    expectValidation(res, 'targetStartTime', 'ALL_DAY_CONVERSION_NOT_ALLOWED');
    expect(await snapshot()).toEqual(before);
  });

  it('BR-18 occurrenceStartDate가 회차가 아니면 400 OCCURRENCE_NOT_FOUND다 (단건·반복)', async () => {
    const { A } = await createUsersABC();
    const single = (await post(A, meeting)).body.id;
    const rec = (await post(A, weeklyBody)).body.id;
    const before = await snapshot();
    expectValidation(
      await move(A, single, { occurrenceStartDate: '2026-12-09', targetStartDate: '2026-12-15' }),
      'occurrenceStartDate',
      'OCCURRENCE_NOT_FOUND',
    );
    expectValidation(
      await move(A, rec, { occurrenceStartDate: '2026-12-02', targetStartDate: '2026-12-15' }),
      'occurrenceStartDate',
      'OCCURRENCE_NOT_FOUND',
    );
    // until(12-29) 이후 회차
    expectValidation(
      await move(A, rec, { occurrenceStartDate: '2027-01-05', targetStartDate: '2026-12-15' }),
      'occurrenceStartDate',
      'OCCURRENCE_NOT_FOUND',
    );
    expect(await snapshot()).toEqual(before);
  });

  it('BR-36 요청 형식 오류는 400이다 (날짜 형식, 누락, UNKNOWN_FIELD, 시간 형식)', async () => {
    const { A } = await createUsersABC();
    const id = (await post(A, meeting)).body.id;
    const ok = { occurrenceStartDate: '2026-12-08', targetStartDate: '2026-12-15' };
    expectValidation(
      await move(A, id, { ...ok, targetStartDate: '2026-02-30' }),
      'targetStartDate',
      'INVALID_FORMAT',
    );
    expectValidation(
      await move(A, id, { targetStartDate: '2026-12-15' }),
      'occurrenceStartDate',
      'REQUIRED',
    );
    expectValidation(
      await move(A, id, { ...ok, targetStartTime: '25:00' }),
      'targetStartTime',
      'INVALID_FORMAT',
    );
    expectValidation(await move(A, id, { ...ok, title: 'x' }), 'title', 'UNKNOWN_FIELD');
  });

  it('FR-07 이동 응답은 Schedule 형식이고 updatedAt이 갱신된다', async () => {
    const { A } = await createUsersABC();
    const id = (await post(A, meeting)).body.id;
    await query("UPDATE schedules SET updated_at = '2000-01-01T00:00:00Z' WHERE id = $1", [id]);
    const res = await move(A, id, {
      occurrenceStartDate: '2026-12-08',
      targetStartDate: '2026-12-15',
    });
    expect(Object.keys(res.body).sort()).toEqual(Object.keys((await get(A, id)).body).sort());
    expect(res.body).toMatchObject({ ownerId: A.id, isReadOnly: false, recurrence: null });
    expect(res.body.updatedAt).not.toMatch(/^2000-/);
  });

  it('FR-01 인증 없이 이동하면 401이다', async () => {
    const res = await request(app)
      .post('/api/v1/schedules/1/move')
      .send({ occurrenceStartDate: '2026-12-08', targetStartDate: '2026-12-15' });
    expect(res.status).toBe(401);
  });
});
