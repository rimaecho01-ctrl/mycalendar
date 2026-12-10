import { lazy, Suspense, useState } from 'react';
import ErrorBanner from '../../components/ErrorBanner.tsx';
import FilterPanel from '../../components/FilterPanel.tsx';
import PageHeader from '../../components/PageHeader.tsx';
import { kstToday } from '../../lib/kst.ts';
import { logger } from '../../lib/logger.ts';
import { useBreakpoint } from '../../lib/useBreakpoint.ts';
import { useCategories } from '../categories/categories-query.ts';
import {
  DEFAULT_FILTER,
  activeFilterCount,
  buildOwnerCategoryQuery,
} from '../schedules/schedule-filter.ts';
import type { FilterValue } from '../schedules/schedule-filter.ts';
import { useScheduleModal } from '../schedules/schedule-modal-route.ts';
import { useFilterOwners } from '../schedules/useFilterOwners.ts';
import { changeView, goToday, moveCursor, selectDate } from './calendar-cursor.ts';
import type { CalendarCursor } from './calendar-cursor.ts';
import { dayTitle, toolbarTitle } from './calendar-labels.ts';
import { addDays, effectiveView, monthOf, rangeFor } from './calendar-range.ts';
import type { CalendarView } from './calendar-range.ts';
import CalendarToolbar from './CalendarToolbar.tsx';
import MobileDayList from './MobileDayList.tsx';
import MonthGrid from './MonthGrid.tsx';
import { groupByDate } from './occurrence-events.ts';
import WeekStrip from './WeekStrip.tsx';
import { useOccurrences } from './useOccurrences.ts';
import styles from './CalendarPage.module.css';

// 주/일 뷰는 timegrid·interaction 플러그인 때문에 번들을 분리한다.
const TimeGrid = lazy(() => import('./TimeGrid.tsx'));

export const NOTHING_SELECTED_MESSAGE = '선택한 항목이 없어 표시할 일정이 없습니다.';

// 필터·월·선택일은 이 화면의 useState 다(목록과 분리, W-07).
export default function CalendarPage() {
  const { owners, labelOf, myId } = useFilterOwners();
  const categories = useCategories().data ?? [];
  const modal = useScheduleModal();
  const breakpoint = useBreakpoint();
  const [today] = useState(() => kstToday());
  const [cursor, setCursor] = useState<CalendarCursor>(() => ({
    view: 'month',
    date: today,
    month: monthOf(today),
  }));
  const [filter, setFilter] = useState<FilterValue>(DEFAULT_FILTER);

  const mobile = breakpoint === 'mobile';
  const view: CalendarView = effectiveView(cursor.view, mobile);
  const { month, date: selected } = cursor;
  const range = rangeFor(view, cursor.date, cursor.month, mobile);
  const query = buildOwnerCategoryQuery(filter, myId, owners, categories);
  const occurrences = useOccurrences(range, query);
  const items = occurrences.data ?? [];
  const nothingSelected = query.kind === 'none';
  const loading = !nothingSelected && occurrences.isPending && !occurrences.isError;
  const failed = !nothingSelected && occurrences.isError;
  const mobileDay = mobile && view === 'day';
  const shown = nothingSelected || failed ? [] : items;

  const onCellClick = (date: string) =>
    mobile ? setCursor((c) => selectDate(c, date)) : modal.openCreate(date);
  const dayItems = groupByDate(items, range.rangeStart, range.rangeEnd).get(selected) ?? [];

  return (
    <section>
      <PageHeader title="캘린더" />
      <div className={styles.layout}>
        <FilterPanel
          owners={owners}
          categories={categories}
          value={filter}
          onChange={setFilter}
          onReset={() => setFilter(DEFAULT_FILTER)}
          showStatusAndRange={false}
          activeCount={activeFilterCount(
            filter,
            owners.map((o) => o.id),
            categories.map((c) => c.id),
          )}
        />
        <div className={styles.main}>
          {loading && (
            <div role="progressbar" aria-label="불러오는 중" className={styles.progress} />
          )}
          <CalendarToolbar
            view={view}
            mobile={mobile}
            title={toolbarTitle(view, cursor.date, cursor.month)}
            hideNav={mobileDay}
            onView={(v) => {
              logger.debug('캘린더 뷰 전환', v);
              setCursor((c) => changeView(c, v));
            }}
            onPrev={() => setCursor((c) => moveCursor({ ...c, view }, -1, today))}
            onNext={() => setCursor((c) => moveCursor({ ...c, view }, 1, today))}
            onToday={() => setCursor((c) => goToday(c, today))}
            onCreate={() => modal.openCreate()}
          />
          {failed && (
            <ErrorBanner
              onRetry={() => void occurrences.refetch()}
              retrying={occurrences.isFetching}
            />
          )}
          {nothingSelected && <p className={styles.notice}>{NOTHING_SELECTED_MESSAGE}</p>}
          {view === 'month' ? (
            <>
              <MonthGrid
                month={month}
                items={shown}
                rangeStart={range.rangeStart}
                rangeEnd={range.rangeEnd}
                loading={loading}
                breakpoint={breakpoint}
                selectedDate={selected}
                labelOf={labelOf}
                onOpenSchedule={modal.openDetail}
                onCellClick={onCellClick}
              />
              {mobile && (
                <MobileDayList
                  date={selected}
                  items={nothingSelected || failed ? [] : dayItems}
                  labelOf={labelOf}
                  onOpen={modal.openDetail}
                  onCreate={modal.openCreate}
                />
              )}
            </>
          ) : (
            <>
              {mobileDay && (
                <>
                  <WeekStrip
                    date={selected}
                    today={today}
                    items={shown}
                    onSelect={(d) => setCursor((c) => selectDate(c, d))}
                    onPrevWeek={() => setCursor((c) => selectDate(c, addDays(c.date, -7)))}
                    onNextWeek={() => setCursor((c) => selectDate(c, addDays(c.date, 7)))}
                  />
                  <h2 className={styles.dayHeading} aria-live="polite">
                    {dayTitle(selected)}
                  </h2>
                </>
              )}
              {/* fallback 은 비운다: 조회 진행 막대와 progressbar 가 겹치지 않게 한다. */}
              <Suspense fallback={null}>
                <TimeGrid
                  view={view}
                  date={selected}
                  items={shown}
                  loading={loading}
                  labelOf={labelOf}
                  onOpenSchedule={modal.openDetail}
                  onSlotClick={modal.openCreate}
                />
              </Suspense>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
