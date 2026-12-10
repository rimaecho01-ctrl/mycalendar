import request from 'supertest';
import { query } from '../../src/db.ts';
import { createTestApp } from './app.ts';
import type { TestUser } from './users.ts';

export const app = createTestApp();
const bearer = (u: TestUser) => `Bearer ${u.accessToken}`;

export const createShare = (u: TestUser, body: object) =>
  request(app).post('/api/v1/share-requests').set('Authorization', bearer(u)).send(body);

export const act = (
  u: TestUser,
  id: number | string,
  action: 'approve' | 'reject' | 'cancel' | 'stop' | 'unsubscribe',
  body?: object,
) => {
  const r = request(app)
    .post(`/api/v1/share-requests/${id}/${action}`)
    .set('Authorization', bearer(u));
  return body ? r.send(body) : r;
};

export const listShares = (u: TestUser, qs: string) =>
  request(app).get(`/api/v1/share-requests?${qs}`).set('Authorization', bearer(u));

export async function defaultCategoryId(u: TestUser): Promise<number> {
  const { rows } = await query<{ id: number }>(
    'SELECT id FROM categories WHERE owner_id = $1 AND is_default',
    [u.id],
  );
  return Number(rows[0]!.id);
}

export async function addCategory(u: TestUser, name: string): Promise<number> {
  const { rows } = await query<{ id: number }>(
    'INSERT INTO categories (owner_id, name) VALUES ($1, $2) RETURNING id',
    [u.id, name],
  );
  return Number(rows[0]!.id);
}

export async function shareRow(id: number) {
  const { rows } = await query<{
    status: string;
    decided_at: Date | null;
    ended_at: Date | null;
    requested_at: Date;
  }>('SELECT status, decided_at, ended_at, requested_at FROM share_requests WHERE id = $1', [id]);
  return rows[0]!;
}

export async function categoryRowCount(id: number): Promise<number> {
  const { rows } = await query<{ n: number }>(
    'SELECT count(*)::int AS n FROM share_request_categories WHERE share_request_id = $1',
    [id],
  );
  return Number(rows[0]!.n);
}

export const FIELDS = [
  'id',
  'requesterId',
  'requester',
  'ownerId',
  'owner',
  'reason',
  'status',
  'sharedCategoryIds',
  'requestedAt',
  'decidedAt',
  'endedAt',
].sort();
