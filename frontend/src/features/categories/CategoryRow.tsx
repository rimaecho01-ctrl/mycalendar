import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { renameCategory } from '../../api/categories.ts';
import type { Category } from '../../api/types.ts';
import CategoryIcon from '../../components/CategoryIcon.tsx';
import CharCounter from '../../components/CharCounter.tsx';
import FormErrorBanner from '../../components/FormErrorBanner.tsx';
import SubmitButton from '../../components/SubmitButton.tsx';
import { useToast } from '../../components/useToast.ts';
import CategoryActions from './CategoryActions.tsx';
import {
  CATEGORY_MESSAGES,
  CATEGORY_NAME_MAX,
  mapCategoryError,
  validateCategoryName,
} from './category-validation.ts';
import {
  CATEGORY_RENAME_INVALIDATION_KEYS,
  invalidateKeys,
  logCategoryError,
} from './categories-query.ts';
import styles from './CategoryRow.module.css';

interface Props {
  category: Category;
  categories: readonly Category[];
  editing: boolean;
  deleting: boolean;
  onStartEdit: () => void;
  onEndEdit: () => void;
  onDelete: () => void;
  onStale: () => void;
}

export default function CategoryRow({
  category,
  categories,
  editing,
  deleting,
  onStartEdit,
  onEndEdit,
  onDelete,
  onStale,
}: Props) {
  if (editing && !category.isDefault) {
    return (
      <li className={styles.row} data-editing="true">
        <CategoryIcon name={category.name} size="md" />
        <RenameForm
          category={category}
          categories={categories}
          onEndEdit={onEndEdit}
          onStale={onStale}
        />
      </li>
    );
  }
  return (
    <li className={styles.row}>
      <CategoryIcon name={category.name} size="md" />
      <span className={styles.name}>{category.name}</span>
      {category.sharedCount > 0 && (
        <span className={styles.badge}>{`공유 중 (${category.sharedCount}명)`}</span>
      )}
      {category.isDefault ? (
        <span className={styles.note}>기본 카테고리 · 이름 변경·삭제 불가</span>
      ) : (
        <CategoryActions
          name={category.name}
          deleting={deleting}
          onRename={onStartEdit}
          onDelete={onDelete}
        />
      )}
    </li>
  );
}

function RenameForm({
  category,
  categories,
  onEndEdit,
  onStale,
}: Pick<Props, 'category' | 'categories' | 'onEndEdit' | 'onStale'>) {
  const client = useQueryClient();
  const toast = useToast();
  const rename = useMutation({
    mutationFn: (name: string) => renameCategory(category.id, { name }),
    retry: false,
  });
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef(false);
  const mountedRef = useRef(true);
  const [draft, setDraft] = useState(category.name);
  const [error, setError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    inputRef.current?.focus();
    inputRef.current?.select();
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const cancel = () => {
    if (!pendingRef.current) onEndEdit();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key === 'Escape' && !e.nativeEvent.isComposing) cancel();
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (pendingRef.current) return;
    setServerError(null);
    const name = draft.trim();
    if (name === category.name) {
      onEndEdit();
      return;
    }
    const invalid = validateCategoryName(draft, categories, category.id);
    if (invalid) {
      setError(invalid);
      inputRef.current?.focus();
      return;
    }
    setError(null);
    pendingRef.current = true;
    setPending(true);
    try {
      await rename.mutateAsync(name);
      void invalidateKeys(client, CATEGORY_RENAME_INVALIDATION_KEYS);
      toast.show(CATEGORY_MESSAGES.renamed);
      onEndEdit();
    } catch (err) {
      logCategoryError('카테고리 이름 변경 실패', err);
      const outcome = mapCategoryError(err, draft);
      if (outcome.kind === 'field') {
        setError(outcome.message);
        inputRef.current?.focus();
      } else if (outcome.kind === 'gone' || outcome.kind === 'immutable') {
        onStale();
        toast.show(CATEGORY_MESSAGES[outcome.kind]);
        onEndEdit();
      } else if (mountedRef.current) {
        setServerError(CATEGORY_MESSAGES.generic);
      }
    } finally {
      pendingRef.current = false;
      if (mountedRef.current) setPending(false);
    }
  };

  return (
    <form
      className={styles.editForm}
      noValidate
      aria-label="카테고리 이름 변경"
      onSubmit={onSubmit}
      onKeyDown={onKeyDown}
    >
      {serverError && <FormErrorBanner message={serverError} />}
      <div className={styles.editFields}>
        <input
          ref={inputRef}
          className={styles.input}
          name="name"
          type="text"
          aria-label="카테고리 이름"
          autoComplete="off"
          value={draft}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(e) => setDraft(e.target.value)}
        />
        <CharCounter value={draft.trim()} max={CATEGORY_NAME_MAX} />
        <SubmitButton pending={pending}>저장</SubmitButton>
        <button type="button" className={styles.cancel} disabled={pending} onClick={cancel}>
          취소
        </button>
      </div>
      {error && (
        <p id={errorId} className={styles.error}>
          {error}
        </p>
      )}
    </form>
  );
}
