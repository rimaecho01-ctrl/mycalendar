import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getCategoryDeletionImpact } from '../../api/categories.ts';
import type { Category, CategoryDeletionImpact, Id } from '../../api/types.ts';
import EmptyState from '../../components/EmptyState.tsx';
import ErrorBanner from '../../components/ErrorBanner.tsx';
import PageHeader from '../../components/PageHeader.tsx';
import Skeleton from '../../components/Skeleton.tsx';
import { useToast } from '../../components/useToast.ts';
import AddCategoryForm from './AddCategoryForm.tsx';
import {
  CATEGORIES_KEY,
  invalidateKeys,
  logCategoryError,
  useCategories,
} from './categories-query.ts';
import { CATEGORY_MESSAGES, mapCategoryError } from './category-validation.ts';
import CategoryRow from './CategoryRow.tsx';
import DeleteCategoryDialog from './DeleteCategoryDialog.tsx';
import styles from './CategoriesPage.module.css';

interface DeleteTarget {
  category: Category;
  impact: CategoryDeletionImpact;
}

export default function CategoriesPage() {
  const client = useQueryClient();
  const toast = useToast();
  const preview = useMutation({ mutationFn: getCategoryDeletionImpact, retry: false });
  const { data: categories, isPending, error, refetch, isFetching } = useCategories();
  const [editingId, setEditingId] = useState<Id | null>(null);
  const [previewingId, setPreviewingId] = useState<Id | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const previewRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const stale = () => void invalidateKeys(client, [CATEGORIES_KEY]);

  // 영향은 클릭마다 새로 조회한다(캐시 안 함, 변경 없음).
  const startDelete = async (category: Category) => {
    if (previewRef.current) return;
    previewRef.current = true;
    setPreviewingId(category.id);
    try {
      const impact = await preview.mutateAsync(category.id);
      if (mountedRef.current) setDeleteTarget({ category, impact });
    } catch (err) {
      logCategoryError('삭제 영향 조회 실패', err);
      const outcome = mapCategoryError(err, '');
      if (outcome.kind === 'gone' || outcome.kind === 'immutable') {
        stale();
        toast.show(CATEGORY_MESSAGES[outcome.kind]);
      } else {
        toast.show(CATEGORY_MESSAGES.previewFailed);
      }
    } finally {
      previewRef.current = false;
      if (mountedRef.current) setPreviewingId(null);
    }
  };

  return (
    <section>
      <PageHeader title="카테고리 관리" />
      <AddCategoryForm categories={categories} />
      {isPending && <Skeleton rows={3} />}
      {error && !categories && <ErrorBanner onRetry={() => void refetch()} retrying={isFetching} />}
      {categories && (
        <>
          <ul className={styles.list} aria-label="카테고리 목록">
            {categories.map((c) => (
              <CategoryRow
                key={c.id}
                category={c}
                categories={categories}
                editing={editingId === c.id}
                deleting={previewingId === c.id}
                onStartEdit={() => setEditingId(c.id)}
                onEndEdit={() => setEditingId((cur) => (cur === c.id ? null : cur))}
                onDelete={() => void startDelete(c)}
                onStale={stale}
              />
            ))}
          </ul>
          {categories.every((c) => c.isDefault) && (
            <EmptyState message="카테고리를 추가해 일정을 분류해 보세요." />
          )}
        </>
      )}
      {deleteTarget && (
        <DeleteCategoryDialog
          category={deleteTarget.category}
          impact={deleteTarget.impact}
          onClose={() => setDeleteTarget(null)}
        />
      )}
    </section>
  );
}
