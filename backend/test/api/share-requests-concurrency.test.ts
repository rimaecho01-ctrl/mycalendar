import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool, query } from '../../src/db.ts';
import { truncateAll } from '../helpers/db.ts';
import { insertShareAny } from '../helpers/share.ts';
import {
  act,
  addCategory,
  categoryRowCount,
  createShare,
  defaultCategoryId,
  shareRow,
} from '../helpers/share-api.ts';
import { createUsersABC } from '../helpers/users.ts';

const sorted = (rs: { status: number }[]) => rs.map((r) => r.status).sort((a, b) => a - b);

describe('share-requests concurrency', () => {
  beforeEach(truncateAll);
  afterAll(closePool);

  it('T-06 같은 A→B 요청 2건을 동시에 보내면 1건만 생성되고 다른 1건은 409다', async () => {
    for (let round = 0; round < 5; round++) {
      await truncateAll();
      const { A, B } = await createUsersABC();
      const rs = await Promise.all([
        createShare(A, { ownerEmail: B.email, reason: 'x' }),
        createShare(A, { ownerEmail: B.email, reason: 'x' }),
      ]);
      expect(sorted(rs)).toEqual([201, 409]);
      expect(rs.find((r) => r.status === 409)!.body.error.code).toBe('SHARE_REQUEST_DUPLICATE');
      const { rows } = await query<{ n: number }>(
        'SELECT count(*)::int AS n FROM share_requests WHERE requester_id = $1 AND owner_id = $2',
        [A.id, B.id],
      );
      expect(Number(rows[0]!.n)).toBe(1);
    }
  });

  it('T-06 같은 요청에 B의 승인과 A의 취소를 동시에 보내면 정확히 하나만 성공하고 다른 하나는 409다, 승인이 졌으면 공유 카테고리 행이 없다', async () => {
    const { A, B } = await createUsersABC();
    const cat = await defaultCategoryId(B);
    for (let round = 0; round < 10; round++) {
      const id = await insertShareAny({ requesterId: A.id, ownerId: B.id, status: 'REQUESTED' });
      const rs = await Promise.all([
        act(B, id, 'approve', { sharedCategoryIds: [cat] }),
        act(A, id, 'cancel'),
      ]);
      expect(sorted(rs)).toEqual([200, 409]);
      expect(rs.find((r) => r.status === 409)!.body.error.code).toBe(
        'SHARE_REQUEST_ALREADY_PROCESSED',
      );
      const { status } = await shareRow(id);
      expect(await categoryRowCount(id)).toBe(status === 'APPROVED' ? 1 : 0);
      expect(['APPROVED', 'CANCELLED']).toContain(status);
      // 다음 라운드의 활성 쌍 충돌 방지
      await query(
        "UPDATE share_requests SET status = 'CANCELLED', decided_at = COALESCE(decided_at, now()), ended_at = NULL WHERE id = $1",
        [id],
      );
    }
  });

  it('BE-09 취소 후 승인은 409이고 공유 행이 0이다(순차)', async () => {
    const { A, B } = await createUsersABC();
    const cat = await defaultCategoryId(B);
    const id = await insertShareAny({ requesterId: A.id, ownerId: B.id, status: 'REQUESTED' });
    expect((await act(A, id, 'cancel')).status).toBe(200);
    const res = await act(B, id, 'approve', { sharedCategoryIds: [cat] });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SHARE_REQUEST_ALREADY_PROCESSED');
    expect(await categoryRowCount(id)).toBe(0);
    expect((await shareRow(id)).status).toBe('CANCELLED');
  });

  it('BE-09 승인 후 취소는 409이고 공유 행이 1이다(순차)', async () => {
    const { A, B } = await createUsersABC();
    const cat = await defaultCategoryId(B);
    const id = await insertShareAny({ requesterId: A.id, ownerId: B.id, status: 'REQUESTED' });
    expect((await act(B, id, 'approve', { sharedCategoryIds: [cat] })).status).toBe(200);
    const res = await act(A, id, 'cancel');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SHARE_REQUEST_ALREADY_PROCESSED');
    expect(await categoryRowCount(id)).toBe(1);
    expect((await shareRow(id)).status).toBe('APPROVED');
  });

  it('BE-09 승인 vs 승인 동시 2건은 하나만 200, 공유 행은 선택 수만큼', async () => {
    const { A, B } = await createUsersABC();
    const cat = await defaultCategoryId(B);
    const extra = await addCategory(B, '업무');
    for (let round = 0; round < 5; round++) {
      const id = await insertShareAny({ requesterId: A.id, ownerId: B.id, status: 'REQUESTED' });
      const rs = await Promise.all([
        act(B, id, 'approve', { sharedCategoryIds: [cat, extra] }),
        act(B, id, 'approve', { sharedCategoryIds: [cat, extra] }),
      ]);
      expect(sorted(rs)).toEqual([200, 409]);
      expect(await categoryRowCount(id)).toBe(2);
      await query("UPDATE share_requests SET status = 'CANCELLED', ended_at = NULL WHERE id = $1", [
        id,
      ]);
    }
  });

  it('BE-09 동시 중지와 해지는 하나만 성공하고 나머지는 409다', async () => {
    const { A, B } = await createUsersABC();
    const id = await insertShareAny({ requesterId: A.id, ownerId: B.id, status: 'APPROVED' });
    const rs = await Promise.all([act(B, id, 'stop'), act(A, id, 'unsubscribe')]);
    expect(sorted(rs)).toEqual([200, 409]);
    expect(['STOPPED', 'UNSUBSCRIBED']).toContain((await shareRow(id)).status);
  });

  it('A-9 삭제된 카테고리로 승인하면 404이고 요청은 REQUESTED로 남는다', async () => {
    const { A, B } = await createUsersABC();
    const cat = await addCategory(B, '곧삭제');
    const id = await insertShareAny({ requesterId: A.id, ownerId: B.id, status: 'REQUESTED' });
    await query('DELETE FROM categories WHERE id = $1', [cat]);
    const res = await act(B, id, 'approve', { sharedCategoryIds: [cat] });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('CATEGORY_NOT_FOUND');
    expect((await shareRow(id)).status).toBe('REQUESTED');
    expect(await categoryRowCount(id)).toBe(0);
  });
});
