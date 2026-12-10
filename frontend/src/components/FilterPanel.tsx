import { useId, useState } from 'react';
import type { Category, Id, ProgressStatus } from '../api/types.ts';
import { rangeError } from '../features/schedules/schedule-filter.ts';
import type { FilterValue } from '../features/schedules/schedule-filter.ts';
import { ownerColorStyle } from '../lib/owner-color.ts';
import { IconChevronDown } from './icons.tsx';
import { PROGRESS_LABELS } from './ProgressBadge.tsx';
import styles from './FilterPanel.module.css';

export interface FilterOwner {
  id: Id;
  label: string; // 동명이인 처리가 끝난 표시 이름
  isMine: boolean;
}

export interface FilterPanelProps {
  owners: readonly FilterOwner[];
  categories: readonly Category[];
  value: FilterValue;
  onChange: (next: FilterValue) => void;
  onReset: () => void;
  showStatusAndRange: boolean; // 목록 true, 캘린더 false
  resultCount?: number;
  activeCount: number;
}

const STATUSES = Object.keys(PROGRESS_LABELS) as ProgressStatus[];

const toggle = <T,>(list: readonly T[], item: T): T[] =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

// 목록·캘린더 공용. 접힘은 CSS 가 맡고(1024px 이상은 항상 열림) 버튼은 항상 DOM 에 있다.
export default function FilterPanel({
  owners,
  categories,
  value,
  onChange,
  onReset,
  showStatusAndRange,
  resultCount,
  activeCount,
}: FilterPanelProps) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const errorId = useId();
  const error = showStatusAndRange ? rangeError(value.rangeStart, value.rangeEnd) : null;

  return (
    <aside className={styles.panel} aria-label="필터">
      <div className={styles.bar}>
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((o) => !o)}
        >
          {`필터 (${activeCount})`}
          <span className={styles.chevron} data-open={open} aria-hidden="true">
            <IconChevronDown />
          </span>
        </button>
        {resultCount !== undefined && (
          <span className={styles.count}>{`결과 ${resultCount}건`}</span>
        )}
      </div>
      <div id={bodyId} className={styles.body} data-open={open}>
        <fieldset className={styles.group}>
          <legend>소유자</legend>
          {owners.map((o) => (
            <label
              key={o.id}
              className={styles.item}
              style={o.isMine ? undefined : ownerColorStyle(o.id)}
            >
              <input
                type="checkbox"
                checked={!value.ownerOff.includes(o.id)}
                onChange={() => onChange({ ...value, ownerOff: toggle(value.ownerOff, o.id) })}
              />
              <span className={styles.label}>{o.label}</span>
            </label>
          ))}
        </fieldset>
        <fieldset className={styles.group}>
          <legend>카테고리</legend>
          {categories.map((c) => (
            <label key={c.id} className={styles.item}>
              <input
                type="checkbox"
                checked={!value.categoryOff.includes(c.id)}
                onChange={() =>
                  onChange({ ...value, categoryOff: toggle(value.categoryOff, c.id) })
                }
              />
              <span className={styles.label}>{c.name}</span>
            </label>
          ))}
          <p className={styles.note}>내 일정에만 적용</p>
        </fieldset>
        {showStatusAndRange && (
          <>
            <fieldset className={styles.group}>
              <legend>진행 상태</legend>
              {STATUSES.map((s) => (
                <label key={s} className={styles.item}>
                  <input
                    type="checkbox"
                    checked={value.statuses.includes(s)}
                    onChange={() => onChange({ ...value, statuses: toggle(value.statuses, s) })}
                  />
                  <span className={styles.label}>{PROGRESS_LABELS[s]}</span>
                </label>
              ))}
            </fieldset>
            <fieldset className={styles.group}>
              <legend>기간</legend>
              <div className={styles.range}>
                <input
                  type="date"
                  aria-label="기간 시작일"
                  aria-describedby={error ? errorId : undefined}
                  aria-invalid={error ? 'true' : undefined}
                  value={value.rangeStart}
                  onChange={(e) => onChange({ ...value, rangeStart: e.target.value })}
                />
                <span aria-hidden="true">~</span>
                <input
                  type="date"
                  aria-label="기간 종료일"
                  aria-describedby={error ? errorId : undefined}
                  aria-invalid={error ? 'true' : undefined}
                  value={value.rangeEnd}
                  onChange={(e) => onChange({ ...value, rangeEnd: e.target.value })}
                />
              </div>
              {error && (
                <p id={errorId} className={styles.error}>
                  {error}
                </p>
              )}
            </fieldset>
          </>
        )}
        <button type="button" className={styles.reset} onClick={onReset}>
          필터 초기화
        </button>
      </div>
    </aside>
  );
}
