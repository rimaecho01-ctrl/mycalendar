import type { Id, Schedule } from '../api/types.ts';
import { useToggleCompleted } from '../features/schedules/schedule-mutations.ts';
import { formatRecurrence, formatRowPeriod } from '../lib/schedule-format.ts';
import type { SchedulePeriod } from '../lib/schedule-format.ts';
import CategoryIcon from './CategoryIcon.tsx';
import OwnerChip from './OwnerChip.tsx';
import ProgressBadge, { PROGRESS_LABELS } from './ProgressBadge.tsx';
import styles from './ScheduleRow.module.css';

interface Props {
  schedule: Schedule;
  period?: SchedulePeriod; // 반복 회차의 기간. 없으면 일정 자체의 기간
  ownerLabel?: string;
  onOpen: (id: Id) => void;
}

// 목록·모바일 캘린더 공용 행. 읽기 전용 판정은 서버의 isReadOnly 만 본다(L-09).
export default function ScheduleRow({ schedule, period, ownerLabel, onOpen }: Props) {
  const { toggle, pending } = useToggleCompleted();
  const readOnly = schedule.isReadOnly;
  const periodText = formatRowPeriod(period ?? schedule);
  const recurrence = formatRecurrence(schedule.recurrence);
  const badgeText = Object.hasOwn(PROGRESS_LABELS, schedule.progressStatus)
    ? PROGRESS_LABELS[schedule.progressStatus]
    : '';
  return (
    <li className={styles.row}>
      {!readOnly && (
        <input
          type="checkbox"
          className={styles.check}
          aria-label={`${schedule.title} 완료`}
          checked={schedule.completed}
          disabled={pending}
          onChange={() => toggle(schedule)}
        />
      )}
      <button
        type="button"
        className={styles.body}
        aria-label={[
          schedule.title,
          periodText,
          badgeText,
          recurrence && `반복 ${recurrence.slice(2)}`,
        ]
          .filter(Boolean)
          .join(' ')}
        onClick={() => onOpen(schedule.id)}
      >
        <span className={styles.head}>
          {readOnly ? (
            <OwnerChip
              ownerId={schedule.ownerId}
              label={ownerLabel ?? schedule.owner.displayName}
            />
          ) : (
            <CategoryIcon name={schedule.categoryName ?? ''} size="md" />
          )}
          <span
            className={styles.title}
            title={schedule.title}
            data-completed={schedule.completed || undefined}
          >
            {schedule.title}
          </span>
          {recurrence && (
            <span className={styles.repeat} aria-hidden="true">
              {recurrence}
            </span>
          )}
          {readOnly && <span className={styles.readonly}>(읽기 전용)</span>}
        </span>
        <span className={styles.meta}>
          <span className={styles.period}>{periodText}</span>
          <ProgressBadge status={schedule.progressStatus} />
        </span>
      </button>
    </li>
  );
}
