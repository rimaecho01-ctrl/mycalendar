import { query } from '../../src/db.ts';

export type ScheduleSeed = {
  title: string;
  startDate: string;
  startTime?: string | null;
  endDate: string;
  endTime?: string | null;
  completed?: boolean;
  recurrenceFrequency?: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' | null;
  recurrenceUntil?: string | null;
};

/** schedules를 SQL로 직접 넣는다. categoryId가 null이면 소유자의 기본 카테고리. id를 돌려준다. */
export async function insertScheduleRow(
  ownerId: number,
  categoryId: number | null,
  v: ScheduleSeed,
): Promise<number> {
  const { rows } = await query<{ id: number }>(
    `INSERT INTO schedules (owner_id, category_id, title, start_date, start_time, end_date, end_time, completed,
                            recurrence_frequency, recurrence_until)
     VALUES ($1, COALESCE($2::bigint, (SELECT id FROM categories WHERE owner_id = $1 AND is_default)),
             $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
    [
      ownerId,
      categoryId,
      v.title,
      v.startDate,
      v.startTime ?? null,
      v.endDate,
      v.endTime ?? null,
      v.completed ?? false,
      v.recurrenceFrequency ?? null,
      v.recurrenceUntil ?? null,
    ],
  );
  return Number(rows[0]!.id);
}

export async function insertMany(
  ownerId: number,
  categoryId: number | null,
  items: ScheduleSeed[],
): Promise<number[]> {
  const ids: number[] = [];
  for (const v of items) ids.push(await insertScheduleRow(ownerId, categoryId, v));
  return ids;
}

/** 데이터 변경 여부 확인용 스냅샷. */
export async function snapshot(): Promise<unknown> {
  const t = (sql: string) => query(sql).then((r) => r.rows);
  return {
    categories: await t('SELECT * FROM categories ORDER BY id'),
    schedules: await t('SELECT * FROM schedules ORDER BY id'),
    shares: await t('SELECT * FROM share_requests ORDER BY id'),
    shareCategories: await t(
      'SELECT * FROM share_request_categories ORDER BY share_request_id, category_id',
    ),
  };
}
