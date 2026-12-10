import { useId } from 'react';
import type { RecurrenceFrequency } from '../../api/types.ts';
import type { ScheduleFormErrors, ScheduleFormValues } from './schedule-form.ts';
import {
  periodLimitHelp,
  RECURRENCE_MESSAGES as M,
  REPEAT_OPTIONS,
} from './schedule-recurrence.ts';
import type { RepeatChoice, RepeatEnd } from './schedule-recurrence.ts';
import styles from './RepeatFields.module.css';
import form from './ScheduleForm.module.css';

interface Props {
  values: ScheduleFormValues;
  errors: ScheduleFormErrors;
  disabled: boolean;
  wasRecurring: boolean;
  onChange: (patch: Partial<ScheduleFormValues>) => void;
}

// SCR-07 반복 필드. 표시 전용이며 값·검증은 ScheduleFormModal 이 맡는다.
export default function RepeatFields({ values, errors, disabled, wasRecurring, onChange }: Props) {
  const id = useId();
  const repeating = values.repeat !== 'NONE';
  const frequency = values.repeat as RecurrenceFrequency;
  const periodId = `${id}-period`;
  const untilId = `${id}-until`;
  const endOfMonth = values.repeat === 'MONTHLY' || values.repeat === 'YEARLY';
  const endName = `${id}-end`;

  const radio = (value: RepeatEnd, label: string) => (
    <label className={form.check}>
      <input
        type="radio"
        name={endName}
        value={value}
        checked={values.repeatEnd === value}
        disabled={disabled}
        onChange={() => onChange({ repeatEnd: value })}
      />
      {label}
    </label>
  );

  return (
    <div className={form.field}>
      <label htmlFor={`${id}-repeat`}>반복</label>
      <select
        id={`${id}-repeat`}
        name="repeat"
        className={form.control}
        value={values.repeat}
        disabled={disabled}
        aria-invalid={errors.repeatPeriod ? 'true' : undefined}
        aria-describedby={errors.repeatPeriod ? periodId : undefined}
        onChange={(e) => onChange({ repeat: e.target.value as RepeatChoice })}
      >
        {REPEAT_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {errors.repeatPeriod && (
        <p id={periodId} className={form.error}>
          {errors.repeatPeriod}
        </p>
      )}
      {repeating && <p className={styles.help}>{periodLimitHelp(frequency)}</p>}
      {endOfMonth && <p className={styles.help}>{M.endOfMonthHelp}</p>}
      {!repeating && wasRecurring && <p className={styles.help}>{M.releaseHelp}</p>}
      {repeating && (
        <fieldset className={styles.end} aria-label={M.endGroupLabel}>
          <span className={form.legend}>{M.endLegend}</span>
          <div className={styles.radios}>
            {radio('NEVER', M.never)}
            {radio('UNTIL', M.until)}
          </div>
          {values.repeatEnd === 'UNTIL' && (
            <input
              name="repeatUntil"
              type="date"
              className={form.control}
              aria-label={M.untilInputLabel}
              aria-invalid={errors.repeatUntil ? 'true' : undefined}
              aria-describedby={errors.repeatUntil ? untilId : undefined}
              value={values.repeatUntil}
              disabled={disabled}
              onChange={(e) => onChange({ repeatUntil: e.target.value })}
            />
          )}
          {errors.repeatUntil && (
            <p id={untilId} className={form.error}>
              {errors.repeatUntil}
            </p>
          )}
        </fieldset>
      )}
    </div>
  );
}
