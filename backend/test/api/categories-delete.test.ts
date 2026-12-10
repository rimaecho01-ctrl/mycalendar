import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, test, vi } from 'vitest';
import { closePool, query } from '../../src/db.ts';
import * as categoriesRepo from '../../src/modules/categories/categories.repo.ts';
import * as schedulesRepo from '../../src/modules/schedules/schedules.repo.ts';
import * as shareRepo from '../../src/modules/share-requests/share-requests.repo.ts';
import { createTestApp } from '../helpers/app.ts';
import { truncateAll } from '../helpers/db.ts';
import { insertMany, insertScheduleRow, snapshot } from '../helpers/schedules.ts';
import { insertShare } from '../helpers/share.ts';
import {
  addCategory,
  categoryRowCount,
  defaultCategoryId,
  shareRow,
} from '../helpers/share-api.ts';
import { createUsersABC, type TestUser } from '../helpers/users.ts';

const app = createTestApp();
const bearer = (u: TestUser) => `Bearer ${u.accessToken}`;
const del = (u: TestUser, id: number | string) =>
  request(app).delete(`/api/v1/categories/${id}`).set('Authorization', bearer(u));
const list = (u: TestUser) => request(app).get('/api/v1/schedules').set('Authorization', bearer(u));
const categoryIdsOf = async (ownerId: number) =>
  (
    await query<{ id: number; category_id: number }>(
      'SELECT id, category_id FROM schedules WHERE owner_id = $1 ORDER BY id',
      [ownerId],
    )
  ).rows.map((r) => [Number(r.id), Number(r.category_id)]);
const day = { startDate: '2999-05-01', endDate: '2999-05-01' };
const three = ['a', 'b', 'c'].map((title) => ({ title, ...day }));

