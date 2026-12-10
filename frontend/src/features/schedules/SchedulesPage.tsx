import { useState } from 'react';
import EmptyState from '../../components/EmptyState.tsx';
import ErrorBanner from '../../components/ErrorBanner.tsx';
import FilterPanel from '../../components/FilterPanel.tsx';
import PageHeader from '../../components/PageHeader.tsx';
import ScheduleRow from '../../components/ScheduleRow.tsx';
import Skeleton from '../../components/Skeleton.tsx';
import { useCategories } from '../categories/categories-query.ts';
import { DEFAULT_FILTER, activeFilterCount, buildListParams } from './schedule-filter.ts';
import type { FilterValue, ScheduleSort, SortDirection } from './schedule-filter.ts';
import { useScheduleModal } from './schedule-modal-route.ts';
import { useScheduleList } from './schedules-query.ts';
import { useFilterOwners } from './useFilterOwners.ts';
import styles from './SchedulesPage.module.css';

// 필터·정렬은 이 화면의 useState 다(캘린더와 분리, 새로고침·재마운트 시 초기화, W-07).
export default function SchedulesPage() {
  const { owners, labelOf, myId } = useFilterOwners();
  const categories = useCategories().data ?? [];
  const modal = useScheduleModal();
  const [filter, setFilter] = useState<FilterValue>(DEFAULT_FILTER);
  const [sort, setSort] = useState<ScheduleSort>('start');
  const [direction, setDirection] = useState<SortDirection>('asc');

  const built = buildListParams(filter, myId, owners, categories, sort, direction);
  const nothingSelected = 'kind' in built;
  const list = useScheduleList(nothingSelected ? {} : built, !nothingSelected);
  const activeCount = activeFilterCount(
    filter,
    owners.map((o) => o.id),
    categories.map((c) => c.id),
  );
  const reset = () => setFilter(DEFAULT_FILTER);

  const items = nothingSelected ? [] : list.items;
  const total = nothingSelected ? 0 : list.totalCount;
  const loading = !nothingSelected && list.isPending;
  const failed = !nothingSelected && list.isError && items.length === 0;

  let content;
  if (loading) content = <Skeleton rows={5} />;
  else if (failed)
    content = <ErrorBanner onRetry={() => void list.refetch()} retrying={list.isFetching} />;
  else if (items.length === 0) {
    content =
      activeCount === 0 ? (
        <EmptyState
          message="아직 일정이 없습니다."
          action={
            <button type="button" className={styles.primary} onClick={() => modal.openCreate()}>
              + 첫 일정 등록
            </button>
          }
        />
      ) : (
        <EmptyState
          message="조건에 맞는 일정이 없습니다."
          action={
            <button type="button" className={styles.secondary} onClick={reset}>
              필터 초기화
            </button>
          }
        />
      );
  } else {
    content = (
      <>
        <ul
          className={styles.list}
          aria-label="일정 목록"
          aria-busy={list.isFetching && list.isPlaceholderData}
        >
          {items.map((s) => (
            <ScheduleRow
              key={s.id}
              schedule={s}
              ownerLabel={s.isReadOnly ? labelOf(s.owner) : undefined}
              onOpen={modal.openDetail}
            />
          ))}
        </ul>
        {list.isFetchNextPageError && (
          <ErrorBanner
            onRetry={() => void list.fetchNextPage()}
            retrying={list.isFetchingNextPage}
          />
        )}
        {list.hasNextPage && !list.isFetchNextPageError && (
          <button
            type="button"
            className={styles.more}
            disabled={list.isFetchingNextPage}
            onClick={() => void list.fetchNextPage()}
          >
            더 보기
          </button>
        )}
      </>
    );
  }

  return (
    <section>
      <PageHeader title="일정 목록" />
      <div className={styles.layout}>
        <FilterPanel
          owners={owners}
          categories={categories}
          value={filter}
          onChange={setFilter}
          onReset={reset}
          showStatusAndRange
          resultCount={loading ? undefined : total}
          activeCount={activeCount}
        />
        <div className={styles.main}>
          <div className={styles.sortRow}>
            <label className={styles.sort}>
              정렬 기준
              <select value={sort} onChange={(e) => setSort(e.target.value as ScheduleSort)}>
                <option value="start">시작일시</option>
                <option value="end">종료일시</option>
              </select>
            </label>
            <label className={styles.sort}>
              정렬 방향
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as SortDirection)}
              >
                <option value="asc">오름차순</option>
                <option value="desc">내림차순</option>
              </select>
            </label>
            {!loading && !failed && <span className={styles.total}>{`총 ${total}건`}</span>}
          </div>
          {content}
        </div>
      </div>
    </section>
  );
}
