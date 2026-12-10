import type { Queryable } from '../../db.ts';

export type CategoryRow = {
  id: number;
  name: string;
  isDefault: boolean;
  sharedCount: number;
  createdAt: Date;
  updatedAt: Date;
};

type Row = {
  id: string;
  name: string;
  is_default: boolean;
  shared_count: number;
  created_at: Date;
  updated_at: Date;
};

const SELECT = `
  SELECT c.id, c.name, c.is_default, c.created_at, c.updated_at,
         (SELECT count(*)::int FROM share_request_categories src
            JOIN share_requests sr ON sr.id = src.share_request_id
           WHERE src.category_id = c.id AND sr.status = 'APPROVED') AS shared_count
    FROM categories c`;

const toRow = (r: Row): CategoryRow => ({
  id: Number(r.id),
  name: r.name,
  isDefault: r.is_default,
  sharedCount: r.shared_count,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export async function listCategories(db: Queryable, ownerId: number): Promise<CategoryRow[]> {
  const { rows } = await db.query<Row>(
    `${SELECT} WHERE c.owner_id = $1 ORDER BY c.is_default DESC, c.created_at, c.id`,
    [ownerId],
  );
  return rows.map(toRow);
}

export async function findCategory(
  db: Queryable,
  ownerId: number,
  id: number,
  opts: { forUpdate?: boolean } = {},
): Promise<CategoryRow | null> {
  const { rows } = await db.query<Row>(
    `${SELECT} WHERE c.owner_id = $1 AND c.id = $2${opts.forUpdate ? ' FOR UPDATE OF c' : ''}`,
    [ownerId, id],
  );
  return rows[0] ? toRow(rows[0]) : null;
}

export async function insertCategory(
  db: Queryable,
  ownerId: number,
  name: string,
): Promise<CategoryRow> {
  const { rows } = await db.query<Row>(
    `INSERT INTO categories (owner_id, name) VALUES ($1, $2)
     RETURNING id, name, is_default, created_at, updated_at, 0 AS shared_count`,
    [ownerId, name],
  );
  return toRow(rows[0]!);
}

export async function renameCategory(
  db: Queryable,
  ownerId: number,
  id: number,
  name: string,
): Promise<boolean> {
  const res = await db.query(
    `UPDATE categories SET name = $3, updated_at = now()
      WHERE id = $1 AND owner_id = $2 AND is_default = false`,
    [id, ownerId, name],
  );
  return res.rowCount === 1;
}

export async function findDefaultCategoryId(db: Queryable, ownerId: number): Promise<number> {
  const { rows } = await db.query<{ id: string }>(
    'SELECT id FROM categories WHERE owner_id = $1 AND is_default',
    [ownerId],
  );
  return Number(rows[0]!.id);
}

// share_request_categories는 FK CASCADE로 같이 지워진다(BR-38)
export async function deleteCategory(db: Queryable, ownerId: number, id: number): Promise<boolean> {
  const res = await db.query(
    'DELETE FROM categories WHERE id = $1 AND owner_id = $2 AND is_default = false',
    [id, ownerId],
  );
  return res.rowCount === 1;
}
