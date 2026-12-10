import type { CSSProperties } from 'react';
import type { EventContentArg } from '@fullcalendar/core';
import type { UserSummary } from '../../api/types.ts';
import CategoryIcon from '../../components/CategoryIcon.tsx';
import { MINE_COLOR, ownerColor } from '../../lib/owner-color.ts';
import type { FcEvent } from './occurrence-events.ts';
import styles from './EventContent.module.css';

type BarStyle = CSSProperties & { '--bar': string };

interface Props {
  event: EventContentArg['event'];
  labelOf: (owner: UserSummary) => string;
  showTime: 'prefix' | 'range'; // 월 뷰: HH:mm 접두 한 줄 / 주·일 뷰: 둘째 줄 HH:mm~HH:mm
}

// 월·주·일 뷰 공용 이벤트 내용. 내 일정은 카테고리 아이콘, 공유는 소유자 이름(BR-19).
export default function EventContent({ event, labelOf, showTime }: Props) {
  const { schedule, startTime, endTime } = (
    event as unknown as { extendedProps: FcEvent['extendedProps'] }
  ).extendedProps;
  const mine = !schedule.isReadOnly;
  const bar: BarStyle = { '--bar': mine ? MINE_COLOR : ownerColor(schedule.ownerId) };
  const timed = startTime !== null && endTime !== null;
  return (
    <div
      className={styles.event}
      style={bar}
      data-allday={startTime ? undefined : 'true'}
      data-mode={showTime}
    >
      <div className={styles.line}>
        {mine ? (
          <CategoryIcon name={schedule.categoryName ?? ''} />
        ) : (
          <span className={styles.owner}>{labelOf(schedule.owner)}</span>
        )}
        {showTime === 'prefix' && startTime && <span className={styles.time}>{startTime}</span>}
        <span className={styles.title} data-completed={schedule.completed || undefined}>
          {schedule.title}
        </span>
      </div>
      {showTime === 'range' && timed && (
        <div className={styles.time}>{`${startTime}~${endTime}`}</div>
      )}
    </div>
  );
}
