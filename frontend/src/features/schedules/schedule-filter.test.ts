import { describe, expect, test } from 'vitest';
import { category } from '../../test-support/api-stub';
import {
  DEFAULT_FILTER,
  activeFilterCount,
  buildListParams,
  buildOwnerCategoryQuery,
  rangeError,
  selectedIds,
} from './schedule-filter';

const ME = 1;
const owners = [
  { id: 1, label: '나', isMine: true },
  { id: 2, label: '김철수', isMine: false },
  { id: 3, label: '이영희', isMine: false },
];
const categories = [category(1, '기본', true), category(2, '업무'), category(3, '개인')];
const value = (over: Partial<typeof DEFAULT_FILTER> = {}) => ({ ...DEFAULT_FILTER, ...over });
const query = (over: Partial<typeof DEFAULT_FILTER> = {}) =>
  buildOwnerCategoryQuery(value(over), ME, owners, categories);

test('FE-08 BR-31 기본 필터는 아무것도 해제하지 않고 상태·기간이 비어 있다', () => {
  expect(DEFAULT_FILTER).toEqual({
    ownerOff: [],
    categoryOff: [],
    statuses: [],
    rangeStart: '',
    rangeEnd: '',
  });
});

describe('selectedIds', () => {
  test('FE-08 BR-31 해제된 id 만 빼고 나머지를 순서대로 돌려준다', () => {
    expect(selectedIds([1, 2, 3], [])).toEqual([1, 2, 3]);
    expect(selectedIds([1, 2, 3], [2])).toEqual([1, 3]);
    expect(selectedIds([1, 2, 3], [1, 2, 3])).toEqual([]);
  });

  test('FE-08 BR-31 후보에 없는 해제 id 는 무시하고 새 후보는 자동 체크', () => {
    expect(selectedIds([1, 2, 4], [3])).toEqual([1, 2, 4]);
  });
});

describe('rangeError', () => {
  test('FE-08 BR-28 둘 다 비었거나 올바른 기간은 오류가 없다', () => {
    expect(rangeError('', '')).toBeNull();
    expect(rangeError('2026-12-01', '2026-12-31')).toBeNull();
    expect(rangeError('2026-12-10', '2026-12-10')).toBeNull();
  });

  test('FE-08 BR-28 W-03 한쪽만 있으면 둘 다 선택 문구', () => {
    const msg = '시작일과 종료일을 모두 선택해 주세요.';
    expect(rangeError('2026-12-01', '')).toBe(msg);
    expect(rangeError('', '2026-12-31')).toBe(msg);
  });

  test('FE-08 W-03 시작이 종료보다 늦으면 순서 문구', () => {
    expect(rangeError('2026-12-31', '2026-12-01')).toBe('시작일이 종료일보다 늦을 수 없습니다.');
  });
});

describe('buildOwnerCategoryQuery', () => {
  test('FE-08 BR-33 전부 체크면 ownerIds·categoryIds 를 모두 생략', () => {
    const q = query();
    expect(q.kind).toBe('query');
    expect(q).not.toHaveProperty('ownerIds');
    expect(q).not.toHaveProperty('categoryIds');
  });

  test('FE-08 BR-31 소유자 일부 체크 → 체크된 id(나 포함)', () => {
    expect(query({ ownerOff: [3] })).toEqual({ kind: 'query', ownerIds: [1, 2] });
  });

  test('FE-08 BR-31 나를 해제하면 내 id 가 빠진다', () => {
    expect(query({ ownerOff: [1] })).toEqual({ kind: 'query', ownerIds: [2, 3] });
  });

  test('FE-08 BR-32 카테고리 일부 체크 → categoryIds 만, 소유자는 그대로', () => {
    const q = query({ categoryOff: [2] });
    expect(q).toEqual({ kind: 'query', categoryIds: [1, 3] });
    expect(q).not.toHaveProperty('ownerIds');
  });

  test('FE-08 BR-32 소유자·카테고리 동시 일부 체크', () => {
    expect(query({ ownerOff: [3], categoryOff: [1] })).toEqual({
      kind: 'query',
      ownerIds: [1, 2],
      categoryIds: [2, 3],
    });
  });

  test('FE-08 BR-32 카테고리를 모두 해제하면 내 id 가 ownerIds 에서 빠진다', () => {
    const q = query({ categoryOff: [1, 2, 3] });
    expect(q.kind).toBe('query');
    if (q.kind === 'query') {
      expect(q.ownerIds).toEqual([2, 3]);
      expect(q.categoryIds ?? []).toEqual([]);
    }
  });

  test('FE-08 BR-32 카테고리 모두 해제 + 소유자 일부 → 나를 뺀 체크 소유자', () => {
    const q = query({ categoryOff: [1, 2, 3], ownerOff: [3] });
    expect(q).toMatchObject({ kind: 'query', ownerIds: [2] });
  });

  test('FE-08 BR-31 소유자를 모두 해제하면 호출하지 않는다', () => {
    expect(query({ ownerOff: [1, 2, 3] })).toEqual({ kind: 'none' });
  });

  test('FE-08 BR-32 카테고리를 모두 해제하고 내 일정만 남았으면 호출하지 않는다', () => {
    expect(query({ categoryOff: [1, 2, 3], ownerOff: [2, 3] })).toEqual({ kind: 'none' });
  });

  test('FE-08 BR-31 소유자 후보가 나뿐이어도 전부 체크면 생략', () => {
    const q = buildOwnerCategoryQuery(DEFAULT_FILTER, ME, [owners[0]], categories);
    expect(q).toEqual({ kind: 'query' });
  });
});

