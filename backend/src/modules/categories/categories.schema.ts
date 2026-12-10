import { z } from 'zod';
import { countGraphemes } from '../../lib/text.ts';

export const categoryWriteSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .refine((s) => countGraphemes(s) > 0, { params: { reason: 'BLANK' } })
    .refine((s) => countGraphemes(s) <= 20, { params: { reason: 'TOO_LONG' } }),
});

export type CategoryWriteInput = z.output<typeof categoryWriteSchema>;
