import { z } from 'zod';
import { countGraphemes } from '../../lib/text.ts';
import type { ClientType } from './tokens.ts';

const email = z.string().trim().toLowerCase().pipe(z.email());
const clientType = z.enum(['WEB', 'MOBILE']).default('WEB');
// 코드 포인트 수(APQ-21). zod min/max는 UTF-16 단위라 쓰지 않는다.
const cpLen = (s: string) => [...s].length;

export const signUpSchema = z.strictObject({
  email,
  password: z
    .string()
    .refine((s) => cpLen(s) >= 8, { params: { reason: 'TOO_SHORT' } })
    .refine((s) => cpLen(s) <= 64, { params: { reason: 'TOO_LONG' } }),
  displayName: z
    .string()
    .trim()
    .refine((s) => countGraphemes(s) > 0, { params: { reason: 'BLANK' } })
    .refine((s) => countGraphemes(s) <= 30, { params: { reason: 'TOO_LONG' } }),
  clientType,
});

export const logInSchema = z.strictObject({ email, password: z.string(), clientType });

export const refreshSchema = z.strictObject({ refreshToken: z.string().min(1).optional() });

export type SignUpInput = z.output<typeof signUpSchema> & { clientType: ClientType };
export type LogInInput = z.output<typeof logInSchema> & { clientType: ClientType };
export type RefreshInput = z.output<typeof refreshSchema>;
