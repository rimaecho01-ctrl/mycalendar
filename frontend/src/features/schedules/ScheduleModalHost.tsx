import ScheduleDetailModal from './ScheduleDetailModal.tsx';
import ScheduleFormModal from './ScheduleFormModal.tsx';
import { useScheduleModal } from './schedule-modal-route.ts';

// AppShell 에 하나 둔다. URL 쿼리(?schedule=…)가 열린 모달을 정한다.
export default function ScheduleModalHost() {
  const modal = useScheduleModal();
  const { state } = modal;
  if (!state) return null;
  switch (state.kind) {
    case 'create':
      return (
        <ScheduleFormModal
          mode="create"
          date={state.date}
          time={state.time}
          onClose={modal.close}
        />
      );
    case 'detail':
      // id 가 바뀌면 상태(삭제 플래그 등)를 새로 시작한다.
      return (
        <ScheduleDetailModal
          key={state.id}
          id={state.id}
          onClose={modal.close}
          onEdit={modal.openEdit}
        />
      );
    case 'edit':
      return (
        <ScheduleFormModal
          key={state.id}
          mode="edit"
          id={state.id}
          onClose={modal.close}
          onReplaceWithDetail={modal.replaceWithDetail}
        />
      );
  }
}
