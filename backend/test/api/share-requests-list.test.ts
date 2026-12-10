import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool } from '../../src/db.ts';
import { truncateAll } from '../helpers/db.ts';
import { insertShareAny, type AnyShareSeed } from '../helpers/share.ts';
import { app, defaultCategoryId, FIELDS, listShares } from '../helpers/share-api.ts';
import { createUser, createUsersABC } from '../helpers/users.ts';

type Item = { id: number; status: string; sharedCategoryIds: number[] | null };
const items = (res: request.Response) => res.body.items as Item[];
const ids = (res: request.Response) => items(res).map((i) => i.id);
const T = (h: number) => `2026-03-01T${String(h).padStart(2, '0')}:00:00+09:00`;

describe('share-requests list', () => {
  beforeEach(truncateAll);
  afterAll(closePool);

  /** 요청자 n명이 모두 B에게 보낸 6개 상태 요청(활성 쌍 중복 방지로 요청자를 나눈다). */
  async function sixStates() {
    const { A, B, C } = await createUsersABC();
    const cat = await defaultCategoryId(B);
    const statuses: AnyShareSeed['status'][] = [
      'REQUESTED',
      'APPROVED',
      'REJECTED',
      'CANCELLED',
      'STOPPED',
      'UNSUBSCRIBED',
    ];
    const byStatus: Record<string, number> = {};
    for (const [i, status] of statuses.entries()) {
      const r = i === 0 ? A : await createUser();
      byStatus[status] = await insertShareAny({
        requesterId: r.id,
        ownerId: B.id,
        status,
        categoryIds: ['APPROVED', 'STOPPED'].includes(status) ? [cat] : [],
        requestedAt: T(i + 1),
      });
    }
    return { A, B, C, cat, byStatus };
  }

  it('FR-20 6개 상태가 모두 목록에 그대로 나온다', async () => {
    const { B } = await sixStates();
    const res = await listShares(B, 'role=owner');
    expect(res.status).toBe(200);
    expect(
      items(res)
        .map((i) => i.status)
        .sort(),
    ).toEqual(['APPROVED', 'CANCELLED', 'REJECTED', 'REQUESTED', 'STOPPED', 'UNSUBSCRIBED'].sort());
    for (const it of res.body.items) expect(Object.keys(it).sort()).toEqual(FIELDS);
  });

  it('FR-20 status 필터는 OR이다(status=A&status=B)', async () => {
    const { B } = await sixStates();
    const res = await listShares(B, 'role=owner&status=APPROVED&status=STOPPED');
    expect(res.status).toBe(200);
    expect(
      items(res)
        .map((i) => i.status)
        .sort(),
    ).toEqual(['APPROVED', 'STOPPED']);
    const one = await listShares(B, 'role=owner&status=REJECTED');
    expect(items(one).map((i) => i.status)).toEqual(['REJECTED']);
  });

  it('FR-20 status 생략 시 전체', async () => {
    const { B } = await sixStates();
    expect(items(await listShares(B, 'role=owner'))).toHaveLength(6);
  });

  it('SCR-13 받은 목록은 요청됨이 먼저, 그다음 요청 시각 내림차순이다', async () => {
    const { B } = await createUsersABC();
    const mk = async (status: AnyShareSeed['status'], h: number) =>
      insertShareAny({
        requesterId: (await createUser()).id,
        ownerId: B.id,
        status,
        categoryIds: status === 'APPROVED' ? [await defaultCategoryId(B)] : [],
        requestedAt: T(h),
      });
    const approvedNew = await mk('APPROVED', 10);
    const reqOld = await mk('REQUESTED', 1);
    const rejected = await mk('REJECTED', 5);
    const reqMid = await mk('REQUESTED', 3);
    const res = await listShares(B, 'role=owner');
    expect(ids(res)).toEqual([reqMid, reqOld, approvedNew, rejected]);
  });

  it('SCR-13 요청 시각이 같으면 id 내림차순이다', async () => {
    const { B } = await createUsersABC();
    const made: number[] = [];
    for (let i = 0; i < 3; i++)
      made.push(
        await insertShareAny({
          requesterId: (await createUser()).id,
          ownerId: B.id,
          status: 'REQUESTED',
          requestedAt: T(2),
        }),
      );
    expect(ids(await listShares(B, 'role=owner'))).toEqual([...made].reverse());
  });

  it('SCR-13 보낸 목록은 요청 시각 내림차순이다', async () => {
    const { A, B, C } = await createUsersABC();
    const D = await createUser();
    const x = await insertShareAny({
      requesterId: A.id,
      ownerId: B.id,
      status: 'REQUESTED',
      requestedAt: T(1),
    });
    const y = await insertShareAny({
      requesterId: A.id,
      ownerId: C.id,
      status: 'REJECTED',
      requestedAt: T(9),
    });
    const z = await insertShareAny({
      requesterId: A.id,
      ownerId: D.id,
      status: 'REQUESTED',
      requestedAt: T(5),
    });
    expect(ids(await listShares(A, 'role=requester'))).toEqual([y, z, x]);
  });

  it('W-09 요청자 쪽 공유 관리 행에 소유자의 카테고리 정보가 없다(sharedCategoryIds null)', async () => {
    const { A, B } = await createUsersABC();
    await insertShareAny({
      requesterId: A.id,
      ownerId: B.id,
      status: 'APPROVED',
      categoryIds: [await defaultCategoryId(B)],
    });
    const res = await listShares(A, 'role=requester&status=APPROVED');
    expect(items(res)).toHaveLength(1);
    expect(items(res)[0]!.sharedCategoryIds).toBeNull();
  });

  it('APQ-12 소유자가 보는 APPROVED 행에는 선택한 카테고리 id가 있다', async () => {
    const { A, B } = await createUsersABC();
    const cat = await defaultCategoryId(B);
    await insertShareAny({
      requesterId: A.id,
      ownerId: B.id,
      status: 'APPROVED',
      categoryIds: [cat],
    });
    const res = await listShares(B, 'role=owner&status=APPROVED');
    expect(items(res)[0]!.sharedCategoryIds).toEqual([cat]);
  });

  it('APQ-12 소유자가 보는 끝난 요청은 null이다', async () => {
    const { A, B } = await createUsersABC();
    const cat = await defaultCategoryId(B);
    await insertShareAny({
      requesterId: A.id,
      ownerId: B.id,
      status: 'STOPPED',
      categoryIds: [cat],
    });
    const res = await listShares(B, 'role=owner');
    expect(items(res)[0]!.sharedCategoryIds).toBeNull();
  });

  it('T-03 C의 목록에 A↔B 요청이 나오지 않는다', async () => {
    const { A, B, C } = await createUsersABC();
    await insertShareAny({ requesterId: A.id, ownerId: B.id, status: 'REQUESTED' });
    for (const role of ['requester', 'owner'])
      expect((await listShares(C, `role=${role}`)).body).toEqual({ items: [] });
    expect(items(await listShares(A, 'role=requester'))).toHaveLength(1);
    expect(items(await listShares(B, 'role=owner'))).toHaveLength(1);
    expect(items(await listShares(A, 'role=owner'))).toHaveLength(0);
    expect(items(await listShares(B, 'role=requester'))).toHaveLength(0);
  });

  it('F-12 행에 상대 표시 이름·이메일·시각이 +09:00로 나온다', async () => {
    const { A, B } = await createUsersABC();
    await insertShareAny({
      requesterId: A.id,
      ownerId: B.id,
      status: 'REQUESTED',
      requestedAt: T(7),
    });
    const row = (await listShares(A, 'role=requester')).body.items[0];
    expect(row.owner).toEqual({ id: B.id, email: B.email, displayName: B.displayName });
    expect(row.requester).toEqual({ id: A.id, email: A.email, displayName: A.displayName });
    expect(row.requestedAt).toBe(T(7));
  });

  it('BR-31 role=requester&status=APPROVED는 공유 중인 소유자만', async () => {
    const { A, B, C } = await createUsersABC();
    await insertShareAny({ requesterId: A.id, ownerId: B.id, status: 'APPROVED' });
    await insertShareAny({ requesterId: A.id, ownerId: C.id, status: 'REQUESTED' });
    const res = await listShares(A, 'role=requester&status=APPROVED');
    expect(items(res)).toHaveLength(1);
    expect(res.body.items[0].owner.id).toBe(B.id);
  });

  it('W-08 role=owner&status=REQUESTED 개수 = 대기 건수', async () => {
    const { B } = await sixStates();
    const extra = await createUser();
    await insertShareAny({ requesterId: extra.id, ownerId: B.id, status: 'REQUESTED' });
    expect(items(await listShares(B, 'role=owner&status=REQUESTED'))).toHaveLength(2);
  });

  it('FR-20 role 누락은 400 REQUIRED다', async () => {
    const { A } = await createUsersABC();
    const res = await listShares(A, '');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.details).toContainEqual(
      expect.objectContaining({ field: 'role', reason: 'REQUIRED' }),
    );
  });

  it('FR-20 status 잘못된 값은 400이다', async () => {
    const { A } = await createUsersABC();
    const res = await listShares(A, 'role=owner&status=NOPE');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('L-11 미인증은 401이다', async () => {
    const res = await request(app).get('/api/v1/share-requests?role=owner');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });
});
