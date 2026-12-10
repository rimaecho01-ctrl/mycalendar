import { IconBack } from '../../components/icons.tsx';
import { NAV_LABELS } from './calendar-labels.ts';
import type { CalendarView } from './calendar-range.ts';
import styles from './CalendarPage.module.css';

interface Props {
  view: CalendarView;
  mobile: boolean;
  title: string;
  hideNav: boolean; // 모바일 일 뷰: 주 날짜 막대가 이동을 맡는다
  onView: (view: CalendarView) => void;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  onCreate: () => void;
}

const VIEWS: { value: CalendarView; label: string }[] = [
  { value: 'month', label: '월' },
  { value: 'week', label: '주' },
  { value: 'day', label: '일' },
];

// ST-10 도구 줄. 모바일에는 [주]가 없다(W-05).
export default function CalendarToolbar({
  view,
  mobile,
  title,
  hideNav,
  onView,
  onPrev,
  onNext,
  onToday,
  onCreate,
}: Props) {
  const labels = NAV_LABELS[view];
  return (
    <div role="toolbar" aria-label="캘린더 도구" className={styles.toolbar}>
      <div role="group" aria-label="보기 전환" className={styles.views}>
        {VIEWS.filter((v) => !(mobile && v.value === 'week')).map((v) => (
          <button
            key={v.value}
            type="button"
            className={styles.view}
            aria-pressed={view === v.value}
            onClick={() => onView(v.value)}
          >
            {v.label}
          </button>
        ))}
      </div>
      {!hideNav && (
        <div className={styles.nav}>
          <button type="button" className={styles.square} aria-label={labels.prev} onClick={onPrev}>
            <IconBack />
          </button>
          <button
            type="button"
            className={`${styles.square} ${styles.flip}`}
            aria-label={labels.next}
            onClick={onNext}
          >
            <IconBack />
          </button>
        </div>
      )}
      <button type="button" className={styles.today} onClick={onToday}>
        오늘
      </button>
      {!hideNav && (
        <h2 className={styles.month} aria-live="polite">
          {title}
        </h2>
      )}
      <button type="button" className={styles.create} onClick={onCreate}>
        + 일정 등록
      </button>
    </div>
  );
}
