import type { CreateShareRequestInput } from '../../api/types.ts';
import { EMAIL_PATTERN, normalizeEmail } from '../../lib/email.ts';
import { countGraphemes } from '../../lib/text.ts';

export const REASON_MAX = 200;
export const SEND_FORM_MESSAGES = {
  emailRequired: '상대 이메일을 입력해 주세요.',
  emailFormat: '올바른 이메일 형식이 아닙니다.',
  reasonRequired: '요청 사유를 입력해 주세요.',
  reasonTooLong: '요청 사유는 200자 이하로 입력해 주세요.',
} as const;

export interface SendFormValues {
  email: string;
  reason: string;
}
export type SendFormErrors = Partial<Record<'email' | 'reason', string>>;
export const FIRST_ERROR_ORDER: readonly ('email' | 'reason')[] = ['email', 'reason'];

// 편의용 검증이다. 최종 판정은 서버. 사유는 trim 한 값을 grapheme 단위로 센다 [가정].
export function validateSendForm(v: SendFormValues): SendFormErrors {
  const errors: SendFormErrors = {};
  const email = normalizeEmail(v.email);
  if (email === '') errors.email = SEND_FORM_MESSAGES.emailRequired;
  else if (!EMAIL_PATTERN.test(email)) errors.email = SEND_FORM_MESSAGES.emailFormat;
  const length = countGraphemes(v.reason.trim());
  if (length === 0) errors.reason = SEND_FORM_MESSAGES.reasonRequired;
  else if (length > REASON_MAX) errors.reason = SEND_FORM_MESSAGES.reasonTooLong;
  return errors;
}

export const toSendInput = (v: SendFormValues): CreateShareRequestInput => ({
  ownerEmail: normalizeEmail(v.email),
  reason: v.reason.trim(),
});

export const isSendFormDirty = (v: SendFormValues): boolean =>
  v.email.trim() !== '' || v.reason.trim() !== '';
