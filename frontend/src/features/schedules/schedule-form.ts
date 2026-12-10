import { isApiError } from '../../api/api-error.ts';
import type {
  Id,
  LocalDate,
  LocalTime,
  Schedule,
  ScheduleUpdateInput,
  ScheduleCreateInput,
} from '../../api/types.ts';
import { kstToday, nextWholeHourRange, oneHourFrom } from '../../lib/kst.ts';
import { countGraphemes } from '../../lib/text.ts';
import {
  defaultRepeat,
  periodExceedsMessage,
  repeatValuesFromRecurrence,
  RECURRENCE_MESSAGES,
  toRecurrence,
  validateRepeat,
} from './schedule-recurrence.ts';
import type { RepeatChoice, RepeatEnd } from './schedule-recurrence.ts';

export const TITLE_MAX = 100;
export const DESCRIPTION_MAX = 2000;

export interface ScheduleFormValues {
  title: string;
  categoryId: Id | null;
  description: string;
  startDate: string;
  startTime: string; // '' = 비어 있음
  endDate: string;
  endTime: string;
  allDay: boolean;
  completed: boolean;
  repeat: RepeatChoice;
  repeatEnd: RepeatEnd;
  repeatUntil: string;
}

export type ScheduleFormErrors = Partial<
  Record<
    | 'title'
    | 'startDate'
    | 'endDate'
    | 'time'
    | 'order'
    | 'description'
    | 'repeatPeriod'
    | 'repeatUntil',
    string
  >
>;

export const FORM_MESSAGES = {
  titleRequired: '제목을 입력해 주세요.',
  titleTooLong: '제목은 100자 이하로 입력해 주세요.',
  startDateRequired: '시작일을 선택해 주세요.',
  endDateRequired: '종료일을 선택해 주세요.',
  order: '종료일시는 시작일시보다 빠를 수 없습니다.',
  timePair: '시작시간과 종료시간을 모두 입력하거나, 종일을 선택해 주세요.',
  descriptionTooLong: '설명은 2,000자 이하로 입력해 주세요.',
  saveFailed: '저장하지 못했습니다. 다시 시도해 주세요.',
  timeFormat: '시간은 HH:mm 형식으로 입력해 주세요.', // [가정]
  categoryGone: '카테고리를 찾을 수 없습니다. 다른 카테고리를 선택해 주세요.', // [가정]
  saved: '일정을 저장했습니다.',
  deleted: '일정을 삭제했습니다.', // [가정]
  scheduleNotFound: '일정을 찾을 수 없습니다.',
} as const;

// 입력 순서가 아니라 화면 위에서 아래 순서다. 제출 시 첫 오류 필드로 포커스한다.
export const FIRST_ERROR_ORDER: (keyof ScheduleFormErrors)[] = [
  'title',
  'startDate',
  'endDate',
  'time',
  'order',
  'description',
  'repeatPeriod',
  'repeatUntil',
];

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

// [가정] 새 폼 기본: 날짜는 지정값 또는 오늘, 시간은 다음 정각부터 1시간, 종일·완료는 꺼짐.
export function initialCreateValues(
  date: LocalDate | null,
  defaultCategoryId: Id | null,
  now: Date,
  time?: LocalTime,
): ScheduleFormValues {
  const day = date ?? kstToday(now);
  const { startTime, endTime } = time ? oneHourFrom(time) : nextWholeHourRange(now);
  return {
    title: '',
    categoryId: defaultCategoryId,
    description: '',
    startDate: day,
    startTime,
    endDate: day,
    endTime,
    allDay: false,
    completed: false,
    ...defaultRepeat(),
  };
}

export function valuesFromSchedule(s: Schedule): ScheduleFormValues {
  return {
    title: s.title,
    categoryId: s.categoryId,
    description: s.description ?? '',
    startDate: s.startDate,
    startTime: s.startTime ?? '',
    endDate: s.endDate,
    endTime: s.endTime ?? '',
    allDay: s.startTime === null && s.endTime === null,
    completed: s.completed,
    ...repeatValuesFromRecurrence(s.recurrence),
  };
}

