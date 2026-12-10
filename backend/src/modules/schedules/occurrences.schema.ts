import { z } from 'zod';
import { daysInclusive } from './period.ts';
import { checkRange, filterShape } from './schedules.schema.ts';

export const MAX_RANGE_DAYS = 62; // 포함 일수

export const occurrencesQuerySchema = z
  .strictObject({ ...filterShape, rangeStart: z.iso.date(), rangeEnd: z.iso.date() })
  .superRefine((o, ctx) => {
    checkRange(o, ctx, true);
    if (o.rangeEnd >= o.rangeStart && daysInclusive(o.rangeStart, o.rangeEnd) > MAX_RANGE_DAYS) {
      ctx.addIssue({
        code: 'custom',
        path: ['rangeEnd'],
        params: { reason: 'RANGE_TOO_LARGE' },
        input: o,
      });
    }
  });

export type OccurrencesQuery = z.output<typeof occurrencesQuerySchema>;
