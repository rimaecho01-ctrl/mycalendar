import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { isApiError } from '../../api/api-error.ts';
import { useAuth } from '../../auth/useAuth.ts';
import FormErrorBanner from '../../components/FormErrorBanner.tsx';
import SubmitButton from '../../components/SubmitButton.tsx';
import TextField from '../../components/TextField.tsx';
import { normalizeEmail } from '../../lib/email.ts';
import { logger } from '../../lib/logger.ts';
import layoutStyles from './AuthLayout.module.css';
import {
  DISPLAY_NAME_HINT,
  MESSAGES,
  PW_HINT,
  mapValidationDetails,
  validateSignUp,
  type FieldErrors,
  type SignUpField,
} from './auth-validation.ts';
import PasswordField from './PasswordField.tsx';

const FIELD_ORDER: readonly SignUpField[] = ['email', 'password', 'displayName'];

export default function SignUpForm() {
  const { signUp } = useAuth();
  const location = useLocation();
  const formRef = useRef<HTMLFormElement>(null);
  const submittingRef = useRef(false);
  const [values, setValues] = useState({ email: '', password: '', displayName: '' });
  const [errors, setErrors] = useState<FieldErrors<SignUpField>>({});
  const [serverMessage, setServerMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const focusFirst = (errs: FieldErrors<SignUpField>) => {
    const first = FIELD_ORDER.find((f) => errs[f] !== undefined);
    if (!first) return;
    const el = formRef.current?.elements.namedItem(first);
    if (el instanceof HTMLElement) el.focus();
  };

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;
    setServerMessage(null);
    const invalid = validateSignUp(values);
    if (Object.keys(invalid).length > 0) {
      setErrors(invalid);
      focusFirst(invalid);
      return;
    }
    setErrors({});
    submittingRef.current = true;
    setPending(true);
    try {
      await signUp({
        email: normalizeEmail(values.email),
        password: values.password,
        displayName: values.displayName.trim(),
      });
    } catch (err) {
      logger.warn(
        '회원가입 요청 오류',
        isApiError(err) ? err.status : undefined,
        isApiError(err) ? err.code : undefined,
      );
      if (isApiError(err, 'EMAIL_ALREADY_EXISTS')) {
        const next = { email: MESSAGES.emailTaken };
        setErrors(next);
        focusFirst(next);
      } else if (isApiError(err, 'VALIDATION_FAILED')) {
        const mapped = mapValidationDetails('signup', err.details);
        if (Object.keys(mapped).length === 0) setServerMessage(MESSAGES.generic);
        else {
          setErrors(mapped);
          focusFirst(mapped);
        }
      } else {
        setServerMessage(MESSAGES.generic);
      }
    } finally {
      submittingRef.current = false;
      setPending(false);
    }
  }

  return (
    <>
      {serverMessage && <FormErrorBanner message={serverMessage} />}
      <form ref={formRef} noValidate onSubmit={onSubmit}>
        <TextField
          name="email"
          label="이메일"
          type="email"
          autoComplete="email"
          value={values.email}
          onChange={(email) => setValues((v) => ({ ...v, email }))}
          error={errors.email}
        />
        <PasswordField
          name="password"
          label="비밀번호"
          hint={PW_HINT}
          autoComplete="new-password"
          value={values.password}
          onChange={(password) => setValues((v) => ({ ...v, password }))}
          error={errors.password}
        />
        <TextField
          name="displayName"
          label="표시 이름"
          hint={DISPLAY_NAME_HINT}
          autoComplete="nickname"
          value={values.displayName}
          onChange={(displayName) => setValues((v) => ({ ...v, displayName }))}
          error={errors.displayName}
        />
        <SubmitButton pending={pending}>가입하기</SubmitButton>
      </form>
      <p className={layoutStyles.switch}>
        이미 계정이 있으신가요?{' '}
        <Link to="/login" state={location.state}>
          로그인
        </Link>
      </p>
    </>
  );
}
