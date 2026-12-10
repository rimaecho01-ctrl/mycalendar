import { useEffect, useRef, useState } from 'react';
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
  MESSAGES,
  mapValidationDetails,
  validateLogin,
  type FieldErrors,
  type SignUpField,
} from './auth-validation.ts';
import { LOGIN_LOCK_MS, LOGIN_MAX_FAILURES, lockedUntilFrom } from './login-lock.ts';
import PasswordField from './PasswordField.tsx';

const FIELD_ORDER: readonly SignUpField[] = ['email', 'password'];

export default function LoginForm() {
  const { login } = useAuth();
  const location = useLocation();
  const formRef = useRef<HTMLFormElement>(null);
  const submittingRef = useRef(false);
  const failuresRef = useRef<{ email: string; count: number } | null>(null);
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState<FieldErrors<SignUpField>>({});
  const [serverMessage, setServerMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);

  useEffect(() => {
    if (lockedUntil === null) return;
    const timer = setTimeout(
      () => {
        failuresRef.current = null;
        setLockedUntil(null);
      },
      Math.max(0, lockedUntil - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [lockedUntil]);

  const focusField = (name: SignUpField) => {
    const el = formRef.current?.elements.namedItem(name);
    if (el instanceof HTMLElement) el.focus();
  };
  const focusFirst = (errs: FieldErrors<SignUpField>) => {
    const first = FIELD_ORDER.find((f) => errs[f] !== undefined);
    if (first) focusField(first);
  };

  const locked = lockedUntil !== null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submittingRef.current || locked) return;
    setServerMessage(null);
    const invalid = validateLogin(values);
    if (Object.keys(invalid).length > 0) {
      setErrors(invalid);
      focusFirst(invalid);
      return;
    }
    setErrors({});
    submittingRef.current = true;
    setPending(true);
    const email = normalizeEmail(values.email);
    try {
      await login({ email, password: values.password });
      failuresRef.current = null;
    } catch (err) {
      if (isApiError(err, 'INVALID_CREDENTIALS')) {
        logger.warn('로그인 실패 (INVALID_CREDENTIALS)');
        const prev = failuresRef.current;
        const count = prev && prev.email === email ? prev.count + 1 : 1;
        failuresRef.current = { email, count };
        if (count >= LOGIN_MAX_FAILURES) {
          logger.warn('로그인 차단 상태');
          setLockedUntil(Date.now() + LOGIN_LOCK_MS);
        } else {
          setErrors({ password: MESSAGES.credentials });
        }
        focusField('password');
      } else if (isApiError(err, 'LOGIN_LOCKED')) {
        logger.warn('로그인 차단 상태');
        setLockedUntil(lockedUntilFrom(err, Date.now()));
      } else if (isApiError(err, 'VALIDATION_FAILED')) {
        logger.warn('로그인 요청 오류', err.status, err.code);
        const mapped = mapValidationDetails('login', err.details);
        if (Object.keys(mapped).length === 0) setServerMessage(MESSAGES.generic);
        else {
          setErrors(mapped);
          focusFirst(mapped);
        }
      } else {
        logger.warn(
          '로그인 요청 오류',
          isApiError(err) ? err.status : undefined,
          isApiError(err) ? err.code : undefined,
        );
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
          autoComplete="current-password"
          value={values.password}
          onChange={(password) => setValues((v) => ({ ...v, password }))}
          error={locked ? MESSAGES.loginLocked : errors.password}
        />
        <SubmitButton pending={pending} disabled={locked}>
          로그인
        </SubmitButton>
      </form>
      <p className={layoutStyles.switch}>
        계정이 없으신가요?{' '}
        <Link to="/signup" state={location.state}>
          회원가입
        </Link>
      </p>
    </>
  );
}
