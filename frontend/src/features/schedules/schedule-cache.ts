import type { InfiniteData, QueryKey } from '@tanstack/react-query';
import type { Id, ListResponse, Occurrence, Schedule, SchedulePage } from '../../api/types.ts';

const withCompleted = (s: Schedule, id: Id, completed: boolean): Schedule =>
  s.id === id ? { ...s, completed } : s;

// 낙관적 갱신: completed 만 바꾼다. 진행 상태 배지는 계산하지 않고 서버 재조회 값을 쓴다(L-09).
export function applyCompleted(key: QueryKey, data: unknown, id: Id, completed: boolean): unknown {
  switch (key[1]) {
    case 'list': {
      const d = data as InfiniteData<SchedulePage>;
      return {
        ...d,
        pages: d.pages.map((p) => ({
          ...p,
          items: p.items.map((s) => withCompleted(s, id, completed)),
        })),
      };
    }
    case 'detail':
      return withCompleted(data as Schedule, id, completed);
    case 'range': {
      const d = data as ListResponse<Occurrence>;
      return {
        ...d,
        items: d.items.map((o) => ({ ...o, schedule: withCompleted(o.schedule, id, completed) })),
      };
    }
    default:
      return data;
  }
}
