import type { Id, LocalDate, Occurrence, UserSummary } from '../../api/types.ts';
import EmptyState from '../../components/EmptyState.tsx';
import ScheduleRow from '../../components/ScheduleRow.tsx';
import { formatLocalDateWithDay } from '../../lib/kst.ts';
import styles from './CalendarPage.module.css';

interface Props {
  date: LocalDate;
  items: readonly Occurrence[];
  labelOf: (owner: UserSummary) => string;
  onOpen: (id: Id) => void;
  onCreate: (date: LocalDate) => void;
}

// 모바일: 선택한 날짜의 일정 목록. 행은 목록 화면과 같은 ScheduleRow 라 아이콘·소유자 칩이 유지된다(BR-19).
export default function MobileDayList({ date, items, labelOf, onOpen, onCreate }: Props) {
  const [, month, day] = date.split('-').map(Number) as [number, number, number];
  const weekday = formatLocalDateWithDay(date).slice(-3);
  return (
    <section className={styles.dayList} aria-label="선택한 날짜의 일정">
      <header className={styles.dayHeader}>
        <h2 className={styles.dayTitle}>{`${month}월 ${day}일 ${weekday}`}</h2>
        {items.length > 0 && <span className={styles.dayCount}>{`${items.length}건`}</span>}
      </header>
      {items.length === 0 ? (
        <EmptyState message="이 날은 일정이 없습니다." />
      ) : (
        <ul className={styles.rows}>
          {items.map((o) => (
            <ScheduleRow
              key={`${o.schedule.id}:${o.startDate}`}
              schedule={o.schedule}
              period={o}
              ownerLabel={o.schedule.isReadOnly ? labelOf(o.schedule.owner) : undefined}
              onOpen={onOpen}
            />
          ))}
        </ul>
      )}
      <button type="button" className={styles.createOnDate} onClick={() => onCreate(date)}>
        + 이 날짜에 일정 등록
      </button>
    </section>
  );
}
