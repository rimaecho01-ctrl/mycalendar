import { useMutation, useQueryClient } from '@tanstack/react-query';
import { deleteCategory } from '../../api/categories.ts';
import type { Category, CategoryDeletionImpact } from '../../api/types.ts';
import ConfirmDialog from '../../components/ConfirmDialog.tsx';
import { useToast } from '../../components/useToast.ts';
import {
  CATEGORIES_KEY,
  CATEGORY_DELETE_INVALIDATION_KEYS,
  invalidateKeys,
  logCategoryError,
} from './categories-query.ts';
import { CATEGORY_MESSAGES, deletedMessage, mapCategoryError } from './category-validation.ts';
import DeletionImpactMessage from './DeletionImpactMessage.tsx';
import { buildDeletionImpact } from './deletion-impact.ts';

interface Props {
  category: Category;
  impact: CategoryDeletionImpact;
  onClose: () => void;
}

export default function DeleteCategoryDialog({ category, impact, onClose }: Props) {
  const client = useQueryClient();
  const toast = useToast();
  const remove = useMutation({ mutationFn: deleteCategory, retry: false });

  const onConfirm = async () => {
    try {
      await remove.mutateAsync(category.id);
    } catch (err) {
      logCategoryError('카테고리 삭제 실패', err);
      const outcome = mapCategoryError(err, '');
      if (outcome.kind === 'gone' || outcome.kind === 'immutable') {
        void invalidateKeys(client, [CATEGORIES_KEY]);
        toast.show(CATEGORY_MESSAGES[outcome.kind]);
        onClose();
        return;
      }
      throw err;
    }
    void invalidateKeys(client, CATEGORY_DELETE_INVALIDATION_KEYS);
    toast.show(deletedMessage(category.name));
    onClose();
  };

  return (
    <ConfirmDialog
      title={`'${category.name}' 카테고리를 삭제할까요?`}
      message={<DeletionImpactMessage view={buildDeletionImpact(impact, category.name)} />}
      confirmLabel="삭제"
      failureMessage={CATEGORY_MESSAGES.deleteFailed}
      onConfirm={onConfirm}
      onCancel={onClose}
    />
  );
}
