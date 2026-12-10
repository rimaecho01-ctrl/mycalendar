import type { Queryable } from '../../db.ts';
import type { ShareStatus } from './share-status.ts';
import {
  mapSharedScheduleRow,
  SCHEDULE_COLUMNS,
  type DbScheduleRow,
  type SharedScheduleRow,
} from '../schedules/schedule-row.ts';

export type ShareRequestRow = {
  id: number;
  requesterId: number;
  requesterEmail: string;
  requesterDisplayName: string;
  ownerId: number;
  ownerEmail: string;
  ownerDisplayName: string;
  reason: string;
  status: ShareStatus;
  requestedAt: Date;
  decidedAt: Date | null;
  endedAt: Date | null;
  sharedCategoryIds: number[] | null;
};

type Row = {
  id: string;
  requester_id: string;
  requester_email: string;
  requester_display_name: string;
  owner_id: string;
  owner_email: string;
  owner_display_name: string;
  reason: string;
  status: ShareStatus;
  requested_at: Date;
  decided_at: Date | null;
  ended_at: Date | null;
  shared_category_ids: string[] | null;
};

// $1 = 보는 사람. 선택 카테고리는 보는 사람이 소유자이고 APPROVED일 때만(APQ-12)
const SELECT = `
  SELECT r.id, r.requester_id, rq.email AS requester_email, rq.display_name AS requester_display_name,
         r.owner_id, ow.email AS owner_email, ow.display_name AS owner_display_name,
         r.reason, r.status, r.requested_at, r.decided_at, r.ended_at,
         CASE WHEN r.owner_id = $1 AND r.status = 'APPROVED' THEN
           COALESCE((SELECT array_agg(c.category_id ORDER BY c.category_id)
                       FROM share_request_categories c WHERE c.share_request_id = r.id), '{}')
         END AS shared_category_ids
    FROM share_requests r
    JOIN users rq ON rq.id = r.requester_id
    JOIN users ow ON ow.id = r.owner_id`;

const toRow = (r: Row): ShareRequestRow => ({
  id: Number(r.id),
  requesterId: Number(r.requester_id),
  requesterEmail: r.requester_email,
  requesterDisplayName: r.requester_display_name,
  ownerId: Number(r.owner_id),
  ownerEmail: r.owner_email,
  ownerDisplayName: r.owner_display_name,
  reason: r.reason,
  status: r.status,
  requestedAt: r.requested_at,
  decidedAt: r.decided_at,
  endedAt: r.ended_at,
  sharedCategoryIds: r.shared_category_ids?.map(Number) ?? null,
});

export async function findUserIdByEmail(db: Queryable, email: string): Promise<number | null> {
  const { rows } = await db.query<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [email]);
  return rows[0] ? Number(rows[0].id) : null;
}

export async function insertShareRequest(
  db: Queryable,
  requesterId: number,
  ownerId: number,
  reason: string,
  now: Date,
): Promise<number> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO share_requests (requester_id, owner_id, reason, requested_at)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [requesterId, ownerId, reason, now],
  );
  return Number(rows[0]!.id);
}

export async function findShareRequest(
  db: Queryable,
  id: number,
  viewerId: number,
): Promise<ShareRequestRow | null> {
  const { rows } = await db.query<Row>(`${SELECT} WHERE r.id = $2`, [viewerId, id]);
  return rows[0] ? toRow(rows[0]) : null;
}

export async function listShareRequests(
  db: Queryable,
  viewerId: number,
  role: 'requester' | 'owner',
  statuses: string[] | null,
): Promise<ShareRequestRow[]> {
  const who = role === 'owner' ? 'r.owner_id' : 'r.requester_id';
  const order =
    role === 'owner'
      ? `(r.status = 'REQUESTED') DESC, r.requested_at DESC, r.id DESC`
      : `r.requested_at DESC, r.id DESC`;
  const { rows } = await db.query<Row>(
    `${SELECT} WHERE ${who} = $1 AND ($2::text[] IS NULL OR r.status = ANY($2::text[]))
     ORDER BY ${order}`,
    [viewerId, statuses],
  );
  return rows.map(toRow);
}

// 상태 전이는 항상 조건부 UPDATE(WHERE status = 현재상태). 0행 = 경합 패배
export async function transition(
  db: Queryable,
  id: number,
  from: ShareStatus,
  to: ShareStatus,
  now: Date,
  setting: 'decided' | 'ended',
): Promise<boolean> {
  const col = setting === 'decided' ? 'decided_at' : 'ended_at';
  const { rowCount } = await db.query(
    `UPDATE share_requests SET status = $3, ${col} = $4 WHERE id = $1 AND status = $2`,
    [id, from, to, now],
  );
  return rowCount === 1;
}

