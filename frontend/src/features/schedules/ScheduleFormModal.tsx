import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { isApiError } from '../../api/api-error.ts';
import type { Id, LocalDate, LocalTime } from '../../api/types.ts';
import ConfirmDialog from '../../components/ConfirmDialog.tsx';
import ErrorBanner from '../../components/ErrorBanner.tsx';
import Modal from '../../components/Modal.tsx';
import Skeleton from '../../components/Skeleton.tsx';
import SubmitButton from '../../components/SubmitButton.tsx';
import { useToast } from '../../components/useToast.ts';
import { nextWholeHourRange } from '../../lib/kst.ts';
import { logger } from '../../lib/logger.ts';
import { CATEGORIES_KEY, useCategories } from '../categories/categories-query.ts';
import actions from './ScheduleActions.module.css';
import DeleteScheduleDialog from './DeleteScheduleDialog.tsx';
import ScheduleForm, { SCHEDULE_FORM_ID } from './ScheduleForm.tsx';
import type { CategoryOption } from './ScheduleForm.tsx';
import {
  FIRST_ERROR_ORDER,
  FORM_MESSAGES,
  initialCreateValues,
  isDirty,
  mapServerError,
  toCreateInput,
  toUpdateInput,
  validateScheduleForm,
  valuesFromSchedule,
} from './schedule-form.ts';
import type { ScheduleFormErrors, ScheduleFormValues } from './schedule-form.ts';
import { DIALOG_APPLY_ALL } from './schedule-recurrence.ts';
import { useCreateSchedule, useUpdateSchedule } from './schedule-mutations.ts';
import { logScheduleError, useSchedule } from './schedules-query.ts';

type Clock = () => Date;
// 오류 키 → 입력 name. 순서 오류는 종료 날짜, 시간 오류는 시작 시간으로 포커스한다.
const FOCUS_NAME: Record<keyof ScheduleFormErrors, string> = {
  title: 'title',
  startDate: 'startDate',
  endDate: 'endDate',
  time: 'startTime',
  order: 'endDate',
  description: 'description',
  repeatPeriod: 'repeat',
  repeatUntil: 'repeatUntil',
};

const systemClock: Clock = () => new Date();

type Props =
  | { mode: 'create'; date: LocalDate | null; time?: LocalTime; onClose: () => void; clock?: Clock }
  | {
      mode: 'edit';
      id: Id;
      onClose: () => void;
      onReplaceWithDetail: (id: Id) => void;
      clock?: Clock;
    };

// 등록·수정 모달. 입력값은 마운트 때 한 번 복사하고, 이후 refetch 가 덮어쓰지 않는다.
export default function ScheduleFormModal(props: Props) {
  return props.mode === 'create' ? <CreateModal {...props} /> : <EditModal {...props} />;
}

function CreateModal({
  date,
  time,
  onClose,
  clock = systemClock,
}: Extract<Props, { mode: 'create' }>) {
  const [initial] = useState(() => initialCreateValues(date, null, clock(), time));
  return <FormModal mode="create" initial={initial} onClose={onClose} clock={clock} />;
}

