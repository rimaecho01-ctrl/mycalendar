import { useMemo } from 'react';
import type { LocalDate, Occurrence } from '../../api/types.ts';
import { IconBack } from '../../components/icons.tsx';
import { MINE_COLOR, ownerColor } from '../../lib/owner-color.ts';
import { dayButtonLabel, NAV_LABELS } from './calendar-labels.ts';
import { addDays, weekRange } from './calendar-range.ts';
import { dotsOf, groupByDate } from './occurrence-events.ts';
import styles from './WeekStrip.module.css';

const DAY_NAMES = '일월화수목금토';

interface Props {
  date: LocalDate;
  today: LocalDate;
  items: readonly Occurrence[]; // 그 주 조회 결과
  onSelect: (date: LocalDate) => void;
  onPrevWeek: () => void;
  onNextWeek: () => void;
}

// W-05 모바일 일 뷰의 주 날짜 막대: < 일 월 화 수 목 금 토 >
export default function WeekStrip({ date, today, items, onSelect, onPrevWeek, onNextWeek }: Props) {
  const { rangeStart, rangeEnd } = weekRange(date);
  const byDate = useMemo(
    () => groupByDate(items, rangeStart, rangeEnd),
    [items, rangeStart, rangeEnd],
  );
  const days = Array.from({ length: 7 }, (_, i) => addDays(rangeStart, i));
  return (
    <div role="group" aria-label="주 날짜 막대" className={styles.strip}>
      <button
        type="button"
        className={styles.arrow}
        aria-label={NAV_LABELS.week.prev}
        onClick={onPrevWeek}
      >
        <IconBack />
      </button>
      <ul className={styles.days}>
        {days.map((d, i) => {
          const list = byDate.get(d) ?? [];
          const { dots, extra } = dotsOf(list);
          return (
            <li key={d} className={styles.day} data-sunday={i === 0 ? 'true' : undefined}>
              <button
                type="button"
                className={styles.button}
                aria-label={dayButtonLabel(d, list.length)}
                aria-pressed={d === date}
                onClick={() => onSelect(d)}
              >
                <span className={styles.weekday}>{DAY_NAMES[i]}</span>
                <span className={styles.number} data-today={d === today ? 'true' : undefined}>
                  {Number(d.slice(8))}
                </span>
                <span className={styles.dots} aria-hidden="true">
                  {dots.map((o, k) => (
                    <span
                      key={k}
                      className={styles.dot}
                      style={{ background: o === 'mine' ? MINE_COLOR : ownerColor(o) }}
                    />
                  ))}
                  {extra > 0 && <span className={styles.extra}>{extra}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        className={`${styles.arrow} ${styles.flip}`}
        aria-label={NAV_LABELS.week.next}
        onClick={onNextWeek}
      >
        <IconBack />
      </button>
    </div>
  );
}
