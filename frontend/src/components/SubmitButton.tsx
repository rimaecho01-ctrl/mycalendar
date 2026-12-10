import type { ReactNode } from 'react';
import Spinner from './Spinner.tsx';
import styles from './SubmitButton.module.css';

interface Props {
  pending: boolean;
  disabled?: boolean;
  form?: string; // 폼 밖(모달 footer)에 둘 때 대상 폼 id
  children: ReactNode;
}

export default function SubmitButton({ pending, disabled = false, form, children }: Props) {
  return (
    <button
      type="submit"
      form={form}
      className={styles.button}
      disabled={pending || disabled}
      aria-busy={pending ? 'true' : undefined}
    >
      {pending && <Spinner />}
      {children}
    </button>
  );
}
