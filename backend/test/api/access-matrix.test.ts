import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool, query } from '../../src/db.ts';
import { createTestApp } from '../helpers/app.ts';
import { truncateAll } from '../helpers/db.ts';
import { insertScheduleRow, snapshot } from '../helpers/schedules.ts';
import { insertShare } from '../helpers/share.ts';
import { act, addCategory } from '../helpers/share-api.ts';
import { createUsersABC, type TestUser } from '../helpers/users.ts';

const app = createTestApp();
const bearer = (u: TestUser) => `Bearer ${u.accessToken}`;
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
const call = (m: Method, path: string, u: TestUser, body?: object) => {
  const r = request(app)[m](`/api/v1${path}`).set('Authorization', bearer(u));
  return body ? r.send(body) : r;
};

const PROTECTED: [Method, string][] = [
  ['get', '/categories'],
  ['post', '/categories'],
  ['patch', '/categories/1'],
  ['delete', '/categories/1'],
  ['get', '/categories/1/deletion-impact'],
  ['get', '/schedules'],
  ['post', '/schedules'],
  ['get', '/schedules/1'],
  ['patch', '/schedules/1'],
  ['delete', '/schedules/1'],
  ['post', '/schedules/1/move'],
  ['get', '/occurrences'],
  ['get', '/share-requests'],
  ['post', '/share-requests'],
  ['post', '/share-requests/1/approve'],
  ['post', '/share-requests/1/reject'],
  ['post', '/share-requests/1/cancel'],
  ['post', '/share-requests/1/stop'],
  ['post', '/share-requests/1/unsubscribe'],
  ['put', '/share-requests/1/shared-categories'],
];

const day = { startDate: '2999-12-10', endDate: '2999-12-10' };

describe('access matrix (A·B·C)', () => {
  beforeEach(truncateAll);
  afterAll(closePool);

  it('T-03 보호 경로 목록은 20개다', () => {
    expect(PROTECTED).toHaveLength(20);
  });

  it.each(PROTECTED)('T-03 무토큰 %s %s는 401 UNAUTHENTICATED다', async (m, path) => {
    const res = await request(app)[m](`/api/v1${path}`).send({});
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('T-03 GET /categories는 C 응답에 A·B 카테고리가 없다', async () => {
    const { A, B, C } = await createUsersABC();
    const a = await addCategory(A, 'A만');
    const b = await addCategory(B, 'B만');
    const res = await call('get', '/categories', C);
    expect(res.status).toBe(200);
    const ids = (res.body.items as { id: number }[]).map((i) => i.id);
    expect(ids).not.toContain(a);
    expect(ids).not.toContain(b);
  });

  it('T-03 C가 B의 카테고리를 삭제하면 404 CATEGORY_NOT_FOUND이고 카테고리가 남는다', async () => {
    const { B, C } = await createUsersABC();
    const b = await addCategory(B, 'B만');
    const res = await call('delete', `/categories/${b}`, C);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('CATEGORY_NOT_FOUND');
    expect((await query('SELECT 1 FROM categories WHERE id = $1', [b])).rowCount).toBe(1);
  });

  it('T-03 POST /schedules에 남의 categoryId를 주면 404 CATEGORY_NOT_FOUND다 (A, C가 B 카테고리로)', async () => {
    const { A, B, C } = await createUsersABC();
    const b = await addCategory(B, 'B만');
    for (const u of [A, C]) {
      const res = await call('post', '/schedules', u, { title: 'x', categoryId: b, ...day });
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('CATEGORY_NOT_FOUND');
    }
    expect((await query('SELECT 1 FROM schedules')).rowCount).toBe(0);
  });

  it('T-03 POST /schedules/:id/move는 A·C가 B 일정이면 404 SCHEDULE_NOT_FOUND이고 일정이 그대로다', async () => {
    const { A, B, C } = await createUsersABC();
    const work = await addCategory(B, '업무');
    await insertShare({
      requesterId: A.id,
      ownerId: B.id,
      status: 'APPROVED',
      categoryIds: [work],
    });
    const id = await insertScheduleRow(B.id, work, { title: 'B', ...day });
    const before = await snapshot();
    for (const u of [A, C]) {
      const res = await call('post', `/schedules/${id}/move`, u, {
        occurrenceStartDate: day.startDate,
        targetStartDate: '2999-12-15',
      });
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('SCHEDULE_NOT_FOUND');
    }
    expect(await snapshot()).toEqual(before);
  });

  it.each(['stop', 'unsubscribe'] as const)(
    'T-03 %s 후 A의 캘린더(GET /occurrences)에서 B 회차가 사라진다',
    async (action) => {
      const { A, B, C } = await createUsersABC();
      const work = await addCategory(B, '업무');
      const shareId = await insertShare({
        requesterId: A.id,
        ownerId: B.id,
        status: 'APPROVED',
        categoryIds: [work],
      });
      await insertScheduleRow(B.id, work, { title: 'B', ...day });
      const q = '/occurrences?rangeStart=2999-12-01&rangeEnd=2999-12-31';
      expect((await call('get', q, A)).body.items).toHaveLength(1);
      expect((await call('get', q, C)).body.items).toHaveLength(0);

      const res = await act(action === 'stop' ? B : A, shareId, action);
      expect(res.status).toBe(200);
      expect((await call('get', q, A)).body.items).toHaveLength(0);
    },
  );
});
