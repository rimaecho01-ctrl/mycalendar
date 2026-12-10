import { useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createCategory } from '../../api/categories.ts';
import type { Category } from '../../api/types.ts';
import CharCounter from '../../components/CharCounter.tsx';
import FormErrorBanner from '../../components/FormErrorBanner.tsx';
import SubmitButton from '../../components/SubmitButton.tsx';
import { useToast } from '../../components/useToast.ts';
import {
  CATEGORY_MESSAGES,
  CATEGORY_NAME_MAX,
  addedMessage,
  mapCategoryError,
  validateCategoryName,
} from './category-validation.ts';
import { CATEGORIES_KEY, invalidateKeys, logCategoryError } from './categories-query.ts';
import styles from './AddCategoryForm.module.css';

// categories 가 undefined 면 목록 미로딩이라 사전 중복 검사를 생략한다(서버 409 가 최종).
export default function AddCategoryForm({
  categories,
}: {
  categories: readonly Category[] | undefined;
}) {
  const client = useQueryClient();
  const toast = useToast();
  const create = useMutation({ mutationFn: createCategory, retry: false });
  const id = useId();
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef(false);
  const mountedRef = useRef(true);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (pendingRef.current) return;
    setServerError(null);
    const invalid = validateCategoryName(draft, categories ?? []);
    if (invalid) {
      setError(invalid);
      inputRef.current?.focus();
      return;
    }
    setError(null);
    pendingRef.current = true;
    mountedRef.current = true;
    setPending(true);
    try {
      const created = await create.mutateAsync({ name: draft.trim() });
      setDraft('');
      inputRef.current?.focus();
      void invalidateKeys(client, [CATEGORIES_KEY]);
      toast.show(addedMessage(created.name));
    } catch (err) {
      logCategoryError('카테고리 추가 실패', err);
      const outcome = mapCategoryError(err, draft);
      if (outcome.kind === 'field') {
        setError(outcome.message);
        inputRef.current?.focus();
      } else {
        setServerError(CATEGORY_MESSAGES.generic);
      }
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  };

  return (
    <form className={styles.form} noValidate aria-label="카테고리 추가" onSubmit={onSubmit}>
      {serverError && <FormErrorBanner message={serverError} />}
      <div className={styles.fieldRow}>
        <label htmlFor={id} className={styles.label}>
          새 카테고리
        </label>
        <div className={styles.inputWrap}>
          <input
            ref={inputRef}
            id={id}
            className={styles.input}
            name="name"
            type="text"
            autoComplete="off"
            value={draft}
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={(e) => setDraft(e.target.value)}
          />
          <CharCounter value={draft.trim()} max={CATEGORY_NAME_MAX} />
        </div>
        <SubmitButton pending={pending}>추가</SubmitButton>
      </div>
      {error && (
        <p id={errorId} className={styles.error}>
          {error}
        </p>
      )}
    </form>
  );
}
