import { pool, withTransaction, type Queryable } from '../../db.ts';
import { AppError } from '../../lib/errors.ts';
import { logger, safeErr } from '../../lib/logger.ts';
import { toKstIso } from '../../lib/time.ts';
import * as schedulesRepo from '../schedules/schedules.repo.ts';
import * as shareRequestsRepo from '../share-requests/share-requests.repo.ts';
import { classifyDeletionImpact, type DeletionImpact } from './deletion-impact.ts';
import type { CategoryWriteInput } from './categories.schema.ts';
import * as repo from './categories.repo.ts';

export type Category = {
  id: number;
  name: string;
  isDefault: boolean;
  sharedCount: number;
  createdAt: string;
  updatedAt: string;
};

const toCategory = (r: repo.CategoryRow): Category => ({
  id: r.id,
  name: r.name,
  isDefault: r.isDefault,
  sharedCount: r.sharedCount,
  createdAt: toKstIso(r.createdAt),
  updatedAt: toKstIso(r.updatedAt),
});

function mapDuplicate(err: unknown): never {
  const e = err as { code?: string; constraint?: string };
  if (e.code === '23505' && e.constraint === 'categories_owner_name_uk') {
    throw new AppError('CATEGORY_NAME_DUPLICATE');
  }
  throw err;
}

export async function listCategories(userId: number): Promise<Category[]> {
  return (await repo.listCategories(pool, userId)).map(toCategory);
}

export async function createCategory(userId: number, input: CategoryWriteInput): Promise<Category> {
  try {
    return toCategory(await repo.insertCategory(pool, userId, input.name));
  } catch (err) {
    return mapDuplicate(err);
  }
}

export async function renameCategory(
  userId: number,
  categoryId: number,
  input: CategoryWriteInput,
): Promise<Category> {
  let renamed: boolean;
  try {
    renamed = await repo.renameCategory(pool, userId, categoryId, input.name);
  } catch (err) {
    return mapDuplicate(err);
  }
  const found = await repo.findCategory(pool, userId, categoryId);
  if (!found) throw new AppError('CATEGORY_NOT_FOUND');
  if (!renamed) throw new AppError('DEFAULT_CATEGORY_IMMUTABLE'); // 0행인데 존재 = 기본 카테고리
  return toCategory(found);
}

async function findDeletable(
  db: Queryable,
  userId: number,
  categoryId: number,
  forUpdate: boolean,
) {
  const found = await repo.findCategory(db, userId, categoryId, { forUpdate });
  if (!found) throw new AppError('CATEGORY_NOT_FOUND');
  if (found.isDefault) throw new AppError('DEFAULT_CATEGORY_IMMUTABLE');
}

// NFR-06: 이동 -> 삭제 -> 고아 공유 중지를 한 트랜잭션으로. 단계는 서로 다른 모듈의 export 함수다.
export async function deleteCategory(
  userId: number,
  categoryId: number,
  now: Date = new Date(),
): Promise<void> {
  try {
    const { movedCount, stopped } = await withTransaction(async (client) => {
      await findDeletable(client, userId, categoryId, true);
      const movedCount = await schedulesRepo.moveSchedulesToDefault(client, userId, categoryId);
      if (!(await repo.deleteCategory(client, userId, categoryId))) {
        throw new AppError('CATEGORY_NOT_FOUND');
      }
      const stopped = await shareRequestsRepo.stopOrphanedShares(client, userId, now);
      return { movedCount, stopped };
    });
    logger.info(
      { userId, categoryId, movedCount, stoppedCount: stopped.length },
      'category.deleted',
    );
    if (stopped.length > 0) {
      logger.info({ userId, categoryId, stoppedCount: stopped.length }, 'share.auto_stopped');
    }
  } catch (err) {
    if (!(err instanceof AppError)) {
      logger.error({ userId, categoryId, err: safeErr(err) }, 'category.delete_failed');
    }
    throw err;
  }
}

export async function getDeletionImpact(
  userId: number,
  categoryId: number,
): Promise<DeletionImpact> {
  await findDeletable(pool, userId, categoryId, false);
  const [moved, defaultId, shares] = await Promise.all([
    schedulesRepo.countSchedulesInCategory(pool, userId, categoryId),
    repo.findDefaultCategoryId(pool, userId),
    shareRequestsRepo.listApprovedSharesWithCategories(pool, userId),
  ]);
  return classifyDeletionImpact(shares, categoryId, defaultId, moved);
}