describe('activeFilterCount', () => {
  const ownerIds = owners.map((o) => o.id);
  const categoryIds = categories.map((c) => c.id);
  const count = (over: Partial<typeof DEFAULT_FILTER>) =>
    activeFilterCount(value(over), ownerIds, categoryIds);

  test('FE-08 기본값이면 0', () => {
    expect(count({})).toBe(0);
  });

  test('FE-08 기본값과 다른 그룹마다 1씩 센다', () => {
    expect(count({ ownerOff: [2] })).toBe(1);
    expect(count({ ownerOff: [2], categoryOff: [3] })).toBe(2);
    expect(count({ statuses: ['DONE', 'OVERDUE'] })).toBe(1);
    expect(count({ rangeStart: '2026-12-01', rangeEnd: '2026-12-31' })).toBe(1);
    expect(
      count({
        ownerOff: [2],
        categoryOff: [3],
        statuses: ['DONE'],
        rangeStart: '2026-12-01',
        rangeEnd: '2026-12-31',
      }),
    ).toBe(4);
  });

  test('FE-08 후보에 없는 해제 id 는 기본값과 다르다고 보지 않는다', () => {
    expect(count({ ownerOff: [99] })).toBe(0);
  });
});

describe('buildListParams', () => {
  const params = (over: Partial<typeof DEFAULT_FILTER> = {}, sort: 'start' | 'end' = 'start') =>
    buildListParams(value(over), ME, owners, categories, sort, 'asc');

  test('FE-08 BR-33 초기엔 정렬만 보내고 필터 파라미터가 없다', () => {
    expect(params()).toEqual({ sort: 'start', direction: 'asc' });
  });

  test('FE-08 BR-29 정렬 기준·방향을 그대로 보낸다', () => {
    expect(buildListParams(DEFAULT_FILTER, ME, owners, categories, 'end', 'desc')).toEqual({
      sort: 'end',
      direction: 'desc',
    });
  });

  test('FE-08 BR-33 진행 상태가 있을 때만 progressStatuses 를 보낸다', () => {
    expect(params({ statuses: ['DONE', 'OVERDUE'] })).toMatchObject({
      progressStatuses: ['DONE', 'OVERDUE'],
    });
    expect(params()).not.toHaveProperty('progressStatuses');
  });

  test('FE-08 BR-28 기간은 둘 다 있고 올바를 때만 보낸다', () => {
    expect(params({ rangeStart: '2026-12-01', rangeEnd: '2026-12-31' })).toMatchObject({
      rangeStart: '2026-12-01',
      rangeEnd: '2026-12-31',
    });
    for (const bad of [
      { rangeStart: '2026-12-01' },
      { rangeEnd: '2026-12-31' },
      { rangeStart: '2026-12-31', rangeEnd: '2026-12-01' },
    ]) {
      const p = params(bad);
      expect(p).not.toHaveProperty('rangeStart');
      expect(p).not.toHaveProperty('rangeEnd');
    }
  });

  test('FE-08 BR-31 소유자·카테고리 규칙을 따르고 소유자를 모두 해제하면 none', () => {
    expect(params({ ownerOff: [3], categoryOff: [2] })).toMatchObject({
      ownerIds: [1, 2],
      categoryIds: [1, 3],
    });
    expect(params({ ownerOff: [1, 2, 3] })).toEqual({ kind: 'none' });
  });
});
