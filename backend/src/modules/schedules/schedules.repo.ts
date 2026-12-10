import type { Queryable } from '../../db.ts';
import type { Period, Recurrence } from './period.ts';
import {
  mapSharedScheduleRow,
  SCHEDULE_COLUMNS,
  type DbScheduleRow,
  type ScheduleRow,
} from './schedule-row.ts';

export type { ScheduleRow } from './schedule-row.ts';

export type ScheduleValues = Period & {
  title: string;
  description: string | null;
  categoryId: number | null; // null = 기본 카테고리
  completed: boolean;
  recurrence: Recurrence | null;
};

type Row = DbScheduleRow & { category_id: string; category_name: string };

const toRow = (r: Row): ScheduleRow => ({
  ...mapSharedScheduleRow(r),
  categoryId: Number(r.category_id),
  categoryName: r.category_name,
});

export async function findSchedule(
  db: Queryable,
  ownerId: number,
  id: number,
  opts: { forUpdate?: boolean } = {},
): Promise<ScheduleRow | null> {
  const { rows } = await db.query<Row>(
    `SELECT ${SCHEDULE_COLUMNS}, s.category_id, c.name AS category_name
       FROM schedules s
       JOIN categories c ON c.id = s.category_id
       JOIN users u ON u.id = s.owner_id
      WHERE s.id = $1 AND s.owner_id = $2${opts.forUpdate ? ' FOR UPDATE OF s' : ''}`,
    [id, ownerId],
  );
  return rows[0] ? toRow(rows[0]) : null;
}

// 후보만 SQL로 거른다(소유자·카테고리·start_date <= rangeEnd). 겹침 최종 판정은 앱(expandOccurrences)
export async function listOwnSchedules(
  db: Queryable,
  ownerId: number,
  filter: { categoryIds?: number[]; rangeEnd?: string } = {},
): Promise<ScheduleRow[]> {
  const { rows } = await db.query<Row>(
    `SELECT ${SCHEDULE_COLUMNS}, s.category_id, c.name AS category_name
       FROM schedules s
       JOIN categories c ON c.id = s.category_id
       JOIN users u ON u.id = s.owner_id
      WHERE s.owner_id = $1
        AND ($2::bigint[] IS NULL OR s.category_id = ANY($2::bigint[]))
        AND ($3::date IS NULL OR s.start_date <= $3::date)
      ORDER BY s.id`,
    [ownerId, filter.categoryIds ?? null, filter.rangeEnd ?? null],
  );
  return rows.map(toRow);
}

// 시스템 이동이라 updated_at은 건드리지 않는다
export async function moveSchedulesToDefault(
  db: Queryable,
  ownerId: number,
  fromCategoryId: number,
): Promise<number> {
  const res = await db.query(
    `UPDATE schedules
        SET category_id = (SELECT id FROM categories WHERE owner_id = $1 AND is_default)
      WHERE owner_id = $1 AND category_id = $2`,
    [ownerId, fromCategoryId],
  );
  return res.rowCount ?? 0;
}

export async function countSchedulesInCategory(
  db: Queryable,
  ownerId: number,
  categoryId: number,
): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM schedules WHERE owner_id = $1 AND category_id = $2',
    [ownerId, categoryId],
  );
  return rows[0]!.n;
}

const defaultCategory = `COALESCE($2::bigint, (SELECT id FROM categories WHERE owner_id = $1 AND is_default))`;

export async function insertSchedule(
  db: Queryable,
  ownerId: number,
  v: ScheduleValues,
): Promise<number> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO schedules (owner_id, category_id, title, description,
                            start_date, start_time, end_date, end_time, completed,
                            recurrence_frequency, recurrence_until)
     VALUES ($1, ${defaultCategory}, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [
      ownerId,
      v.categoryId,
      v.title,
      v.description,
      v.startDate,
      v.startTime,
      v.endDate,
      v.endTime,
      v.completed,
      v.recurrence?.frequency ?? null,
      v.recurrence?.until ?? null,
    ],
  );
  return Number(rows[0]!.id);
}

export async function updateSchedule(
  db: Queryable,
  ownerId: number,
  id: number,
  v: ScheduleValues,
): Promise<boolean> {
  const res = await db.query(
    `UPDATE schedules SET category_id = ${defaultCategory}, title = $3, description = $4,
            start_date = $5, start_time = $6, end_date = $7, end_time = $8, completed = $9,
            recurrence_frequency = $10, recurrence_until = $11, updated_at = now()
      WHERE id = $12 AND owner_id = $1`,
    [
      ownerId,
      v.categoryId,
      v.title,
      v.description,
      v.startDate,
      v.startTime,
      v.endDate,
      v.endTime,
      v.completed,
      v.recurrence?.frequency ?? null,
      v.recurrence?.until ?? null,
      id,
    ],
  );
  return res.rowCount === 1;
}

export async function deleteSchedule(db: Queryable, ownerId: number, id: number): Promise<boolean> {
  const res = await db.query('DELETE FROM schedules WHERE id = $1 AND owner_id = $2', [
    id,
    ownerId,
  ]);
  return res.rowCount === 1;
}
