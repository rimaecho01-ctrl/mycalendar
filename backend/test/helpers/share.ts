import { query } from '../../src/db.ts';

export type ShareSeed = {
  requesterId: number;
  ownerId: number;
  status: 'REQUESTED' | 'APPROVED' | 'STOPPED';
  categoryIds: number[];
};

/** share_requests + share_request_categories를 SQL로 직접 넣는다(상태 제약 충족). */
export async function insertShare(s: ShareSeed): Promise<number> {
  const decided = s.status === 'REQUESTED' ? 'NULL' : 'now()';
  const ended = s.status === 'STOPPED' ? 'now()' : 'NULL';
  const { rows } = await query<{ id: number }>(
    `INSERT INTO share_requests (requester_id, owner_id, reason, status, decided_at, ended_at)
     VALUES ($1, $2, '보고 싶어요', $3, ${decided}, ${ended}) RETURNING id`,
    [s.requesterId, s.ownerId, s.status],
  );
  const id = Number(rows[0]!.id);
  for (const c of s.categoryIds) {
    await query(
      'INSERT INTO share_request_categories (share_request_id, category_id) VALUES ($1, $2)',
      [id, c],
    );
  }
  return id;
}

export type AnyShareSeed = {
  requesterId: number;
  ownerId: number;
  status: 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'STOPPED' | 'UNSUBSCRIBED';
  categoryIds?: number[];
  /** ISO 문자열. 생략하면 DB now(). */
  requestedAt?: string;
};

/** 6개 상태 모두 시드한다(상태별 시각 제약 충족). */
export async function insertShareAny(s: AnyShareSeed): Promise<number> {
  const decided = s.status === 'REQUESTED' ? 'NULL' : 'now()';
  const ended = s.status === 'STOPPED' || s.status === 'UNSUBSCRIBED' ? 'now()' : 'NULL';
  const { rows } = await query<{ id: number }>(
    `INSERT INTO share_requests (requester_id, owner_id, reason, status, requested_at, decided_at, ended_at)
     VALUES ($1, $2, '보고 싶어요', $3, COALESCE($4::timestamptz, now()), ${decided}, ${ended}) RETURNING id`,
    [s.requesterId, s.ownerId, s.status, s.requestedAt ?? null],
  );
  const id = Number(rows[0]!.id);
  for (const c of s.categoryIds ?? []) {
    await query(
      'INSERT INTO share_request_categories (share_request_id, category_id) VALUES ($1, $2)',
      [id, c],
    );
  }
  return id;
}
