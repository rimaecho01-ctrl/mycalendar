import { useEffect, useMemo, useRef } from 'react';
import FullCalendar from '@fullcalendar/react';
import koLocale from '@fullcalendar/core/locales/ko';
import interactionPlugin from '@fullcalendar/interaction';
import timeGridPlugin from '@fullcalendar/timegrid';
import type { Id, LocalDate, LocalTime, Occurrence, UserSummary } from '../../api/types.ts';
import { logger } from '../../lib/logger.ts';
import { kstWallClockAsUtc } from '../../lib/kst.ts';
import EventContent from './EventContent.tsx';
import { slotClickTarget, toTimeGridEvents } from './occurrence-events.ts';
import type { FcEvent } from './occurrence-events.ts';
import styles from './TimeGrid.module.css';

const DAY_NAMES = '일월화수목금토';

interface Props {
  view: 'week' | 'day';
  date: LocalDate;
  items: readonly Occurrence[]; // 서버가 전개한 회차 그대로(L-09)
  loading: boolean;
  labelOf: (owner: UserSummary) => string;
  now?: () => Date;
  onOpenSchedule: (id: Id) => void;
  onSlotClick: (date: LocalDate, time?: LocalTime) => void;
}

// FullCalendar 주/일 뷰. 뷰별로 재마운트하고 날짜 이동은 gotoDate 로 한다.
export default function TimeGrid({
  view,
  date,
  items,
  loading,
  labelOf,
  now = kstWallClockAsUtc,
  onOpenSchedule,
  onSlotClick,
}: Props) {
  const calendarRef = useRef<FullCalendar>(null);
  const events = useMemo(() => toTimeGridEvents(items), [items]);

  useEffect(() => {
    // FC 는 React 렌더 중(이펙트)에 호출되면 flushSync 경고를 낸다: 마이크로태스크로 렌더 밖에서 호출
    queueMicrotask(() => calendarRef.current?.getApi().gotoDate(date));
  }, [date]);

  return (
    <div className={styles.wrapper} data-loading={loading ? 'true' : undefined}>
      <FullCalendar
        key={view}
        ref={calendarRef}
        plugins={[timeGridPlugin, interactionPlugin]}
        initialView={view === 'week' ? 'timeGridWeek' : 'timeGridDay'}
        initialDate={date}
        headerToolbar={false}
        locale={koLocale}
        closeHint="닫기"
        firstDay={0}
        timeZone="UTC"
        now={() => now()}
        nowIndicator
        nowIndicatorSnap={false}
        slotDuration="00:30:00"
        slotLabelInterval="01:00"
        slotLabelContent={(arg) => `${String(arg.date.getUTCHours()).padStart(2, '0')}:00`}
        slotMinTime="00:00:00"
        slotMaxTime="24:00:00"
        scrollTime="08:00:00"
        allDaySlot
        allDayText="종일"
        slotEventOverlap={false}
        defaultTimedEventDuration="00:30:00"
        dayHeaders={view === 'week'}
        dayHeaderContent={(arg) => `${arg.date.getUTCDate()} ${DAY_NAMES[arg.date.getUTCDay()]}`}
        dayHeaderClassNames={(arg) => (arg.date.getUTCDay() === 0 ? [styles.sunday!] : [])}
        height="100%"
        events={events}
        eventOrder="order"
        eventContent={(arg) => (
          <EventContent event={arg.event} labelOf={labelOf} showTime="range" />
        )}
        eventClick={(arg) => {
          arg.jsEvent.preventDefault();
          const { schedule } = (arg.event as unknown as { extendedProps: FcEvent['extendedProps'] })
            .extendedProps;
          onOpenSchedule(schedule.id);
        }}
        dateClick={(arg) => {
          logger.debug('빈 시간 칸 클릭으로 등록 열기');
          const t = slotClickTarget(arg.date, arg.allDay);
          onSlotClick(t.date, t.time);
        }}
      />
    </div>
  );
}
