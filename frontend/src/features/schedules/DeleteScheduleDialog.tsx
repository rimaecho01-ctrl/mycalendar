import type { Schedule } from '../../api/types.ts';
import ConfirmDialog from '../../components/ConfirmDialog.tsx';
import { useToast } from '../../components/useToast.ts';
import { logger } from '../../lib/logger.ts';
import { FORM_MESSAGES } from './schedule-form.ts';
import { deleteSeriesMessage } from './schedule-recurrence.ts';
import { useDeleteSchedule } from './schedule-mutations.ts';
import { logScheduleError } from './schedules-query.ts';

interface Props {
  schedule: Pick<Schedule, 'id' | 'title'>;
  recurring?: boolean;
  onDeleted: () => void;
  onCancel: () => void;
}

// D-01. 실패하면 다이얼로그를 유지하고 ConfirmDialog 의 실패 문구를 보인다.
export default function DeleteScheduleDialog({
  schedule,
  recurring = false,
  onDeleted,
  onCancel,
}: Props) {
  const remove = useDeleteSchedule(schedule.id);
  const toast = useToast();

  const confirm = async () => {
    try {
      await remove.mutateAsync();
    } catch (error) {
      logScheduleError('일정 삭제 실패', error);
      throw error;
    }
    logger.debug('일정 삭제 성공');
    toast.show(FORM_MESSAGES.deleted);
    onDeleted();
  };

  return (
    <ConfirmDialog
      title={recurring ? '반복 일정 전체를 삭제할까요?' : '일정을 삭제할까요?'}
      message={
        recurring
          ? deleteSeriesMessage(schedule.title)
          : `'${schedule.title}' 일정이 삭제됩니다. 되돌릴 수 없습니다.`
      }
      confirmLabel={recurring ? '전체 삭제' : '삭제'}
      onConfirm={confirm}
      onCancel={onCancel}
    />
  );
}
