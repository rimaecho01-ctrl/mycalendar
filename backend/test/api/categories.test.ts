import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closePool, query } from '../../src/db.ts';
import { createTestApp } from '../helpers/app.ts';
import { truncateAll } from '../helpers/db.ts';
import { insertShare } from '../helpers/share.ts';
import { createUser, createUsersABC, type TestUser } from '../helpers/users.ts';

const app = createTestApp();
const bearer = (u: TestUser) => `Bearer ${u.accessToken}`;
const list = (u: TestUser) =>
  request(app).get('/api/v1/categories').set('Authorization', bearer(u));
const add = (u: TestUser, body: object) =>
  request(app).post('/api/v1/categories').set('Authorization', bearer(u)).send(body);
const rename = (u: TestUser, id: number | string, body: object) =>
  request(app).patch(`/api/v1/categories/${id}`).set('Authorization', bearer(u)).send(body);

async function defaultId(u: TestUser): Promise<number> {
  const { rows } = await query<{ id: number }>(
    'SELECT id FROM categories WHERE owner_id = $1 AND is_default',
    [u.id],
  );
  return Number(rows[0]!.id);
}
const nameOf = async (id: number) =>
  (await query<{ name: string }>('SELECT name FROM categories WHERE id = $1', [id])).rows[0]!.name;

