import { useId } from 'react';
import type { FormEvent, Ref } from 'react';
import type { Id } from '../../api/types.ts';
import CharCounter from '../../components/CharCounter.tsx';
import FormErrorBanner from '../../components/FormErrorBanner.tsx';
import TextField from '../../components/TextField.tsx';
import { DESCRIPTION_MAX, TITLE_MAX } from './schedule-form.ts';
import type { ScheduleFormErrors, ScheduleFormValues } from './schedule-form.ts';
import RepeatFields from './RepeatFields.tsx';
import { RECURRENCE_MESSAGES } from './schedule-recurrence.ts';
import TimeInput from './TimeInput.tsx';
import styles from './ScheduleForm.module.css';

export const SCHEDULE_FORM_ID = 'schedule-form';

export interface CategoryOption {
  id: Id;
  name: string;
}

interface Props {
  values: ScheduleFormValues;
  errors: ScheduleFormErrors;
  banner: string | null;
  recurringBanner: boolean;
  wasRecurring: boolean;
  categories: readonly CategoryOption[];
  selectedCategoryId: Id | '';
  titleRef: Ref<HTMLInputElement>;
  disabled: boolean;
  onChange: (patch: Partial<ScheduleFormValues>) => void;
  onToggleAllDay: (allDay: boolean) => void;
  onSubmit: (e: FormEvent) => void;
}

// 표시 전용 폼. 값·검증·제출은 ScheduleFormModal 이 맡는다.
export default function ScheduleForm({
  values,
  errors,
  banner,
  recurringBanner,
  wasRecurring,
  categories,
  selectedCategoryId,
  titleRef,
  disabled,
  onChange,
  onToggleAllDay,
  onSubmit,
}: Props) {
  const id = useId();
  const timeErrorId = `${id}-time`;
  const orderErrorId = `${id}-order`;
  const dateErrorId = (k: 'startDate' | 'endDate') => `${id}-${k}`;

  return (
    <form id={SCHEDULE_FORM_ID} noValidate aria-label="일정" onSubmit={onSubmit}>
      {banner && <FormErrorBanner message={banner} />}
      {recurringBanner && <p className={styles.notice}>{RECURRENCE_MESSAGES.recurringBanner}</p>}
      <TextField
        name="title"
        label="제목"
        required
        value={values.title}
        error={errors.title}
        disabled={disabled}
        autoComplete="off"
        inputRef={titleRef}
        onChange={(title) => onChange({ title })}
        action={<CharCounter value={values.title.trim()} max={TITLE_MAX} />}
      />

      <div className={styles.field}>
        <label htmlFor={`${id}-category`}>카테고리</label>
        <select
          id={`${id}-category`}
          className={styles.control}
          value={selectedCategoryId}
          disabled={disabled}
          onChange={(e) => onChange({ categoryId: Number(e.target.value) })}
        >
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      <div className={styles.field}>
        <span className={styles.legend}>시작</span>
        <div className={styles.dateTime}>
          <input
            name="startDate"
            type="date"
            className={styles.control}
            aria-label="시작 날짜"
            aria-invalid={errors.startDate ? 'true' : undefined}
            aria-describedby={errors.startDate ? dateErrorId('startDate') : undefined}
            value={values.startDate}
            disabled={disabled}
            onChange={(e) => onChange({ startDate: e.target.value })}
          />
          <TimeInput
            name="startTime"
            label="시작 시간"
            value={values.startTime}
            disabled={disabled || values.allDay}
            invalid={!!errors.time}
            describedBy={errors.time ? timeErrorId : undefined}
            onChange={(startTime) => onChange({ startTime })}
          />
          <span className={styles.tz}>KST</span>
        </div>
        {errors.startDate && (
          <p id={dateErrorId('startDate')} className={styles.error}>
            {errors.startDate}
          </p>
        )}
      </div>

      <div className={styles.field}>
        <span className={styles.legend}>종료</span>
        <div className={styles.dateTime}>
          <input
            name="endDate"
            type="date"
            className={styles.control}
            aria-label="종료 날짜"
            aria-invalid={errors.endDate || errors.order ? 'true' : undefined}
            aria-describedby={
              errors.endDate ? dateErrorId('endDate') : errors.order ? orderErrorId : undefined
            }
            value={values.endDate}
            disabled={disabled}
            onChange={(e) => onChange({ endDate: e.target.value })}
          />
          <TimeInput
            name="endTime"
            label="종료 시간"
            value={values.endTime}
            disabled={disabled || values.allDay}
            invalid={!!errors.time}
            describedBy={errors.time ? timeErrorId : undefined}
            onChange={(endTime) => onChange({ endTime })}
          />
        </div>
        {errors.endDate && (
          <p id={dateErrorId('endDate')} className={styles.error}>
            {errors.endDate}
          </p>
        )}
        {errors.order && (
          <p id={orderErrorId} className={styles.error}>
            {errors.order}
          </p>
        )}
        {errors.time && (
          <p id={timeErrorId} className={styles.error}>
            {errors.time}
          </p>
        )}
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={values.allDay}
            disabled={disabled}
            onChange={(e) => onToggleAllDay(e.target.checked)}
          />
          종일
        </label>
      </div>

      <div className={styles.field}>
        <label htmlFor={`${id}-description`}>설명</label>
        <textarea
          id={`${id}-description`}
          name="description"
          className={styles.textarea}
          rows={4}
          value={values.description}
          disabled={disabled}
          aria-invalid={errors.description ? 'true' : undefined}
          aria-describedby={errors.description ? `${id}-description-error` : undefined}
          onChange={(e) => onChange({ description: e.target.value })}
        />
        <div className={styles.counter}>
          <CharCounter value={values.description} max={DESCRIPTION_MAX} />
        </div>
        {errors.description && (
          <p id={`${id}-description-error`} className={styles.error}>
            {errors.description}
          </p>
        )}
      </div>

      <RepeatFields
        values={values}
        errors={errors}
        disabled={disabled}
        wasRecurring={wasRecurring}
        onChange={onChange}
      />

      <label className={styles.check}>
        <input
          type="checkbox"
          checked={values.completed}
          disabled={disabled}
          onChange={(e) => onChange({ completed: e.target.checked })}
        />
        완료로 표시
      </label>
    </form>
  );
}
