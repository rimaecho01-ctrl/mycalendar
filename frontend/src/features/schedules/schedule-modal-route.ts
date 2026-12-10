import { useCallback, useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import type { Id, LocalDate, LocalTime } from '../../api/types.ts';

export type ScheduleModalState =
  | { kind: 'create'; date: LocalDate | null; time?: LocalTime }
  | { kind: 'detail'; id: Id }
  | { kind: 'edit'; id: Id };

const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/;
const LOCAL_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const POSITIVE_INT = /^[1-9]\d*$/;

function validDate(value: string | null): value is LocalDate {
  if (value === null || !LOCAL_DATE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

// 일정 등록·상세·수정은 쿼리 파라미터 모달이다. 잘못된 값은 모달 없음.
export function parseScheduleModal(params: URLSearchParams): ScheduleModalState | null {
  const value = params.get('schedule');
  if (value === null) return null;
  if (value === 'new') {
    const date = params.get('date');
    const time = params.get('time');
    if (validDate(date)) {
      return time !== null && LOCAL_TIME.test(time)
        ? { kind: 'create', date, time }
        : { kind: 'create', date };
    }
    return { kind: 'create', date: null };
  }
  if (!POSITIVE_INT.test(value)) return null;
  const id = Number(value);
  if (!Number.isSafeInteger(id)) return null;
  return { kind: params.get('mode') === 'edit' ? 'edit' : 'detail', id };
}

interface ModalNavState {
  fromModal?: boolean;
}

export function useScheduleModal() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const state = useMemo(() => parseScheduleModal(params), [params]);
  const fromModal = (location.state as ModalNavState | null)?.fromModal === true;

  const searchWith = useCallback(
    (set: Record<string, string>) => {
      const next = new URLSearchParams(params);
      ['schedule', 'mode', 'date', 'time'].forEach((k) => next.delete(k));
      Object.entries(set).forEach(([k, v]) => next.set(k, v));
      const text = next.toString();
      return text ? `?${text}` : '';
    },
    [params],
  );

  // 새로 여는 것은 push 해 닫을 때 뒤로 가면 원래 화면이다.
  const open = useCallback(
    (set: Record<string, string>) =>
      void navigate({ search: searchWith(set) }, { state: { fromModal: true } }),
    [navigate, searchWith],
  );
  // 모달 안 전환(상세→수정, 수정→상세)은 replace 로 기록을 늘리지 않는다.
  const swap = useCallback(
    (set: Record<string, string>) =>
      void navigate({ search: searchWith(set) }, { replace: true, state: location.state }),
    [navigate, searchWith, location.state],
  );

  return {
    state,
    openCreate: (date?: LocalDate, time?: LocalTime) =>
      open(date ? { schedule: 'new', date, ...(time ? { time } : {}) } : { schedule: 'new' }),
    openDetail: (id: Id) => open({ schedule: String(id) }),
    openEdit: (id: Id) => swap({ schedule: String(id), mode: 'edit' }),
    replaceWithDetail: (id: Id) => swap({ schedule: String(id) }),
    close: () => {
      if (fromModal) void navigate(-1);
      else void navigate({ search: searchWith({}) }, { replace: true });
    },
  };
}