// 편의용 검사다. 최종 판정은 서버가 한다.
export function validateScheduleForm(v: ScheduleFormValues): ScheduleFormErrors {
  const errors: ScheduleFormErrors = {};
  const title = v.title.trim();
  if (title === '') errors.title = FORM_MESSAGES.titleRequired;
  else if (countGraphemes(title) > TITLE_MAX) errors.title = FORM_MESSAGES.titleTooLong;
  if (v.startDate === '') errors.startDate = FORM_MESSAGES.startDateRequired;
  if (v.endDate === '') errors.endDate = FORM_MESSAGES.endDateRequired;
  if (countGraphemes(v.description) > DESCRIPTION_MAX) {
    errors.description = FORM_MESSAGES.descriptionTooLong;
  }

  const st = v.startTime.trim();
  const et = v.endTime.trim();
  let timesOk = false;
  if (!v.allDay) {
    if (st === '' || et === '') errors.time = FORM_MESSAGES.timePair;
    else if (!TIME_PATTERN.test(st) || !TIME_PATTERN.test(et)) {
      errors.time = FORM_MESSAGES.timeFormat;
    } else timesOk = true;
  }

  if (errors.startDate === undefined && errors.endDate === undefined) {
    if (v.endDate < v.startDate) errors.order = FORM_MESSAGES.order;
    else if (v.endDate === v.startDate && timesOk && et < st) errors.order = FORM_MESSAGES.order;
  }
  return { ...errors, ...validateRepeat(v) };
}

export function toCreateInput(v: ScheduleFormValues): ScheduleCreateInput {
  const recurrence = toRecurrence(v);
  return {
    title: v.title.trim(),
    description: v.description.trim() === '' ? null : v.description,
    categoryId: v.categoryId,
    startDate: v.startDate,
    startTime: v.allDay ? null : v.startTime.trim(),
    endDate: v.endDate,
    endTime: v.allDay ? null : v.endTime.trim(),
    completed: v.completed,
    ...(recurrence ? { recurrence } : {}), // 신규: 단건이면 키 생략
  };
}

// 필드 전체를 보낸다. 수정은 recurrence 를 항상 보낸다(해제는 null, F-07).
export const toUpdateInput = (v: ScheduleFormValues): ScheduleUpdateInput => ({
  ...toCreateInput(v),
  recurrence: toRecurrence(v),
});

export function isDirty(a: ScheduleFormValues, b: ScheduleFormValues): boolean {
  return (Object.keys(a) as (keyof ScheduleFormValues)[]).some((k) => a[k] !== b[k]);
}

export interface ServerErrorMap {
  fields: ScheduleFormErrors;
  banner: string | null;
  notFound: 'schedule' | null;
}

function fieldError(
  field: string | undefined,
  reason: string,
  repeat: RepeatChoice,
): [keyof ScheduleFormErrors, string] | null {
  if (reason === 'TIME_PAIR_REQUIRED') return ['time', FORM_MESSAGES.timePair];
  if (reason === 'RECURRENCE_UNTIL_BEFORE_START') {
    return ['repeatUntil', RECURRENCE_MESSAGES.untilBeforeStart];
  }
  if (reason === 'RECURRENCE_PERIOD_EXCEEDS_FREQUENCY') {
    return repeat === 'NONE' ? null : ['repeatPeriod', periodExceedsMessage(repeat)];
  }
  if (reason === 'PERIOD_END_BEFORE_START') return ['order', FORM_MESSAGES.order];
  if (field === 'title') {
    if (reason === 'TOO_LONG') return ['title', FORM_MESSAGES.titleTooLong];
    if (reason === 'BLANK' || reason === 'REQUIRED') return ['title', FORM_MESSAGES.titleRequired];
  }
  if (field === 'description' && reason === 'TOO_LONG') {
    return ['description', FORM_MESSAGES.descriptionTooLong];
  }
  return null;
}

export function mapServerError(e: unknown, repeat: RepeatChoice = 'NONE'): ServerErrorMap {
  const out: ServerErrorMap = { fields: {}, banner: FORM_MESSAGES.saveFailed, notFound: null };
  if (!isApiError(e)) return out;
  if (e.status === 400 && e.code === 'VALIDATION_FAILED') {
    for (const d of e.details) {
      const hit = fieldError(d.field, d.reason, repeat);
      if (hit) out.fields[hit[0]] = hit[1];
    }
    if (Object.keys(out.fields).length > 0) out.banner = null;
  } else if (e.status === 404 && e.code === 'CATEGORY_NOT_FOUND') {
    out.banner = FORM_MESSAGES.categoryGone;
  } else if (e.status === 404 && e.code === 'SCHEDULE_NOT_FOUND') {
    out.notFound = 'schedule';
  }
  return out;
}
