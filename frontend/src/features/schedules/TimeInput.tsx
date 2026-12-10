import { useId } from 'react';
import styles from './ScheduleForm.module.css';

// 30분 단위 목록 + 직접 입력 HH:mm [가정 SCR-07].
export const HALF_HOUR_OPTIONS: readonly string[] = Array.from({ length: 48 }, (_, i) => {
  const h = String(Math.floor(i / 2)).padStart(2, '0');
  return `${h}:${i % 2 === 0 ? '00' : '30'}`;
});

interface Props {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  name: string;
}

export default function TimeInput({
  label,
  value,
  onChange,
  disabled,
  invalid,
  describedBy,
  name,
}: Props) {
  const listId = useId();
  return (
    <>
      <input
        name={name}
        type="text"
        className={styles.time}
        aria-label={label}
        aria-invalid={invalid ? 'true' : undefined}
        aria-describedby={describedBy}
        inputMode="numeric"
        autoComplete="off"
        placeholder="HH:mm"
        list={listId}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
      <datalist id={listId}>
        {HALF_HOUR_OPTIONS.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
    </>
  );
}
