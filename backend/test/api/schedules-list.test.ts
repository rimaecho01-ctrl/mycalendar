import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool } from '../../src/db.ts';
import { createTestApp } from '../helpers/app.ts';
import { truncateAll } from '../helpers/db.ts';
import { insertMany, insertScheduleRow } from '../helpers/schedules.ts';
import { insertShare } from '../helpers/share.ts';
import { addCategory } from '../helpers/share-api.ts';
import { createUsersABC, type TestUser } from '../helpers/users.ts';

const app = createTestApp();
const list = (u: TestUser, qs = '') =>
  request(app).get(`/api/v1/schedules?${qs}`).set('Authorization', `Bearer ${u.accessToken}`);
const ids = (res: request.Response) => (res.body.items as { id: number }[]).map((i) => i.id);

function expectValidation(res: request.Response, field: string, reason: string) {
  expect(res.status).toBe(400);
  expect(res.body.error.code).toBe('VALIDATION_FAILED');
  expect(res.body.error.details).toContainEqual(expect.objectContaining({ field, reason }));
}

describe('schedules list', () => {
  beforeEach(truncateAll);
  afterAll(closePool);

  it('BE-11 인증 없이 목록을 조회하면 401이다', async () => {
    const res = await request(app).get('/api/v1/schedules');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('BE-11 응답은 items와 page(limit·offset·totalCount)이고 Schedule 필드를 모두 가진다', async () => {
    const { A } = await createUsersABC();
    await insertScheduleRow(A.id, null, {
      title: '회의',
      startDate: '2999-01-01',
      endDate: '2999-01-01',
    });
    const res = await list(A);
    expect(res.status).toBe(200);
    expect(res.body.page).toEqual({ limit: 50, offset: 0, totalCount: 1 });
    expect(Object.keys(res.body.items[0]).sort()).toEqual(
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
    expect(res.body.items[0]).toMatchObject({ isReadOnly: false, progressStatus: 'NOT_STARTED' });
  });

  it('BE-11 입력 검증 오류는 400 VALIDATION_FAILED다', async () => {
    const { A } = await createUsersABC();
    expectValidation(await list(A, 'rangeStart=2999-01-01'), 'rangeEnd', 'RANGE_INCOMPLETE');
    expectValidation(
      await list(A, 'rangeStart=2999-01-02&rangeEnd=2999-01-01'),
      'rangeEnd',
      'RANGE_END_BEFORE_START',
    );
    expectValidation(await list(A, 'limit=101'), 'limit', 'INVALID_VALUE');
    expectValidation(await list(A, 'ownerIds=abc'), 'ownerIds', 'INVALID_FORMAT');
    expectValidation(await list(A, 'sort=title'), 'sort', 'INVALID_VALUE');
    const unknown = await list(A, 'foo=1');
    expect(unknown.status).toBe(400);
    expect(unknown.body.error.details).toContainEqual(
      expect.objectContaining({ reason: 'UNKNOWN_FIELD' }),
    );
  });

  it('BR-28 필터 12-01~12-07에 11-30~12-01 일정과 12-07 23:00~12-08 일정은 포함, 12-08~12-09 일정은 제외한다', async () => {
    const { A } = await createUsersABC();
    const a = await insertScheduleRow(A.id, null, {
      title: '걸침 시작',
      startDate: '2999-11-30',
      endDate: '2999-12-01',
    });
    const b = await insertScheduleRow(A.id, null, {
      title: '걸침 끝',
      startDate: '2999-12-07',
      startTime: '23:00',
      endDate: '2999-12-08',
      endTime: '01:00',
    });
    await insertScheduleRow(A.id, null, {
      title: '밖',
      startDate: '2999-12-08',
      endDate: '2999-12-09',
    });
    await insertScheduleRow(A.id, null, {
      title: '앞',
      startDate: '2999-11-29',
      endDate: '2999-11-30',
    });
    const res = await list(A, 'rangeStart=2999-12-01&rangeEnd=2999-12-07');
    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([a, b]);
    expect(res.body.page.totalCount).toBe(2);
  });

  // 시드 9건: id 대소는 삽입 순서(e1 < e2)
  async function seedSort(A: TestUser) {
    const p = (
      title: string,
      startDate: string,
      startTime: string | null,
      endDate: string,
      endTime: string | null,
    ) => insertScheduleRow(A.id, null, { title, startDate, startTime, endDate, endTime });
    const h = await p('시간2', '2999-01-04', '20:00', '2999-01-05', '00:00');
    const d = await p('다', '2999-01-02', '09:00', '2999-01-02', '10:00');
    const i = await p('마', '2999-01-01', '08:00', '2999-01-10', '10:00');
    const e1 = await p('라', '2999-01-03', '09:00', '2999-01-03', '10:00');
    const g = await p('종일', '2999-01-04', null, '2999-01-04', null);
    const a = await p('가', '2999-01-01', '09:00', '2999-01-01', '10:00');
    const e2 = await p('라', '2999-01-03', '09:00', '2999-01-03', '10:00');
    const c = await p('나', '2999-01-02', '09:00', '2999-01-02', '10:00');
    const f = await p('시간', '2999-01-04', '00:00', '2999-01-04', '12:00');
    const b = await p('가', '2999-01-01', '09:00', '2999-01-01', '11:00');
    return { a, b, c, d, e1, e2, f, g, h, i };
  }

  it.each([
    ['start', 'asc', ['i', 'a', 'b', 'c', 'd', 'e1', 'e2', 'f', 'g', 'h']],
    ['start', 'desc', ['h', 'g', 'f', 'e1', 'e2', 'd', 'c', 'b', 'a', 'i']],
    ['end', 'asc', ['a', 'b', 'c', 'd', 'e1', 'e2', 'f', 'g', 'h', 'i']],
    ['end', 'desc', ['i', 'h', 'g', 'f', 'e1', 'e2', 'd', 'c', 'b', 'a']],
  ])('FR-13 정렬 sort=%s direction=%s 결과가 기대 순서와 같다', async (sort, direction, order) => {
    const { A } = await createUsersABC();
    const m = await seedSort(A);
    const res = await list(A, `sort=${sort}&direction=${direction}`);
    expect(ids(res)).toEqual(order.map((k) => m[k as keyof typeof m]));
  });

  it('FR-13 sort·direction 생략 시 시작 오름차순이다', async () => {
    const { A } = await createUsersABC();
    const m = await seedSort(A);
    expect(ids(await list(A))[0]).toBe(m.i);
  });

  it('BR-29 시작이 같으면 종료일시, 그다음 제목, 최종 id 순이다', async () => {
    const { A } = await createUsersABC();
    const m = await seedSort(A);
    const got = ids(await list(A, 'rangeStart=2999-01-01&rangeEnd=2999-01-03'));
    // 가(10시)<가(11시) 종료, 나<다 제목, 라 두 건은 id 순
    expect(got.slice(1)).toEqual([m.a, m.b, m.c, m.d, m.e1, m.e2]);
  });

  it('BR-29 종일 일정은 시작 00:00, 종료는 종료일 다음날 00:00으로 정렬한다', async () => {
    const { A } = await createUsersABC();
    const m = await seedSort(A);
    const notI = (v: number[]) => v.filter((x) => x !== m.i); // 마(01-01~01-10)도 범위와 겹침
    const start = notI(ids(await list(A, 'rangeStart=2999-01-04&rangeEnd=2999-01-04')));
    expect(start).toEqual([m.f, m.g, m.h]); // 시작 00:00 동률 -> 종료 12:00 < 다음날 00:00
    const end = notI(ids(await list(A, 'rangeStart=2999-01-04&rangeEnd=2999-01-04&sort=end')));
    expect(end).toEqual([m.f, m.g, m.h]); // g·h 종료 동률(다음날 00:00) -> 시작 00:00 < 20:00
  });

  async function seedMixed(A: TestUser, B: TestUser) {
    const work = await addCategory(B, '업무');
    await insertShare({
      requesterId: A.id,
      ownerId: B.id,
      status: 'APPROVED',
      categoryIds: [work],
    });
    const seed = (n: number) =>
      Array.from({ length: n }, (_, k) => ({
        title: `일정${k % 3}`,
        startDate: '2999-03-01',
        endDate: '2999-03-01',
      }));
    await insertMany(A.id, null, seed(60));
    await insertMany(B.id, work, seed(60));
  }

  it.each(['asc', 'desc'])(
    'PA-07 일정 120건(내 60 + 공유 60, 시작일 동일 다수)을 limit=50으로 세 페이지 조회하면 id가 겹치지 않고 빠지지 않으며 totalCount=120이고 limit=100 전체 순서와 같다 (%s)',
    async (direction) => {
      const { A, B } = await createUsersABC();
      await seedMixed(A, B);
      const pages: number[] = [];
      for (const offset of [0, 50, 100]) {
        const res = await list(A, `limit=50&offset=${offset}&direction=${direction}`);
        expect(res.status).toBe(200);
        expect(res.body.page).toEqual({ limit: 50, offset, totalCount: 120 });
        pages.push(...ids(res));
      }
      expect(pages).toHaveLength(120);
      expect(new Set(pages).size).toBe(120);
      const whole = [
        ...ids(await list(A, `limit=100&offset=0&direction=${direction}`)),
        ...ids(await list(A, `limit=100&offset=100&direction=${direction}`)),
      ];
      expect(pages).toEqual(whole);
    },
  );

  it('PA-07 진행 상태 필터 후 totalCount와 페이지가 필터 결과 기준이다', async () => {
    const { A } = await createUsersABC();
    // 2000년 일정: 완료=DONE, 미완료=OVERDUE
    for (let k = 0; k < 7; k++) {
      await insertScheduleRow(A.id, null, {
        title: `t${k}`,
        startDate: '2000-01-01',
        endDate: '2000-01-01',
        completed: k < 3,
      });
    }
    await insertScheduleRow(A.id, null, {
      title: '미래',
      startDate: '2999-01-01',
      endDate: '2999-01-01',
    });
    const res = await list(A, 'progressStatuses=OVERDUE&limit=3&offset=2');
    expect(res.body.page).toEqual({ limit: 3, offset: 2, totalCount: 4 });
    expect(res.body.items).toHaveLength(2);
    expect(
      res.body.items.every((i: { progressStatus: string }) => i.progressStatus === 'OVERDUE'),
    ).toBe(true);
  });

  it('PA-07 offset이 totalCount 이상이면 빈 배열이다', async () => {
    const { A } = await createUsersABC();
    await insertScheduleRow(A.id, null, {
      title: 'x',
      startDate: '2999-01-01',
      endDate: '2999-01-01',
    });
    const res = await list(A, 'offset=5');
    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([]);
    expect(res.body.page.totalCount).toBe(1);
  });
});
