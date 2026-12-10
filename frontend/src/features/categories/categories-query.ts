import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { QueryClient, QueryKey, UseQueryResult } from '@tanstack/react-query';
import { ApiError } from '../../api/api-error.ts';
import { listCategories } from '../../api/categories.ts';
import type { Category } from '../../api/types.ts';
import { logger } from '../../lib/logger.ts';
import { OCCURRENCES_KEY, SCHEDULES_KEY } from '../schedules/schedules-query.ts';

export const CATEGORIES_KEY = ['categories'] as const;
export const CATEGORY_RENAME_INVALIDATION_KEYS: readonly QueryKey[] = [
  CATEGORIES_KEY,
  SCHEDULES_KEY,
  OCCURRENCES_KEY,
];
export const CATEGORY_DELETE_INVALIDATION_KEYS: readonly QueryKey[] = [
  ...CATEGORY_RENAME_INVALIDATION_KEYS,
  ['share-requests'],
];

export function logCategoryError(label: string, error: unknown): void {
  if (error instanceof ApiError) logger.warn(label, error.status, error.code);
  else logger.warn(label);
}

// 서버 순서(기본 먼저, 생성순)를 그대로 쓴다.
export function useCategories(): UseQueryResult<Category[]> {
  const query = useQuery({
    queryKey: CATEGORIES_KEY,
    queryFn: listCategories,
    select: (d) => d.items,
    retry: false,
  });
  const { error, errorUpdatedAt } = query;

  useEffect(() => {
    if (errorUpdatedAt === 0) return;
    logCategoryError('카테고리 목록 조회 실패', error);
    // 오류가 새로 생길 때(errorUpdatedAt 변경)만 기록한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errorUpdatedAt]);

  return query;
}

export async function invalidateKeys(
  client: QueryClient,
  keys: readonly QueryKey[],
): Promise<void> {
  await Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey })));
}