describe('categories', () => {
  beforeEach(truncateAll);
  afterAll(closePool);

  it("FR-04 '업무' 추가 뒤 ' 업무 '은 409 CATEGORY_NAME_DUPLICATE다", async () => {
    const { A } = await createUsersABC();
    expect((await add(A, { name: '업무' })).status).toBe(201);
    const res = await add(A, { name: ' 업무 ' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CATEGORY_NAME_DUPLICATE');
  });

  it("FR-04 'UPPER' 뒤 'upper'는 409다", async () => {
    const { A } = await createUsersABC();
    await add(A, { name: 'UPPER' });
    const res = await add(A, { name: 'upper' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CATEGORY_NAME_DUPLICATE');
  });

  it("FR-04 '기본'과 같은 이름(대소문자 무관 포함)은 409다", async () => {
    const { A } = await createUsersABC();
    const res = await add(A, { name: '기본' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CATEGORY_NAME_DUPLICATE');
    await add(A, { name: 'Work' });
    expect((await add(A, { name: 'WORK' })).status).toBe(409);
  });

  it('FR-04 다른 사용자는 같은 이름을 쓸 수 있다', async () => {
    const { A, B } = await createUsersABC();
    expect((await add(A, { name: '업무' })).status).toBe(201);
    expect((await add(B, { name: '업무' })).status).toBe(201);
  });

  it('FR-04 이름 변경도 다른 카테고리와 같은 이름이면 409다', async () => {
    const { A } = await createUsersABC();
    await add(A, { name: '업무' });
    const x = await add(A, { name: '개인' });
    const res = await rename(A, x.body.id, { name: '업무' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CATEGORY_NAME_DUPLICATE');
    expect(await nameOf(x.body.id)).toBe('개인');
  });

  it('FR-04 21자 이름은 400 TOO_LONG이다', async () => {
    const { A } = await createUsersABC();
    const res = await add(A, { name: '가'.repeat(21) });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.details).toContainEqual(
      expect.objectContaining({ field: 'name', reason: 'TOO_LONG' }),
    );
  });

  it('FR-04 이모지 포함 20자 이름은 201이다', async () => {
    const { A } = await createUsersABC();
    expect((await add(A, { name: '😀'.repeat(10) + '가'.repeat(10) })).status).toBe(201);
    expect((await add(A, { name: '👨‍👩‍👧' + '나'.repeat(19) })).status).toBe(201);
  });

  it("BR-05 '기본' 카테고리 이름 변경은 409 DEFAULT_CATEGORY_IMMUTABLE이고 이름이 그대로다", async () => {
    const { A } = await createUsersABC();
    const id = await defaultId(A);
    const res = await rename(A, id, { name: '바꿈' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DEFAULT_CATEGORY_IMMUTABLE');
    expect(await nameOf(id)).toBe('기본');
  });

  it("BR-05 '기본'을 다른 카테고리 이름으로 바꾸려 해도 DEFAULT_CATEGORY_IMMUTABLE이다", async () => {
    const { A } = await createUsersABC();
    await add(A, { name: '업무' });
    const res = await rename(A, await defaultId(A), { name: '업무' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DEFAULT_CATEGORY_IMMUTABLE');
  });

  it('T-03 B의 카테고리를 A·C가 이름 변경하면 404이고 B의 이름은 그대로다', async () => {
    const { A, B, C } = await createUsersABC();
    const b = await add(B, { name: 'B것' });
    for (const u of [A, C]) {
      const res = await rename(u, b.body.id, { name: '탈취' });
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('CATEGORY_NOT_FOUND');
    }
    expect(await nameOf(b.body.id)).toBe('B것');
    // B의 기본 카테고리도 남에게는 409가 아니라 404(존재 숨김)
    expect((await rename(A, await defaultId(B), { name: 'x' })).status).toBe(404);
  });

  it('T-03 목록에는 자기 카테고리만 나온다', async () => {
    const { A, B, C } = await createUsersABC();
    await add(A, { name: 'A1' });
    await add(B, { name: 'B1' });
    await add(B, { name: 'B2' });
    const expected = { A: ['기본', 'A1'], B: ['기본', 'B1', 'B2'], C: ['기본'] };
    for (const [key, u] of Object.entries({ A, B, C })) {
      const res = await list(u);
      expect(res.status).toBe(200);
      expect(res.body.items.map((c: { name: string }) => c.name)).toEqual(
        expected[key as 'A' | 'B' | 'C'],
      );
    }
  });

  it('PA-06 승인 공유 2건에 포함된 카테고리의 sharedCount가 2다 (REQUESTED·STOPPED는 세지 않음)', async () => {
    const { A, B, C } = await createUsersABC();
    const D = await createUser({ email: 'd@example.com', displayName: 'D' });
    const cat = (await add(B, { name: '공유용' })).body.id as number;
    const bDefault = await defaultId(B);
    const mk = (requesterId: number | TestUser, status: 'REQUESTED' | 'APPROVED' | 'STOPPED') =>
      insertShare({
        requesterId: typeof requesterId === 'number' ? requesterId : requesterId.id,
        ownerId: B.id,
        status,
        categoryIds: [cat],
      });
    await mk(A, 'APPROVED');
    await mk(C, 'APPROVED');
    await mk(D, 'REQUESTED');
    await mk(A, 'STOPPED');
    const res = await list(B);
    const byId = new Map(res.body.items.map((c: { id: number; sharedCount: number }) => [c.id, c]));
    expect((byId.get(cat) as { sharedCount: number }).sharedCount).toBe(2);
    expect((byId.get(bDefault) as { sharedCount: number }).sharedCount).toBe(0);
    const patched = await rename(B, cat, { name: '공유용2' });
    expect(patched.status).toBe(200);
    expect(patched.body.sharedCount).toBe(2);
  });

  it("FR-04 목록은 '기본'이 먼저, 그다음 생성 순이다", async () => {
    const { A } = await createUsersABC();
    await add(A, { name: 'ㄴ' });
    await add(A, { name: 'ㄱ' });
    await add(A, { name: 'ㄷ' });
    const res = await list(A);
    expect(res.body.items.map((c: { name: string }) => c.name)).toEqual(['기본', 'ㄴ', 'ㄱ', 'ㄷ']);
    expect(res.body.items[0].isDefault).toBe(true);
  });

  it('FR-04 POST 201 응답은 Category 6개 필드이고 Location 헤더가 있다', async () => {
    const { A } = await createUsersABC();
    const res = await add(A, { name: '업무' });
    expect(res.status).toBe(201);
    expect(Object.keys(res.body).sort()).toEqual(
      ['createdAt', 'id', 'isDefault', 'name', 'sharedCount', 'updatedAt'].sort(),
    );
    expect(res.body).toMatchObject({ name: '업무', isDefault: false, sharedCount: 0 });
    expect(res.body.createdAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+09:00$/);
    expect(res.body.updatedAt).toMatch(/\+09:00$/);
    expect(res.headers.location).toBe(`/api/v1/categories/${res.body.id}`);
  });

  it('BR-47 이름은 trim해서 저장된다', async () => {
    const { A } = await createUsersABC();
    const res = await add(A, { name: '  업무  ' });
    expect(res.body.name).toBe('업무');
    expect(await nameOf(res.body.id)).toBe('업무');
  });

  it('BR-47 빈 이름·공백 이름은 400 BLANK다', async () => {
    const { A } = await createUsersABC();
    for (const name of ['', '   ']) {
      const res = await add(A, { name });
      expect(res.status).toBe(400);
      expect(res.body.error.details).toContainEqual(
        expect.objectContaining({ field: 'name', reason: 'BLANK' }),
      );
    }
  });

  it('FR-04 자기 이름을 대소문자만 바꿔 변경하면 200이다', async () => {
    const { A } = await createUsersABC();
    const c = await add(A, { name: 'work' });
    const res = await rename(A, c.body.id, { name: 'WORK' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('WORK');
  });

  it('FR-04 없는 ID·숫자 아닌 ID 이름 변경은 404다', async () => {
    const { A } = await createUsersABC();
    for (const id of ['999999', 'abc', '0', '-1', '1.5']) {
      const res = await rename(A, id, { name: 'x' });
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('CATEGORY_NOT_FOUND');
    }
  });

  it('S-08 정의되지 않은 필드는 400 UNKNOWN_FIELD다', async () => {
    const { A } = await createUsersABC();
    const res = await add(A, { name: 'x', isDefault: true });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toContainEqual(
      expect.objectContaining({ field: 'isDefault', reason: 'UNKNOWN_FIELD' }),
    );
  });

  it('T-03 토큰 없이 401이다', async () => {
    await createUsersABC();
    expect((await request(app).get('/api/v1/categories')).status).toBe(401);
    expect((await request(app).post('/api/v1/categories').send({ name: 'x' })).status).toBe(401);
    expect((await request(app).patch('/api/v1/categories/1').send({ name: 'x' })).status).toBe(401);
  });

  it('DQ-10 이름 변경 시 updatedAt이 바뀐다', async () => {
    const { A } = await createUsersABC();
    const c = await add(A, { name: 'old' });
    await query("UPDATE categories SET updated_at = '2000-01-01T00:00:00Z' WHERE id = $1", [
      c.body.id,
    ]);
    const res = await rename(A, c.body.id, { name: 'new' });
    expect(res.status).toBe(200);
    expect(res.body.updatedAt).not.toMatch(/^2000-/);
    const { rows } = await query<{ ok: boolean }>(
      "SELECT updated_at > '2000-01-02' AS ok FROM categories WHERE id = $1",
      [c.body.id],
    );
    expect(rows[0]!.ok).toBe(true);
  });
});