describe('categories delete', () => {
  beforeEach(truncateAll);
  afterAll(closePool);
  afterEach(() => vi.restoreAllMocks());

  it('BR-37 BR-38 B가 업무만 A에게 공유하고 업무에 일정 3건이 있을 때 업무를 삭제하면 3건은 기본으로 이동하고 일정은 남고, 공유는 STOPPED·ended_at 채움·decided_at 유지, A의 재조회에서 B 일정 0건이다', async () => {
    const { A, B } = await createUsersABC();
    const work = await addCategory(B, '업무');
    const def = await defaultCategoryId(B);
    const shareId = await insertShare({
      requesterId: A.id,
      ownerId: B.id,
      status: 'APPROVED',
      categoryIds: [work],
    });
    const ids = await insertMany(B.id, work, three);
    const before = await shareRow(shareId);
    const updatedBefore = (await query('SELECT id, updated_at FROM schedules ORDER BY id')).rows;
    expect((await list(A)).body.items).toHaveLength(3);

    const res = await del(B, work);
    expect(res.status).toBe(204);
    expect(res.text).toBe('');

    expect(await categoryIdsOf(B.id)).toEqual(ids.map((id) => [id, def]));
    expect((await query('SELECT 1 FROM categories WHERE id = $1', [work])).rowCount).toBe(0);
    const after = await shareRow(shareId);
    expect(after.status).toBe('STOPPED');
    expect(after.ended_at).not.toBeNull();
    expect(after.decided_at).toEqual(before.decided_at);
    expect(await categoryRowCount(shareId)).toBe(0);
    expect((await list(A)).body.items).toHaveLength(0);
    // 시스템 이동은 사용자 수정이 아니므로 updated_at 유지([가정])
    expect((await query('SELECT id, updated_at FROM schedules ORDER BY id')).rows).toEqual(
      updatedBefore,
    );
  });

  it('BR-38 업무+개인 둘 다 공유한 공유는 업무 삭제 후에도 APPROVED이고 share_request_categories에서 업무만 빠지며 A는 개인 일정만 본다', async () => {
    const { A, B } = await createUsersABC();
    const work = await addCategory(B, '업무');
    const personal = await addCategory(B, '개인');
    const shareId = await insertShare({
      requesterId: A.id,
      ownerId: B.id,
      status: 'APPROVED',
      categoryIds: [work, personal],
    });
    await insertScheduleRow(B.id, work, { title: '업무일', ...day });
    const p = await insertScheduleRow(B.id, personal, { title: '개인일', ...day });

    expect((await del(B, work)).status).toBe(204);

    const row = await shareRow(shareId);
    expect(row.status).toBe('APPROVED');
    expect(row.ended_at).toBeNull();
    const { rows } = await query<{ category_id: number }>(
      'SELECT category_id FROM share_request_categories WHERE share_request_id = $1',
      [shareId],
    );
    expect(rows.map((r) => Number(r.category_id))).toEqual([personal]);
    expect((await list(A)).body.items.map((i: { id: number }) => i.id)).toEqual([p]);
  });

  it('BR-05 기본 카테고리 삭제는 409 DEFAULT_CATEGORY_IMMUTABLE이고 아무것도 바뀌지 않는다', async () => {
    const { A, B } = await createUsersABC();
    const def = await defaultCategoryId(B);
    const work = await addCategory(B, '업무');
    await insertShare({
      requesterId: A.id,
      ownerId: B.id,
      status: 'APPROVED',
      categoryIds: [def, work],
    });
    await insertScheduleRow(B.id, def, { title: 'x', ...day });
    const before = await snapshot();
    const res = await del(B, def);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DEFAULT_CATEGORY_IMMUTABLE');
    expect(await snapshot()).toEqual(before);
  });

  it('BR-05 없는 id·잘못된 id·이미 삭제한 id는 404 CATEGORY_NOT_FOUND다', async () => {
    const { B } = await createUsersABC();
    for (const id of ['999999', 'abc', '0', '-1']) {
      const res = await del(B, id);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('CATEGORY_NOT_FOUND');
    }
    const work = await addCategory(B, '업무');
    expect((await del(B, work)).status).toBe(204);
    const again = await del(B, work);
    expect(again.status).toBe(404);
    expect(again.body.error.code).toBe('CATEGORY_NOT_FOUND');
  });

  it('BE-13 인증 없으면 401이다', async () => {
    const res = await request(app).delete('/api/v1/categories/1');
    expect(res.status).toBe(401);
  });

  it('T-03 A가 B의 카테고리를 삭제하면 404이고 B 데이터는 그대로다', async () => {
    const { A, B, C } = await createUsersABC();
    const work = await addCategory(B, '업무');
    await insertShare({
      requesterId: A.id,
      ownerId: B.id,
      status: 'APPROVED',
      categoryIds: [work],
    });
    await insertScheduleRow(B.id, work, { title: 'x', ...day });
    const before = await snapshot();
    for (const u of [A, C]) {
      const res = await del(u, work);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('CATEGORY_NOT_FOUND');
    }
    expect(await snapshot()).toEqual(before);
  });

  const targets = [
    ['moveSchedulesToDefault', schedulesRepo],
    ['deleteCategory', categoriesRepo],
    ['stopOrphanedShares', shareRepo],
  ] as const;

  test.each(targets)('NFR-06 트랜잭션 중간 오류(%s 직후)면 모두 롤백된다', async (name, mod) => {
    const { A, B } = await createUsersABC();
    const work = await addCategory(B, '업무');
    const shareId = await insertShare({
      requesterId: A.id,
      ownerId: B.id,
      status: 'APPROVED',
      categoryIds: [work],
    });
    await insertMany(B.id, work, three);
    const before = await snapshot();

    // 원본을 실행해 DB를 실제로 바꾼 뒤 throw -> 롤백이 되어야 한다
    const m = mod as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
    const orig = m[name]!;
    vi.spyOn(m, name).mockImplementationOnce(async (...a: unknown[]) => {
      await orig(...a);
      throw new Error('boom');
    });

    const res = await del(B, work);
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');

    expect(await snapshot()).toEqual(before);
    const row = await shareRow(shareId);
    expect(row.status).toBe('APPROVED');
    expect(row.ended_at).toBeNull();
    expect(await categoryRowCount(shareId)).toBe(1);
    expect((await categoryIdsOf(B.id)).every(([, c]) => c === work)).toBe(true);
  });
});
