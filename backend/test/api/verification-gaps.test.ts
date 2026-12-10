import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool } from '../../src/db.ts';
import { createTestApp } from '../helpers/app.ts';
import { truncateAll } from '../helpers/db.ts';
import { insertScheduleRow } from '../helpers/schedules.ts';
import { insertShare } from '../helpers/share.ts';
import { act, addCategory, listShares } from '../helpers/share-api.ts';
import { createUsersABC, type TestUser } from '../helpers/users.ts';

// 4.1 검증 예시 중 기존 테스트가 비어 둔 칸(BE-18 계획 1절). #19(BR-37 BR-38)는
// categories-delete.test.ts가 STOPPED와 "A 재조회 0건"을 이미 단언하므로 생략(G-5).
const app = createTestApp();
const bearer = (u: TestUser) => `Bearer ${u.accessToken}`;
const post = (u: TestUser, body: object) =>
  request(app).post('/api/v1/schedules').set('Authorization', bearer(u)).send(body);
const get = (u: TestUser, id: number) =>
  request(app).get(`/api/v1/schedules/${id}`).set('Authorization', bearer(u));
const move = (u: TestUser, id: number, body: object) =>
  request(app).post(`/api/v1/schedules/${id}/move`).set('Authorization', bearer(u)).send(body);
const list = (u: TestUser, qs = '') =>
  request(app).get(`/api/v1/schedules?${qs}`).set('Authorization', bearer(u));
const occStarts = async (u: TestUser, s: string, e: string) => {
  const res = await request(app)
    .get(`/api/v1/occurrences?rangeStart=${s}&rangeEnd=${e}`)
    .set('Authorization', bearer(u));
  expect(res.status).toBe(200);
  return (res.body.items as { startDate: string }[]).map((i) => i.startDate);
};

describe('verification gaps', () => {
  beforeEach(truncateAll);
  afterAll(closePool);

  it('BR-16 매월 31일 반복(2999-01-31) 일정의 GET /occurrences 2~4월은 02-28, 03-31, 04-30 회차다', async () => {
    const { A } = await createUsersABC();
    const res = await post(A, {
      title: '월말',
      startDate: '2999-01-31',
      endDate: '2999-01-31',
      recurrence: { frequency: 'MONTHLY', until: null },
    });
    expect(res.status).toBe(201);
    expect(await occStarts(A, '2999-02-01', '2999-02-28')).toEqual(['2999-02-28']);
    expect(await occStarts(A, '2999-03-01', '2999-03-31')).toEqual(['2999-03-31']);
    expect(await occStarts(A, '2999-04-01', '2999-04-30')).toEqual(['2999-04-30']);
  });

  it('BR-16 매년 2028-02-29 반복의 GET /occurrences 2029-02는 2029-02-28 1회차다', async () => {
    const { A } = await createUsersABC();
    const res = await post(A, {
      title: '윤일',
      startDate: '2028-02-29',
      endDate: '2028-02-29',
      recurrence: { frequency: 'YEARLY', until: null },
    });
    expect(res.status).toBe(201);
    expect(await occStarts(A, '2029-02-01', '2029-02-28')).toEqual(['2029-02-28']);
  });

  it('BR-18 move 요청이 400이면(잘못된 occurrenceStartDate) 시리즈 start·until이 그대로다', async () => {
    // "확인 취소 = 요청을 보내지 않음"은 UI 몫(FE-17). 서버는 실패한 요청이 데이터를 안 바꾸는 것만 보장한다.
    const { A } = await createUsersABC();
    const id = (
      await post(A, {
        title: '주간',
        startDate: '2999-12-01',
        endDate: '2999-12-01',
        recurrence: { frequency: 'WEEKLY', until: '2999-12-29' },
      })
    ).body.id as number;
    const before = (await get(A, id)).body;
    const res = await move(A, id, {
      occurrenceStartDate: 'not-a-date',
      targetStartDate: '2999-12-03',
    });
    expect(res.status).toBe(400);
    const after = (await get(A, id)).body;
    expect(after.startDate).toBe('2999-12-01');
    expect(after.recurrence).toEqual({ frequency: 'WEEKLY', until: '2999-12-29' });
    expect(after).toEqual(before);
  });

  it('BR-26 B가 중지하면 GET /share-requests의 상태가 STOPPED이고 ownerIds=B 목록은 0건이다', async () => {
    const { A, B } = await createUsersABC();
    const work = await addCategory(B, '업무');
    const shareId = await insertShare({
      requesterId: A.id,
      ownerId: B.id,
      status: 'APPROVED',
      categoryIds: [work],
    });
    await insertScheduleRow(B.id, work, {
      title: 'B 공유',
      startDate: '2999-06-01',
      endDate: '2999-06-01',
    });
    expect((await list(A, `ownerIds=${B.id}`)).body.items).toHaveLength(1);
    expect((await act(B, shareId, 'stop')).status).toBe(200);

    const shares = await listShares(A, 'role=requester');
    expect(shares.status).toBe(200);
    const mine = (shares.body.items as { id: number; status: string }[]).find(
      (i) => i.id === shareId,
    );
    expect(mine?.status).toBe('STOPPED');
    expect((await list(A, `ownerIds=${B.id}`)).body.items).toHaveLength(0);
  });

  it('BR-28 필터 12-01~12-07에 매주 반복 첫 회차 11-25(1일짜리) 일정이 목록에 포함된다', async () => {
    const { A } = await createUsersABC();
    const id = (
      await post(A, {
        title: '주간',
        startDate: '2999-11-25',
        endDate: '2999-11-25',
        recurrence: { frequency: 'WEEKLY', until: null },
      })
    ).body.id as number;
    // 회차: 11-25, 12-02, 12-09 -> 12-02가 필터 안
    const hit = await list(A, 'rangeStart=2999-12-01&rangeEnd=2999-12-07');
    expect((hit.body.items as { id: number }[]).map((i) => i.id)).toEqual([id]);
    // 회차 사이(12-03~12-08 아님: 12-09 전날들)에는 없다
    const gap = await list(A, 'rangeStart=2999-12-03&rangeEnd=2999-12-08');
    expect(gap.body.items).toHaveLength(0);
  });

  it('BR-46 매일 반복 종일 1일 등록은 201이다', async () => {
    const { A } = await createUsersABC();
    const res = await post(A, {
      title: '매일',
      startDate: '2999-12-01',
      endDate: '2999-12-01',
      recurrence: { frequency: 'DAILY', until: null },
    });
    expect(res.status).toBe(201);
    expect(res.body.recurrence).toEqual({ frequency: 'DAILY', until: null });
  });
});
