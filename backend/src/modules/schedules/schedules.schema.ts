import { z } from 'zod';
import { countGraphemes } from '../../lib/text.ts';

const title = z
  .string()
  .trim()
  .refine((s) => countGraphemes(s) > 0, { params: { reason: 'BLANK' } })
  .refine((s) => countGraphemes(s) <= 100, { params: { reason: 'TOO_LONG' } });

// 빈 값은 NULL로 저장(DQ-07)
const description = z
  .string()
  .trim()
  .refine((s) => countGraphemes(s) <= 2000, { params: { reason: 'TOO_LONG' } })
  .transform((s) => (s === '' ? null : s))
  .nullable();

const categoryId = z.number().int().positive().nullable();
const date = z.iso.date();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

// 키 둘 다 필수. 의미 검증(BR-44/46)은 service가 병합된 최종값으로 한다.
const recurrence = z
  .strictObject({
    frequency: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']),
    until: date.nullable(),
  })
  .nullable();

export const scheduleCreateSchema = z.strictObject({
  title,
  description: description.default(null),
  categoryId: categoryId.default(null),
  startDate: date,
  startTime: time.nullable().default(null),
  endDate: date,
  endTime: time.nullable().default(null),
  completed: z.boolean().default(false),
  recurrence: recurrence.default(null),
});

// 생략과 null을 구분해야 하므로 default를 쓰지 않는다
export const scheduleUpdateSchema = z
  .strictObject({
    title: title.optional(),
    description: description.optional(),
    categoryId: categoryId.optional(),
    startDate: date.optional(),
    startTime: time.nullable().optional(),
    endDate: date.optional(),
    endTime: time.nullable().optional(),
    completed: z.boolean().optional(),
    recurrence: recurrence.optional(),
  })
  .refine((o) => Object.keys(o).length > 0, { params: { reason: 'INVALID_VALUE' } });

export const scheduleMoveSchema = z.strictObject({
  occurrenceStartDate: date,
  targetStartDate: date,
  targetStartTime: time.optional(),
});

export type ScheduleMoveInput = z.output<typeof scheduleMoveSchema>;
export type ScheduleCreateInput = z.output<typeof scheduleCreateSchema>;
export type ScheduleUpdateInput = z.output<typeof scheduleUpdateSchema>;

// ---- 조회 쿼리(Express 5 기본 파서: 반복 키는 배열, 하나면 문자열) ----
const toArray = (v: unknown) => (typeof v === 'string' ? [v] : v);
const ID_RE = /^[1-9]\d{0,15}$/;
const uniq = (a: string[]) => new Set(a).size === a.length;

const idList = z.preprocess(
  toArray,
  z
    .array(z.string())
    .refine((a) => a.every((s) => ID_RE.test(s)), { params: { reason: 'INVALID_FORMAT' } })
    .refine((a) => !a.every((s) => ID_RE.test(s)) || uniq(a), {
      params: { reason: 'INVALID_VALUE' },
    })
    .transform((a) => a.map(Number)),
);

const statusList = z.preprocess(
  toArray,
  z.array(z.enum(['NOT_STARTED', 'IN_PROGRESS', 'OVERDUE', 'DONE'])).refine(uniq, {
    params: { reason: 'INVALID_VALUE' },
  }),
);

export const filterShape = { ownerIds: idList.optional(), categoryIds: idList.optional() };

const int = (min: number, max: number) =>
  z
    .string()
    .regex(/^-?\d+$/)
    .transform(Number)
    .refine((n) => n >= min && n <= max, { params: { reason: 'INVALID_VALUE' } });

type Range = { rangeStart?: string; rangeEnd?: string };

// 형식(필드 검증) -> RANGE_INCOMPLETE -> RANGE_END_BEFORE_START
export function checkRange(o: Range, ctx: z.RefinementCtx, required: boolean): void {
  const add = (field: string, reason: string) =>
    ctx.addIssue({ code: 'custom', path: [field], params: { reason }, input: o });
  if (!required && (o.rangeStart === undefined) !== (o.rangeEnd === undefined)) {
    add(o.rangeStart === undefined ? 'rangeStart' : 'rangeEnd', 'RANGE_INCOMPLETE');
  } else if (o.rangeStart !== undefined && o.rangeEnd !== undefined && o.rangeEnd < o.rangeStart) {
    add('rangeEnd', 'RANGE_END_BEFORE_START');
  }
}

export const scheduleListQuerySchema = z
  .strictObject({
    ...filterShape,
    progressStatuses: statusList.optional(),
    rangeStart: date.optional(),
    rangeEnd: date.optional(),
    sort: z.enum(['start', 'end']).default('start'),
    direction: z.enum(['asc', 'desc']).default('asc'),
    limit: int(1, 100).default(50),
    offset: int(0, Number.MAX_SAFE_INTEGER).default(0),
  })
  .superRefine((o, ctx) => checkRange(o, ctx, false));

export type ScheduleListQuery = z.output<typeof scheduleListQuerySchema>;
