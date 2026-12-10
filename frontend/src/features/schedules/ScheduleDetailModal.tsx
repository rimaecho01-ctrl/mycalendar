import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { isApiError } from '../../api/api-error.ts';
import type { Id, Schedule } from '../../api/types.ts';
import CategoryIcon from '../../components/CategoryIcon.tsx';
import ErrorBanner from '../../components/ErrorBanner.tsx';
import Modal from '../../components/Modal.tsx';
import OwnerChip from '../../components/OwnerChip.tsx';
import ProgressBadge from '../../components/ProgressBadge.tsx';
import Skeleton from '../../components/Skeleton.tsx';
import { ownerColorStyle } from '../../lib/owner-color.ts';
import {
  formatDetailPeriod,
  formatRecurrence,
  formatRecurrenceUntil,
} from '../../lib/schedule-format.ts';
import actions from './ScheduleActions.module.css';
import DeleteScheduleDialog from './DeleteScheduleDialog.tsx';
import { useToggleCompleted } from './schedule-mutations.ts';
import { RECURRENCE_MESSAGES } from './schedule-recurrence.ts';
import { useSchedule } from './schedules-query.ts';
import styles from './ScheduleDetailModal.module.css';

export const DETAIL_GONE_MESSAGE = '더 이상 볼 수 없는 일정입니다.';

interface Props {
  id: Id;
  onClose: () => void;
  onEdit: (id: Id) => void;
}

export default function ScheduleDetailModal({ id, onClose, onEdit }: Props) {
  // 삭제가 끝난 뒤에는 지운 쿼리를 다시 만들어 404 를 부르지 않는다.
  const [deleted, setDeleted] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { data: schedule, error, isPending, refetch, isFetching } = useSchedule(id, !deleted);
  const { toggle, pending } = useToggleCompleted();

  const closeButton = (
    <button type="button" className={actions.secondary} onClick={onClose}>
      닫기
    </button>
  );
  // 로딩·오류·본문이 같은 Modal 을 쓰도록 본문과 footer 만 바꾼다(열린 창이 다시 만들어지지 않는다).
  let body: ReactNode;
  let footer: ReactNode = closeButton;
  if (!schedule) {
    const gone = isApiError(error) && error.status === 404;
    footer = isPending ? null : closeButton;
    body = (
      <>
        {isPending && <Skeleton rows={4} />}
        {gone && <p className={styles.gone}>{DETAIL_GONE_MESSAGE}</p>}
        {error && !gone && <ErrorBanner onRetry={() => void refetch()} retrying={isFetching} />}
      </>
    );
  } else if (schedule.isReadOnly) {
    body = <SharedBody schedule={schedule} />;
  } else {
    body = <MineBody schedule={schedule} pending={pending} onToggle={() => toggle(schedule)} />;
    footer = (
      <div className={actions.actions}>
        <button
          type="button"
          className={`${actions.danger} ${actions.spacer}`}
          onClick={() => setConfirming(true)}
        >
          삭제
        </button>
        <button
          type="button"
          className={`${actions.primary} ${actions.grow}`}
          onClick={() => onEdit(schedule.id)}
        >
          수정
        </button>
      </div>
    );
  }

  return (
    <>
      <Modal title="일정 상세" onClose={onClose} footer={footer}>
        {body}
      </Modal>
      {confirming && schedule && (
        <DeleteScheduleDialog
          schedule={schedule}
          recurring={schedule.recurrence !== null}
          onCancel={() => setConfirming(false)}
          onDeleted={() => {
            setDeleted(true);
            onClose();
          }}
        />
      )}
    </>
  );
}

function Header({ schedule }: { schedule: Schedule }) {
  return (
    <div className={styles.header}>
      <h3 className={styles.title}>{schedule.title}</h3>
      <ProgressBadge status={schedule.progressStatus} />
      {schedule.recurrence && (
        <p className={styles.recurrence}>
          <span>{formatRecurrence(schedule.recurrence)}</span>
          <span className={styles.until}>{` · ${formatRecurrenceUntil(schedule.recurrence)}`}</span>
        </p>
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={styles.row}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function SharedBody({ schedule }: { schedule: Schedule }) {
  const name = schedule.owner.displayName;
  return (
    <>
      <p className={styles.banner} style={ownerColorStyle(schedule.ownerId)}>
        {`${name}님이 공유한 일정입니다. 읽기 전용입니다.`}
      </p>
      <Header schedule={schedule} />
      <dl className={styles.rows}>
        <Row label="소유자">
          <OwnerChip ownerId={schedule.ownerId} label={name} />
        </Row>
        <Row label="기간">{formatDetailPeriod(schedule)}</Row>
        {schedule.description && (
          <Row label="설명">
            <span className={styles.description}>{schedule.description}</span>
          </Row>
        )}
        <Row label="완료 여부">{schedule.completed ? '완료' : '미완료'}</Row>
      </dl>
    </>
  );
}

function MineBody({
  schedule,
  pending,
  onToggle,
}: {
  schedule: Schedule;
  pending: boolean;
  onToggle: () => void;
}) {
  const seriesId = useId();
  const recurring = schedule.recurrence !== null;
  return (
    <>
      <Header schedule={schedule} />
      <dl className={styles.rows}>
        <Row label="기간">{formatDetailPeriod(schedule)}</Row>
        <Row label="카테고리">
          <span className={styles.category}>
            <CategoryIcon name={schedule.categoryName ?? ''} />
            {schedule.categoryName}
          </span>
        </Row>
        {schedule.description && (
          <Row label="설명">
            <span className={styles.description}>{schedule.description}</span>
          </Row>
        )}
      </dl>
      <label className={styles.complete}>
        <input
          type="checkbox"
          checked={schedule.completed}
          disabled={pending}
          aria-describedby={recurring ? seriesId : undefined}
          onChange={onToggle}
        />
        완료로 표시
      </label>
      {recurring && (
        <p id={seriesId} className={styles.note}>
          {RECURRENCE_MESSAGES.seriesNote}
        </p>
      )}
    </>
  );
}
