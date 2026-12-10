import { expect, test } from 'vitest';
import {
  countCodePoints,
  countGraphemes,
  DISPLAY_NAME_HINT,
  mapValidationDetails,
  MAX_NAME_LENGTH,
  MAX_PW_LENGTH,
  MESSAGES,
  MIN_PW_LENGTH,
  PW_HINT,
  validateLogin,
  validateSignUp,
} from './auth-validation';

const okSignUp = { email: 'a@example.com', password: 'pw-12345', displayName: '홍길동' };

test('FE-03 상수와 문구 원문이 계약과 같다', () => {
  expect([MIN_PW_LENGTH, MAX_PW_LENGTH, MAX_NAME_LENGTH]).toEqual([8, 64, 30]);
  expect(MESSAGES).toEqual({
    emailRequired: '이메일을 입력해 주세요.',
    passwordRequired: '비밀번호를 입력해 주세요.',
    emailFormat: '올바른 이메일 형식이 아닙니다.',
    emailTaken: '이미 가입된 이메일입니다.',
    passwordLength: '비밀번호는 8자 이상 64자 이하로 입력해 주세요.',
    displayNameLength: '표시 이름은 1~30자로 입력해 주세요.',
    credentials: '이메일 또는 비밀번호가 올바르지 않습니다.',
    loginLocked: '로그인 시도가 5회 실패했습니다. 5분 뒤에 다시 시도해 주세요.',
    generic: '일시적인 오류가 발생했습니다.',
  });
  expect(PW_HINT).toBe('8~64자');
  expect(DISPLAY_NAME_HINT).toBe('1~30자, 다른 사용자에게 보이는 이름');
});

test('FE-03 countCodePoints 는 코드포인트 수를 센다', () => {
  expect(countCodePoints('abc')).toBe(3);
  expect(countCodePoints('😀')).toBe(1);
});

test('FE-03 countGraphemes 는 사용자가 보는 글자 수를 센다', () => {
  expect(countGraphemes('abc')).toBe(3);
  expect(countGraphemes('👨‍👩‍👧')).toBe(1);
  expect(countGraphemes('한글')).toBe(2);
});

test('SC-01 validateLogin 은 공백만 있는 이메일을 빈 값으로 본다', () => {
  expect(validateLogin({ email: '   ', password: 'x' })).toEqual({
    email: MESSAGES.emailRequired,
  });
});

test('SC-01 validateLogin 은 빈 비밀번호를 거부한다', () => {
  expect(validateLogin({ email: 'a@b.c', password: '' })).toEqual({
    password: MESSAGES.passwordRequired,
  });
});

test('SC-01 validateLogin 은 둘 다 비면 두 오류를 준다', () => {
  expect(validateLogin({ email: '', password: '' })).toEqual({
    email: MESSAGES.emailRequired,
    password: MESSAGES.passwordRequired,
  });
});

test('FE-03 validateLogin 은 이메일 형식을 검사하지 않는다', () => {
  expect(validateLogin({ email: 'abc', password: 'x' })).toEqual({});
});

test('FE-03 validateLogin 은 공백만 있는 비밀번호를 빈 값으로 보지 않는다', () => {
  expect(validateLogin({ email: 'a@b.c', password: '   ' })).toEqual({});
});

test('FR-01 validateSignUp 은 형식이 틀린 이메일을 거부한다', () => {
  expect(validateSignUp({ ...okSignUp, email: 'a@b' }).email).toBe(MESSAGES.emailFormat);
  expect(validateSignUp({ ...okSignUp, email: 'abc' }).email).toBe(MESSAGES.emailFormat);
});

test('FR-01 validateSignUp 은 공백 이메일을 필수 오류로 본다', () => {
  expect(validateSignUp({ ...okSignUp, email: '   ' }).email).toBe(MESSAGES.emailRequired);
});

test('FR-01 validateSignUp 은 앞뒤 공백·대문자가 있는 이메일을 통과시킨다', () => {
  expect(validateSignUp({ ...okSignUp, email: ' New@Example.COM ' })).toEqual({});
});

test('FR-01 validateSignUp 비밀번호는 8~64자만 통과한다', () => {
  const pw = (n: number) => validateSignUp({ ...okSignUp, password: 'a'.repeat(n) }).password;
  expect(pw(7)).toBe(MESSAGES.passwordLength);
  expect(pw(8)).toBeUndefined();
  expect(pw(64)).toBeUndefined();
  expect(pw(65)).toBe(MESSAGES.passwordLength);
  expect(pw(0)).toBe(MESSAGES.passwordLength);
});