function EditModal({
  id,
  onClose,
  onReplaceWithDetail,
  clock = systemClock,
}: Extract<Props, { mode: 'edit' }>) {
  const [deleted, setDeleted] = useState(false);
  const [vanished, setVanished] = useState(false);
  const { data: schedule, error, refetch, isFetching } = useSchedule(id, !deleted);
  const readOnly = schedule?.isReadOnly === true;

  useEffect(() => {
    if (!readOnly) return;
    logger.debug('수정 진입이 공유 일정이라 상세로 보냄');
    onReplaceWithDetail(id);
    // 공유 일정을 한 번 감지했을 때만 이동한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readOnly]);

  const gone = vanished || (isApiError(error) && error.status === 404);
  if (gone) {
    return (
      <Modal
        title="일정 수정"
        onClose={onClose}
        footer={
          <button type="button" className={actions.secondary} onClick={onClose}>
            닫기
          </button>
        }
      >
        <p role="alert">{FORM_MESSAGES.scheduleNotFound}</p>
      </Modal>
    );
  }
  if (!schedule || readOnly) {
    return (
      <Modal title="일정 수정" onClose={onClose}>
        {error && !schedule ? (
          <ErrorBanner onRetry={() => void refetch()} retrying={isFetching} />
        ) : (
          <Skeleton rows={4} />
        )}
      </Modal>
    );
  }
  return (
    <FormModal
      key={schedule.id}
      mode="edit"
      scheduleId={schedule.id}
      scheduleTitle={schedule.title}
      scheduleCategory={
        schedule.categoryId === null
          ? null
          : { id: schedule.categoryId, name: schedule.categoryName ?? '' }
      }
      initial={valuesFromSchedule(schedule)}
      onClose={onClose}
      onDeleted={() => setDeleted(true)}
      onNotFound={() => setVanished(true)}
      clock={clock}
    />
  );
}

interface FormModalProps {
  mode: 'create' | 'edit';
  initial: ScheduleFormValues;
  scheduleId?: Id;
  scheduleTitle?: string;
  scheduleCategory?: CategoryOption | null;
  onClose: () => void;
  onDeleted?: () => void;
  onNotFound?: () => void;
  clock: Clock;
}

function FormModal({
  mode,
  initial,
  scheduleId = 0,
  scheduleTitle = '',
  scheduleCategory = null,
  onClose,
  onDeleted,
  onNotFound,
  clock,
}: FormModalProps) {
  const client = useQueryClient();
  const toast = useToast();
  const categoriesQuery = useCategories();
  const create = useCreateSchedule();
  const update = useUpdateSchedule(scheduleId);
  const initialRef = useRef(initial);
  const submittingRef = useRef(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<ScheduleFormErrors>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmApply, setConfirmApply] = useState(false);
  const [focusReq, setFocusReq] = useState<{ key: keyof ScheduleFormErrors } | null>(null);

  const categories = categoriesQuery.data ?? [];
  const defaultCategory = categories.find((c) => c.isDefault);
  // 저장 시 선택하지 않았으면 '기본'. 목록 조회가 실패했으면 null 을 보내 서버가 '기본'으로 정한다(BR-06) [가정].
  const effectiveCategoryId = values.categoryId ?? defaultCategory?.id ?? null;
  const options: CategoryOption[] = categories.map((c) => ({ id: c.id, name: c.name }));
  if (scheduleCategory && !options.some((o) => o.id === scheduleCategory.id)) {
    options.unshift(scheduleCategory);
  }

  useEffect(() => {
    if (!focusReq) return;
    document
      .getElementById(SCHEDULE_FORM_ID)
      ?.querySelector<HTMLElement>(`[name="${FOCUS_NAME[focusReq.key]}"]`)
      ?.focus();
    // 요청이 바뀔 때만 실행한다.
  }, [focusReq]);

  const patch = (p: Partial<ScheduleFormValues>) => setValues((v) => ({ ...v, ...p }));
  const toggleAllDay = (allDay: boolean) =>
    setValues((v) => ({
      ...v,
      allDay,
      ...(allDay ? { startTime: '', endTime: '' } : nextWholeHourRange(clock())),
    }));

  const requestClose = () => {
    if (submittingRef.current) return;
    if (isDirty(values, initialRef.current)) setConfirmClose(true);
    else onClose();
  };

  const [wasRecurring] = useState(initial.repeat !== 'NONE');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    const found = validateScheduleForm(values);
    setErrors(found);
    setBanner(null);
    const first = FIRST_ERROR_ORDER.find((k) => found[k]);
    if (first) {
      logger.debug('일정 폼 검증 실패', FIRST_ERROR_ORDER.filter((k) => found[k]).join(','));
      setFocusReq({ key: first });
      return;
    }
    // D-03: 원래 반복이던 일정의 수정은 전체 회차에 적용된다.
    if (mode === 'edit' && wasRecurring) {
      setConfirmApply(true);
      return;
    }
    void save();
  };

  const save = async () => {
    if (submittingRef.current) return;
    setBanner(null);
    submittingRef.current = true;
    setPending(true);
    const sending = { ...values, categoryId: effectiveCategoryId };
    try {
      if (mode === 'create') await create.mutateAsync(toCreateInput(sending));
      else await update.mutateAsync(toUpdateInput(sending));
      logger.debug('일정 저장 성공');
      toast.show(FORM_MESSAGES.saved);
      onClose();
    } catch (error) {
      logScheduleError('일정 저장 실패', error);
      const mapped = mapServerError(error, values.repeat);
      if (mapped.notFound) {
        onNotFound?.();
        return;
      }
      if (isApiError(error, 'CATEGORY_NOT_FOUND')) {
        void client.invalidateQueries({ queryKey: CATEGORIES_KEY });
      }
      setErrors(mapped.fields);
      setBanner(mapped.banner);
      const key = FIRST_ERROR_ORDER.find((k) => mapped.fields[k]);
      if (key) setFocusReq({ key });
    } finally {
      submittingRef.current = false;
      setPending(false);
    }
  };

  return (
    <>
      <Modal
        title={mode === 'create' ? '일정 등록' : '일정 수정'}
        onClose={requestClose}
        initialFocusRef={titleRef}
        footer={
          <div className={actions.actions}>
            {mode === 'edit' && (
              <button
                type="button"
                className={`${actions.danger} ${actions.spacer}`}
                disabled={pending}
                onClick={() => setConfirmDelete(true)}
              >
                삭제
              </button>
            )}
            <button
              type="button"
              className={actions.secondary}
              disabled={pending}
              onClick={requestClose}
            >
              취소
            </button>
            <div className={actions.grow}>
              <SubmitButton pending={pending} form={SCHEDULE_FORM_ID}>
                저장
              </SubmitButton>
            </div>
          </div>
        }
      >
        <ScheduleForm
          values={values}
          errors={errors}
          banner={banner}
          recurringBanner={mode === 'edit' && wasRecurring}
          wasRecurring={wasRecurring}
          categories={options}
          selectedCategoryId={effectiveCategoryId ?? ''}
          titleRef={titleRef}
          disabled={pending}
          onChange={patch}
          onToggleAllDay={toggleAllDay}
          onSubmit={submit}
        />
      </Modal>
      {confirmClose && (
        <ConfirmDialog
          title="작성 중인 내용이 사라집니다."
          message="닫으면 입력한 내용이 저장되지 않습니다."
          cancelLabel="계속 작성"
          confirmLabel="닫기"
          onCancel={() => setConfirmClose(false)}
          onConfirm={() => {
            logger.debug('일정 폼 작성 취소');
            onClose();
          }}
        />
      )}
      {confirmApply && (
        <ConfirmDialog
          title={DIALOG_APPLY_ALL.title}
          message={DIALOG_APPLY_ALL.message}
          cancelLabel={DIALOG_APPLY_ALL.cancelLabel}
          confirmLabel={DIALOG_APPLY_ALL.confirmLabel}
          tone="primary"
          onCancel={() => setConfirmApply(false)}
          onConfirm={() => {
            logger.debug('반복 일정 전체 적용 확인');
            setConfirmApply(false);
            void save();
          }}
        />
      )}
      {confirmDelete && (
        <DeleteScheduleDialog
          schedule={{ id: scheduleId, title: scheduleTitle }}
          recurring={wasRecurring}
          onCancel={() => setConfirmDelete(false)}
          onDeleted={() => {
            onDeleted?.();
            onClose();
          }}
        />
      )}
    </>
  );
}
