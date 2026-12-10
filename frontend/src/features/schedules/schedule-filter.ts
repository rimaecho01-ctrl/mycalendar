import type { Category, Id, ListSchedulesParams, ProgressStatus } from '../../api/types.ts';
import type { FilterOwner } from '../../components/FilterPanel.tsx';

// 체크 해제된 id 만 저장한다(초기 전체 체크, 새 항목은 자동 체크). BR-31·BR-33.
export interface FilterValue {
  ownerOff: Id[];
  categoryOff: Id[];
  statuses: ProgressStatus[];
  rangeStart: string;
  rangeEnd: string;
}

export const DEFAULT_FILTER: FilterValue = {
  ownerOff: [],
  categoryOff: [],
  statuses: [],
  rangeStart: '',
  rangeEnd: '',
};

export const RANGE_MESSAGES = {
  incomplete: '시작일과 종료일을 모두 선택해 주세요.',
  reversed: '시작일이 종료일보다 늦을 수 없습니다.',
} as const;

export type OwnerCategoryQuery =
  { kind: 'none' } | { kind: 'query'; ownerIds?: Id[]; categoryIds?: Id[] };

export const selectedIds = (candidates: readonly Id[], off: readonly Id[]): Id[] =>
  candidates.filter((id) => !off.includes(id));

export function rangeError(start: string, end: string): string | null {
  if (!start && !end) return null;
  if (!start || !end) return RANGE_MESSAGES.incomplete;
  return start > end ? RANGE_MESSAGES.reversed : null;
}

// [가정] 활성 개수 = 기본값과 다른 그룹 수(소유자·카테고리·진행 상태·기간).
// 후보에 없는 id 가 ownerOff 에 남아 있어도(구독 해지) 세지 않는다.
export function activeFilterCount(
  v: FilterValue,
  ownerIds: readonly Id[],
  categoryIds: readonly Id[],
): number {
  const owner = ownerIds.some((id) => v.ownerOff.includes(id));
  const category = categoryIds.some((id) => v.categoryOff.includes(id));
  const status = v.statuses.length > 0;
  const range = v.rangeStart !== '' || v.rangeEnd !== '';
  return [owner, category, status, range].filter(Boolean).length;
}

// 소유자: 전체 체크면 생략, 일부면 체크된 id. 카테고리: 같은 규칙, 단 내 일정에만 적용(BR-32).
// [가정] 카테고리를 모두 해제하면 내 일정은 제외한다(내 id 를 ownerIds 에서 뺌).
export function buildOwnerCategoryQuery(
  v: FilterValue,
  myId: Id,
  owners: readonly FilterOwner[],
  categories: readonly Category[],
): OwnerCategoryQuery {
  const ownerCandidates = owners.map((o) => o.id);
  const categoryCandidates = categories.map((c) => c.id);
  const checkedOwners = selectedIds(ownerCandidates, v.ownerOff);
  const checkedCategories = selectedIds(categoryCandidates, v.categoryOff);
  const allOwners = checkedOwners.length === ownerCandidates.length;
  const allCategories = checkedCategories.length === categoryCandidates.length;

  const noCategoryChecked = categoryCandidates.length > 0 && checkedCategories.length === 0;
  let ownerIds: Id[] | undefined = allOwners ? undefined : checkedOwners;
  if (noCategoryChecked) {
    ownerIds = (ownerIds ?? ownerCandidates).filter((id) => id !== myId);
  }
  if (ownerIds && ownerIds.length === 0) return { kind: 'none' };

  const query: OwnerCategoryQuery = { kind: 'query' };
  if (ownerIds) query.ownerIds = ownerIds;
  if (!allCategories && !noCategoryChecked) query.categoryIds = checkedCategories;
  return query;
}

export type ScheduleSort = 'start' | 'end';
export type SortDirection = 'asc' | 'desc';

// 기간은 검증을 통과하고 양쪽이 있을 때만 보낸다(W-03). 진행 상태는 목록 전용이다.
export function buildListParams(
  v: FilterValue,
  myId: Id,
  owners: readonly FilterOwner[],
  categories: readonly Category[],
  sort: ScheduleSort,
  direction: SortDirection,
): Omit<ListSchedulesParams, 'limit' | 'offset'> | { kind: 'none' } {
  const base = buildOwnerCategoryQuery(v, myId, owners, categories);
  if (base.kind === 'none') return base;
  const params: Omit<ListSchedulesParams, 'limit' | 'offset'> = { sort, direction };
  if (base.ownerIds) params.ownerIds = base.ownerIds;
  if (base.categoryIds) params.categoryIds = base.categoryIds;
  if (v.statuses.length > 0) params.progressStatuses = v.statuses;
  if (v.rangeStart && v.rangeEnd && rangeError(v.rangeStart, v.rangeEnd) === null) {
    params.rangeStart = v.rangeStart;
    params.rangeEnd = v.rangeEnd;
  }
  return params;
}
