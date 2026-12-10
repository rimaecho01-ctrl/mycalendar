import { toEndInstant, toStartInstant, type Period } from './period.ts';

export type SortKey = 'start' | 'end';
export type Direction = 'asc' | 'desc';
type Sortable = Period & { id: number; title: string };

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

// BR-29. 'YYYY-MM-DDTHH:mm' 고정 폭이라 사전식 비교 = 시간순. 최종 동률은 방향과 무관하게 id 오름차순
export function compareSchedules(sort: SortKey, direction: Direction) {
  const sign = direction === 'desc' ? -1 : 1;
  return (a: Sortable, b: Sortable): number => {
    const keys: [string, string][] =
      sort === 'start'
        ? [
            [toStartInstant(a), toStartInstant(b)],
            [toEndInstant(a), toEndInstant(b)],
            [a.title, b.title],
          ]
        : [
            [toEndInstant(a), toEndInstant(b)],
            [toStartInstant(a), toStartInstant(b)],
            [a.title, b.title],
          ];
    for (const [x, y] of keys) {
      const c = cmp(x, y);
      if (c !== 0) return sign * c;
    }
    return a.id - b.id;
  };
}
