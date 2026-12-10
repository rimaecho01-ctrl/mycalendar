import type { ApiErrorDetail } from '../../api/api-error.ts';
import { EMAIL_PATTERN, normalizeEmail } from '../../lib/email.ts';
import { countGraphemes } from '../../lib/text.ts';

export const MIN_PW_LENGTH = 8;
export const MAX_PW_LENGTH = 64;
export const MAX_NAME_LENGTH = 30;

export const MESSAGES = {
  emailRequired: '이메일을 입력해 주세요.',
  passwordRequired: '비밀번호를 입력해 주세요.',
  emailFormat: '올바른 이메일 형식이 아닙니다.',
  emailTaken: '이미 가입된 이메일입니다.',
  passwordLength: '비밀번호는 8자 이상 64자 이하로 입력해 주세요.',
  displayNameLength: '표시 이름은 1~30자로 입력해 주세요.',
  credentials: '이메일 또는 비밀번호가 올바르지 않습니다.',
  loginLocked: '로그인 시도가 5회 실패했습니다. 5분 뒤에 다시 시도해 주세요.',
  generic: '일시적인 오류가 발생했습니다.',
} as const;

export const PW_HINT = '8~64자';
export const DISPLAY_NAME_HINT = '1~30자, 다른 사용자에게 보이는 이름';

export type FieldErrors<K extends string> = Partial<Record<K, string>>;
export type LoginField = 'email' | 'password';
export type SignUpField = 'email' | 'password' | 'displayName';

export function countCodePoints(s: string): number {
  return [...s].length;
}

export { countGraphemes };

export function validateLogin(input: { email: string; password: string }): FieldErrors<LoginField> {
  const errors: FieldErrors<LoginField> = {};
  if (normalizeEmail(input.email) === '') errors.email = MESSAGES.emailRequired;
  if (input.password === '') errors.password = MESSAGES.passwordRequired;
  return errors;
}

export function validateSignUp(input: {
  email: string;
  password: string;
  displayName: string;
}): FieldErrors<SignUpField> {
  const errors: FieldErrors<SignUpField> = {};
  const email = normalizeEmail(input.email);
  if (email === '') errors.email = MESSAGES.emailRequired;
  else if (!EMAIL_PATTERN.test(email)) errors.email = MESSAGES.emailFormat;

  const pwLen = countCodePoints(input.password);
  if (pwLen < MIN_PW_LENGTH || pwLen > MAX_PW_LENGTH) errors.password = MESSAGES.passwordLength;

  const nameLen = countGraphemes(input.displayName.trim());
  if (nameLen === 0 || nameLen > MAX_NAME_LENGTH) errors.displayName = MESSAGES.displayNameLength;
  return errors;
}

const COMMON: Record<string, Record<string, string>> = {
  email: {
    REQUIRED: MESSAGES.emailRequired,
    BLANK: MESSAGES.emailRequired,
    INVALID_FORMAT: MESSAGES.emailFormat,
  },
};
const BY_FORM: Record<'login' | 'signup', Record<string, Record<string, string>>> = {
  login: { ...COMMON, password: { REQUIRED: MESSAGES.passwordRequired } },
  signup: {
    ...COMMON,
    password: {
      REQUIRED: MESSAGES.passwordLength,
      TOO_SHORT: MESSAGES.passwordLength,
      TOO_LONG: MESSAGES.passwordLength,
    },
    displayName: {
      REQUIRED: MESSAGES.displayNameLength,
      BLANK: MESSAGES.displayNameLength,
      TOO_LONG: MESSAGES.displayNameLength,
    },
  },
};

const FIELD_NAMES: readonly SignUpField[] = ['email', 'password', 'displayName'];

export function mapValidationDetails(
  form: 'login' | 'signup',
  details: readonly ApiErrorDetail[],
): FieldErrors<SignUpField> {
  const table = BY_FORM[form];
  const errors: FieldErrors<SignUpField> = {};
  for (const d of details) {
    const field = FIELD_NAMES.find((f) => f === d.field);
    if (field === undefined || errors[field] !== undefined) continue;
    const message = table[field]?.[d.reason];
    if (message !== undefined) errors[field] = message;
  }
  return errors;
}
