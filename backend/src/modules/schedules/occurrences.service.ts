import { nowKst, type KstLocal } from '../../lib/time.ts';
import { expandOccurrences } from './occurrences.ts';
import { toStartInstant, type Period } from './period.ts';
import { compareSchedules } from './schedule-sort.ts';
import type { OccurrencesQuery } from './occurrences.schema.ts';
import { collectVisible, rangeOf, type Schedule } from './schedules.service.ts';

export type Occurrence = Period & { schedule: Schedule };

const byStartThenSchedule = compareSchedules('start', 'asc');

export async function listOccurrences(
  userId: number,
  q: OccurrencesQuery,
  now: KstLocal = nowKst(),
): Promise<{ items: Occurrence[] }> {
  const range = rangeOf(q);
  const items = (await collectVisible(userId, q, now))
    .flatMap((schedule) => expandOccurrences(schedule, range).map((o) => ({ ...o, schedule })))
    .sort(
      (a, b) =>
        (toStartInstant(a) < toStartInstant(b)
          ? -1
          : toStartInstant(a) > toStartInstant(b)
            ? 1
            : 0) || byStartThenSchedule(a.schedule, b.schedule),
    );
  return { items };
}