test('FR-01 validateSignUp 비밀번호 길이는 코드포인트 기준이다', () => {
  expect(validateSignUp({ ...okSignUp, password: '😀'.repeat(32) }).password).toBeUndefined();
  expect(validateSignUp({ ...okSignUp, password: '😀'.repeat(7) }).password).toBe(
    MESSAGES.passwordLength,
  );
});

test('FR-01 validateSignUp 표시 이름은 trim 후 1~30자만 통과한다', () => {
  const name = (s: string) => validateSignUp({ ...okSignUp, displayName: s }).displayName;
  expect(name('   ')).toBe(MESSAGES.displayNameLength);
  expect(name('')).toBe(MESSAGES.displayNameLength);
  expect(name(' 홍 ')).toBeUndefined();
  expect(name('가'.repeat(30))).toBeUndefined();
  expect(name('가'.repeat(31))).toBe(MESSAGES.displayNameLength);
});

test('FR-01 validateSignUp 은 모두 정상이면 빈 객체다', () => {
  expect(validateSignUp(okSignUp)).toEqual({});
});

test('FE-03 validateSignUp 오류 키 순서는 email, password, displayName 이다', () => {
  const errors = validateSignUp({ email: '', password: '', displayName: '' });
  expect(Object.keys(errors)).toEqual(['email', 'password', 'displayName']);
});

test('FE-03 mapValidationDetails 는 표의 모든 조합을 매핑한다', () => {
  for (const form of ['login', 'signup'] as const) {
    for (const reason of ['REQUIRED', 'BLANK']) {
      expect(mapValidationDetails(form, [{ field: 'email', reason }])).toEqual({
        email: MESSAGES.emailRequired,
      });
    }
    expect(mapValidationDetails(form, [{ field: 'email', reason: 'INVALID_FORMAT' }])).toEqual({
      email: MESSAGES.emailFormat,
    });
  }
  expect(mapValidationDetails('login', [{ field: 'password', reason: 'REQUIRED' }])).toEqual({
    password: MESSAGES.passwordRequired,
  });
  for (const reason of ['REQUIRED', 'TOO_SHORT', 'TOO_LONG']) {
    expect(mapValidationDetails('signup', [{ field: 'password', reason }])).toEqual({
      password: MESSAGES.passwordLength,
    });
  }
  for (const reason of ['REQUIRED', 'BLANK', 'TOO_LONG']) {
    expect(mapValidationDetails('signup', [{ field: 'displayName', reason }])).toEqual({
      displayName: MESSAGES.displayNameLength,
    });
  }
});

test('FE-03 mapValidationDetails 는 UNKNOWN_FIELD·알 수 없는 field·field 없음을 무시한다', () => {
  expect(mapValidationDetails('signup', [{ field: 'x', reason: 'UNKNOWN_FIELD' }])).toEqual({});
  expect(mapValidationDetails('signup', [{ field: 'nope', reason: 'REQUIRED' }])).toEqual({});
  expect(mapValidationDetails('signup', [{ reason: 'REQUIRED' }])).toEqual({});
  expect(mapValidationDetails('signup', [{ field: 'email', reason: 'WEIRD' }])).toEqual({});
});

test('FE-03 mapValidationDetails 는 빈 배열이면 빈 객체다', () => {
  expect(mapValidationDetails('login', [])).toEqual({});
  expect(mapValidationDetails('signup', [])).toEqual({});
});

test('FE-03 login 폼에서 password TOO_SHORT 는 매핑하지 않는다', () => {
  expect(mapValidationDetails('login', [{ field: 'password', reason: 'TOO_SHORT' }])).toEqual({});
  expect(mapValidationDetails('login', [{ field: 'displayName', reason: 'BLANK' }])).toEqual({});
});

test('FE-03 mapValidationDetails 는 같은 필드가 여럿이면 먼저 온 것을 유지한다', () => {
  expect(
    mapValidationDetails('signup', [
      { field: 'email', reason: 'INVALID_FORMAT' },
      { field: 'email', reason: 'REQUIRED' },
    ]),
  ).toEqual({ email: MESSAGES.emailFormat });
});
