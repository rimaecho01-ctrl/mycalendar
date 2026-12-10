import type { Recurrence, RecurrenceFrequency } from '../../api/types.ts';
import { FREQUENCY_LABEL } from '../../lib/schedule-format.ts';
import type { ScheduleFormValues } from './schedule-form.ts';

export { FREQUENCY_LABEL };

export type RepeatChoice = 'NONE' | RecurrenceFrequency;
export type RepeatEnd = 'NEVER' | 'UNTIL';

export const REPEAT_OPTIONS: { value: RepeatChoice; label: string }[] = [
  { value: 'NONE', label: '반복 안 함' },
  { value: 'DAILY', label: FREQUENCY_LABEL.DAILY },
  { value: 'WEEKLY', label: FREQUENCY_LABEL.WEEKLY },
  { value: 'MONTHLY', label: FREQUENCY_LABEL.MONTHLY },
  { value: 'YEARLY', label: FREQUENCY_LABEL.YEARLY },
];

// 표시 전용. 판정은 서버가 한다(BR-46, L-09).
export const PERIOD_LIMIT_DAYS: Record<RecurrenceFrequency, number> = {
  DAILY: 1,
  WEEKLY: 7,
  MONTHLY: 28,
  YEARLY: 365,
};

export const RECURRENCE_MESSAGES = {
  untilBeforeStart: '반복 종료일은 시작일보다 빠를 수 없습니다.',
  untilRequired: '반복 종료일을 선택해 주세요.', // [가정]
  endLegend: '종료',
  endGroupLabel: '반복 종료 조건',
  never: '무기한',
  until: '종료일',
  untilInputLabel: '반복 종료일',
  endOfMonthHelp: '해당 일이 없는 달(31일, 2월 29일)은 그 달의 마지막 날에 표시됩니다.',
  releaseHelp: '반복을 없애면 첫 회차 기간의 단건 일정이 됩니다.',
  recurringBanner: '반복 일정입니다. 수정 내용은 모든 회차에 적용됩니다.',
  seriesNote: '시리즈 전체에 적용됩니다.',
} as const;

export const periodLimitHelp = (f: RecurrenceFrequency): string =>
  `기간은 반복 주기보다 길 수 없습니다 (${FREQUENCY_LABEL[f]} ${PERIOD_LIMIT_DAYS[f]}일 이내)`;

export const periodExceedsMessage = (f: RecurrenceFrequency): string =>
  `일정 기간이 반복 주기보다 깁니다. ${FREQUENCY_LABEL[f]} 반복은 최대 ${PERIOD_LIMIT_DAYS[f]}일까지 가능합니다.`;

export const DIALOG_APPLY_ALL = {
  title: '모든 회차에 적용할까요?',
  message: '수정 내용이 이 반복 일정의 모든 회차에 적용됩니다.',
  cancelLabel: '취소',
  confirmLabel: '전체에 적용',
} as const;

export const deleteSeriesMessage = (title: string): string =>
  `'${title}'의 모든 회차가 삭제됩니다. 특정 회차만 삭제할 수는 없습니다. 되돌릴 수 없습니다.`;

type RepeatValues = Pick<ScheduleFormValues, 'repeat' | 'repeatEnd' | 'repeatUntil'>;

export const defaultRepeat = (): RepeatValues => ({
  repeat: 'NONE',
  repeatEnd: 'NEVER',
  repeatUntil: '',
});

export function repeatValuesFromRecurrence(r: Recurrence | null): RepeatValues {
  if (!r) return defaultRepeat();
  return {
    repeat: r.frequency,
    repeatEnd: r.until ? 'UNTIL' : 'NEVER',
    repeatUntil: r.until ?? '',
  };
}

export function toRecurrence(v: ScheduleFormValues): Recurrence | null {
  if (v.repeat === 'NONE') return null;
  return { frequency: v.repeat, until: v.repeatEnd === 'UNTIL' ? v.repeatUntil : null };
}

// 편의 검사만. 기간 상한은 서버가 판정한다.
export function validateRepeat(v: ScheduleFormValues): { repeatUntil?: string } {
  if (v.repeat === 'NONE' || v.repeatEnd !== 'UNTIL') return {};
  if (v.repeatUntil === '') return { repeatUntil: RECURRENCE_MESSAGES.untilRequired };
  if (v.startDate !== '' && v.repeatUntil < v.startDate) {
    return { repeatUntil: RECURRENCE_MESSAGES.untilBeforeStart };
  }
  return {};
}
