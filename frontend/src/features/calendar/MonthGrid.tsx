import { useEffect, useMemo, useRef } from 'react';
import FullCalendar from '@fullcalendar/react';
import koLocale from '@fullcalendar/core/locales/ko';
import dayGridPlugin from '@fullcalendar/daygrid';
import type { DayCellContentArg } from '@fullcalendar/core';
import type { Id, LocalDate, Occurrence } from '../../api/types.ts';
import type { Breakpoint } from '../../lib/useBreakpoint.ts';
import { kstWallClockAsUtc } from '../../lib/kst.ts';
import { MINE_COLOR, ownerColor } from '../../lib/owner-color.ts';
import { dayButtonLabel } from './calendar-labels.ts';
import type { MonthKey } from './calendar-range.ts';
import EventContent from './EventContent.tsx';
import { dotsOf, groupByDate, toFcEvents } from './occurrence-events.ts';
import type { FcEvent } from './occurrence-events.ts';
import styles from './MonthGrid.module.css';

const DAY_NAMES = '일월화수목금토';
const MAX_BARS: Record<Breakpoint, number> = { desktop: 3, tablet: 2, mobile: 3 };

interface Props {
  month: MonthKey;
  items: readonly Occurrence[]; // 서버가 전개한 회차 그대로(L-09)
  rangeStart: LocalDate;
  rangeEnd: LocalDate;
  loading: boolean;
  breakpoint: Breakpoint;
  selectedDate: LocalDate;
  labelOf: (owner: Occurrence['schedule']['owner']) => string;
  onOpenSchedule: (id: Id) => void;
  onCellClick: (date: LocalDate) => void; // 데스크톱·태블릿: 등록, 모바일: 날짜 선택
}

// FullCalendar 월 뷰. 모바일은 FC 이벤트를 쓰지 않고 날짜 칸에 점만 그린다(NFR-01).
export default function MonthGrid({
  month,
  items,
  rangeStart,
  rangeEnd,
  loading,
  breakpoint,
  selectedDate,
  labelOf,
  onOpenSchedule,
  onCellClick,
}: Props) {
  const calendarRef = useRef<FullCalendar>(null);
  const mobile = breakpoint === 'mobile';
  const events = useMemo(() => (mobile ? [] : toFcEvents(items)), [items, mobile]);
  const byDate = useMemo(
    () => (mobile ? groupByDate(items, rangeStart, rangeEnd) : null),
    [items, mobile, rangeStart, rangeEnd],
  );

  // 월 이동은 우리 상태가 주도한다.
  useEffect(() => {
    // FC 는 React 렌더 중(이펙트)에 호출되면 flushSync 경고를 낸다: 마이크로태스크로 렌더 밖에서 호출
    queueMicrotask(() => calendarRef.current?.getApi().gotoDate(`${month}-01`));
  }, [month]);

  // dayCellDidMount 는 칸마다 한 번만 불리므로 최신 콜백은 ref 로 읽는다.
  const cellClickRef = useRef(onCellClick);
  useEffect(() => {
    cellClickRef.current = onCellClick;
  });

  const dayCellContent = (arg: DayCellContentArg) => {
    const date = arg.date.toISOString().slice(0, 10);
    const day = arg.date.getUTCDate();
    if (!mobile) return <span className={styles.dayNumber}>{day}</span>;
    const list = byDate?.get(date) ?? [];
    const { dots, extra } = dotsOf(list);
    const label = dayButtonLabel(date, list.length);
    return (
      <button
        type="button"
        className={styles.dayButton}
        aria-label={label}
        aria-pressed={date === selectedDate}
      >
        <span className={styles.dayNumber}>{day}</span>
        <span className={styles.dots} aria-hidden="true">
          {dots.map((d, i) => (
            <span
              key={i}
              className={styles.dot}
              style={{ background: d === 'mine' ? MINE_COLOR : ownerColor(d) }}
            />
          ))}
          {extra > 0 && <span className={styles.extra}>{extra}</span>}
        </span>
      </button>
    );
  };

  return (
    <div className={styles.wrapper} data-loading={loading ? 'true' : undefined}>
      <FullCalendar
        ref={calendarRef}
        plugins={[dayGridPlugin]}
        initialView="dayGridMonth"
        initialDate={`${month}-01`}
        headerToolbar={false}
        locale={koLocale}
        closeHint="닫기"
        firstDay={0}
        fixedWeekCount
        timeZone="UTC"
        height="auto"
        events={events}
        eventOrder="order"
        dayMaxEvents={mobile ? false : MAX_BARS[breakpoint]}
        moreLinkContent={(arg) => `+${arg.num}개`}
        moreLinkClick="popover"
        dayHeaderContent={(arg) => DAY_NAMES[arg.date.getUTCDay()]}
        dayHeaderClassNames={(arg) => (arg.date.getUTCDay() === 0 ? [styles.sunday!] : [])}
        dayCellClassNames={(arg) => {
          const date = arg.date.toISOString().slice(0, 10);
          return [
            ...(arg.date.getUTCDay() === 0 ? [styles.sunday!] : []),
            ...(mobile && date === selectedDate ? [styles.selected!] : []),
          ];
        }}
        dayCellContent={dayCellContent}
        dayCellDidMount={(arg) => {
          const date = arg.el.dataset.date;
          if (!date) return;
          arg.el.addEventListener('click', (e) => {
            if ((e.target as Element).closest('.fc-event, .fc-more-link')) return;
            cellClickRef.current(date);
          });
        }}
        now={() => kstWallClockAsUtc()}
        eventContent={(arg) => (
          <EventContent event={arg.event} labelOf={labelOf} showTime="prefix" />
        )}
        eventClick={(arg) => {
          arg.jsEvent.preventDefault();
          const { schedule } = (arg.event as unknown as { extendedProps: FcEvent['extendedProps'] })
            .extendedProps;
          onOpenSchedule(schedule.id);
        }}
      />
    </div>
  );
}
