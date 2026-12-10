import { z } from 'zod';
import { countGraphemes } from '../../lib/text.ts';
import { SHARE_STATUSES } from './share-status.ts';

export const createShareRequestSchema = z.strictObject({
  ownerEmail: z.string().trim().toLowerCase().pipe(z.email()),
  reason: z
    .string()
    .trim()
    .refine((s) => countGraphemes(s) > 0, { params: { reason: 'BLANK' } })
    .refine((s) => countGraphemes(s) <= 200, { params: { reason: 'TOO_LONG' } }),
});

export const approveSchema = z.strictObject({
  sharedCategoryIds: z
    .array(z.number().int().positive())
    .refine((a) => a.length > 0, { params: { reason: 'SHARED_CATEGORY_REQUIRED' } })
    .refine((a) => new Set(a).size === a.length), // reason 기본값 INVALID_VALUE
});

const statusEnum = z.enum(SHARE_STATUSES as [string, ...string[]]);

export const listQuerySchema = z.strictObject({
  role: z.string().pipe(z.enum(['requester', 'owner'])), // string 선행: 누락은 REQUIRED
  status: z
    .union([statusEnum, z.array(statusEnum)])
    .optional()
    .transform((s) => (s === undefined ? undefined : Array.isArray(s) ? s : [s]))
    .refine((a) => a === undefined || new Set(a).size === a.length),
});

export type CreateInput = z.output<typeof createShareRequestSchema>;
export type ApproveInput = z.output<typeof approveSchema>;
export type ListQuery = z.output<typeof listQuerySchema>;