export async function findOwnedCategoryIds(
  db: Queryable,
  ownerId: number,
  ids: number[],
): Promise<number[]> {
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM categories WHERE owner_id = $1 AND id = ANY($2::bigint[])`,
    [ownerId, ids],
  );
  return rows.map((r) => Number(r.id));
}

export async function insertSharedCategories(
  db: Queryable,
  shareRequestId: number,
  ids: number[],
): Promise<number> {
  const { rowCount } = await db.query(
    `INSERT INTO share_request_categories (share_request_id, category_id)
     SELECT $1, unnest($2::bigint[])`,
    [shareRequestId, ids],
  );
  return rowCount ?? 0;
}

// 동시 stop과 직렬화: APPROVED가 아니면 false
export async function lockApproved(db: Queryable, id: number): Promise<boolean> {
  const { rowCount } = await db.query(
    "SELECT 1 FROM share_requests WHERE id = $1 AND status = 'APPROVED' FOR UPDATE",
    [id],
  );
  return rowCount === 1;
}

export async function replaceSharedCategories(
  db: Queryable,
  shareRequestId: number,
  ids: number[],
): Promise<number> {
  await db.query('DELETE FROM share_request_categories WHERE share_request_id = $1', [
    shareRequestId,
  ]);
  return insertSharedCategories(db, shareRequestId, ids);
}

// 공유 일정은 이 함수로만 읽는다(S-04, 7-erd 3.2). s.owner_id = r.owner_id는 방어 조건.
export async function findVisibleSharedSchedules(
  db: Queryable,
  viewerId: number,
  filter: { ownerIds?: number[]; scheduleId?: number; rangeEnd?: string } = {},
): Promise<SharedScheduleRow[]> {
  const { rows } = await db.query<DbScheduleRow>(
    `SELECT ${SCHEDULE_COLUMNS}
       FROM share_requests r
       JOIN share_request_categories src ON src.share_request_id = r.id
       JOIN schedules s ON s.category_id = src.category_id AND s.owner_id = r.owner_id
       JOIN users u ON u.id = r.owner_id
      WHERE r.requester_id = $1 AND r.status = 'APPROVED'
        AND ($2::bigint[] IS NULL OR r.owner_id = ANY($2::bigint[]))
        AND ($3::bigint IS NULL OR s.id = $3::bigint)
        AND ($4::date IS NULL OR s.start_date <= $4::date)
      ORDER BY s.id`,
    [viewerId, filter.ownerIds ?? null, filter.scheduleId ?? null, filter.rangeEnd ?? null],
  );
  return rows.map(mapSharedScheduleRow);
}

// 카테고리 삭제 3단계(BR-38, BR-48): 공유 카테고리가 0개가 된 APPROVED 공유를 중지. decided_at 유지
export async function stopOrphanedShares(
  db: Queryable,
  ownerId: number,
  now: Date,
): Promise<number[]> {
  const { rows } = await db.query<{ id: string }>(
    `UPDATE share_requests SET status = 'STOPPED', ended_at = $2
      WHERE owner_id = $1 AND status = 'APPROVED'
        AND NOT EXISTS (SELECT 1 FROM share_request_categories c WHERE c.share_request_id = share_requests.id)
      RETURNING id`,
    [ownerId, now],
  );
  return rows.map((r) => Number(r.id));
}

export type ApprovedShare = {
  shareRequestId: number;
  requesterId: number;
  requesterEmail: string;
  requesterDisplayName: string;
  categoryIds: number[];
};

export async function listApprovedSharesWithCategories(
  db: Queryable,
  ownerId: number,
): Promise<ApprovedShare[]> {
  const { rows } = await db.query<{
    id: string;
    requester_id: string;
    email: string;
    display_name: string;
    category_ids: string[];
  }>(
    `SELECT r.id, r.requester_id, rq.email, rq.display_name,
            COALESCE((SELECT array_agg(c.category_id ORDER BY c.category_id)
                        FROM share_request_categories c WHERE c.share_request_id = r.id), '{}') AS category_ids
       FROM share_requests r JOIN users rq ON rq.id = r.requester_id
      WHERE r.owner_id = $1 AND r.status = 'APPROVED'
      ORDER BY r.id`,
    [ownerId],
  );
  return rows.map((r) => ({
    shareRequestId: Number(r.id),
    requesterId: Number(r.requester_id),
    requesterEmail: r.email,
    requesterDisplayName: r.display_name,
    categoryIds: r.category_ids.map(Number),
  }));
}
