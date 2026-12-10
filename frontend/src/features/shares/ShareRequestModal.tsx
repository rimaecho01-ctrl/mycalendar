import { useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';
import ConfirmDialog from '../../components/ConfirmDialog.tsx';
import CharCounter from '../../components/CharCounter.tsx';
import FormErrorBanner from '../../components/FormErrorBanner.tsx';
import Modal from '../../components/Modal.tsx';
import SubmitButton from '../../components/SubmitButton.tsx';
import TextField from '../../components/TextField.tsx';
import { useToast } from '../../components/useToast.ts';
import { logger } from '../../lib/logger.ts';
import { countGraphemes } from '../../lib/text.ts';
import { ROUTES } from '../../routes.ts';
import actions from '../schedules/ScheduleActions.module.css';
import { SHARE_MESSAGES, mapSendError } from './share-errors.ts';
import {
  FIRST_ERROR_ORDER,
  REASON_MAX,
  SEND_FORM_MESSAGES,
  isSendFormDirty,
  toSendInput,
  validateSendForm,
} from './share-form.ts';
import type { SendFormErrors } from './share-form.ts';
import { useSendShareRequest } from './share-mutations.ts';
import { logShareError } from './shares-query.ts';
import styles from './ShareRequestModal.module.css';

const FORM_ID = 'share-request-form';

// SCR-12. 입력은 모든 실패에서 유지한다.
export default function ShareRequestModal({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const send = useSendShareRequest();
  const reasonId = useId();
  const emailRef = useRef<HTMLInputElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const pendingRef = useRef(false);
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<SendFormErrors>({});
  const [duplicate, setDuplicate] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);

  const focusField = (field: 'email' | 'reason') =>
    (field === 'email' ? emailRef : reasonRef).current?.focus();
  const over = countGraphemes(reason.trim()) > REASON_MAX;
  const reasonError = errors.reason ?? (over ? SEND_FORM_MESSAGES.reasonTooLong : undefined);

  const requestClose = () => {
    if (pendingRef.current) return;
    if (isSendFormDirty({ email, reason })) setConfirmClose(true);
    else onClose();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pendingRef.current) return;
    const found = validateSendForm({ email, reason });
    setErrors(found);
    setDuplicate(false);
    setBanner(null);
    const first = FIRST_ERROR_ORDER.find((k) => found[k]);
    if (first) {
      logger.debug('공유 요청 폼 검증 실패', FIRST_ERROR_ORDER.filter((k) => found[k]).join(','));
      focusField(first);
      return;
    }
    pendingRef.current = true;
    setPending(true);
    try {
      await send.mutateAsync(toSendInput({ email, reason }));
      logger.debug('공유 요청 전송');
      toast.show(SHARE_MESSAGES.sent);
      onClose();
    } catch (error) {
      logShareError('공유 요청 전송 실패', error);
      const outcome = mapSendError(error);
      if (outcome.kind === 'field') {
        setErrors({ [outcome.field]: outcome.message });
        focusField(outcome.field);
      } else if (outcome.kind === 'duplicate') setDuplicate(true);
      else setBanner(SHARE_MESSAGES.sendFailed);
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  };

  return (
    <>
      <Modal
        title="공유 요청 보내기"
        onClose={requestClose}
        initialFocusRef={emailRef}
        footer={
          <div className={actions.actions}>
            <button type="button" className={actions.secondary} onClick={requestClose}>
              취소
            </button>
            <div className={actions.grow}>
              <SubmitButton pending={pending} disabled={over} form={FORM_ID}>
                요청 보내기
              </SubmitButton>
            </div>
          </div>
        }
      >
        {banner && <FormErrorBanner message={banner} />}
        <p className={styles.intro}>
          상대가 승인하면 상대가 고른 카테고리의 일정을 읽기 전용으로 볼 수 있습니다.
        </p>
        <form id={FORM_ID} noValidate onSubmit={(e) => void submit(e)}>
          <TextField
            name="email"
            label="상대 이메일"
            type="email"
            required
            autoComplete="off"
            value={email}
            onChange={setEmail}
            error={errors.email}
            inputRef={emailRef}
          />
          {duplicate && (
            <div role="alert" className={styles.duplicate}>
              <span>{SHARE_MESSAGES.duplicate}</span>
              <Link to={ROUTES.sharesSent}>{SHARE_MESSAGES.viewSent}</Link>
            </div>
          )}
          <div className={styles.field}>
            <label htmlFor={reasonId} className={styles.required}>
              요청 사유
            </label>
            <textarea
              id={reasonId}
              ref={reasonRef}
              name="reason"
              rows={3}
              className={styles.textarea}
              value={reason}
              onChange={(e) => {
                const next = e.target.value;
                setReason(next);
                // 이미 오류가 표시된 필드만 값이 바뀔 때 재검증한다.
                if (errors.reason) {
                  setErrors((p) => ({
                    ...p,
                    reason: validateSendForm({ email, reason: next }).reason,
                  }));
                }
              }}
              aria-invalid={reasonError ? 'true' : undefined}
              aria-describedby={reasonError ? `${reasonId}-error` : undefined}
            />
            <div className={styles.counter}>
              <CharCounter value={reason.trim()} max={REASON_MAX} />
            </div>
            {reasonError && (
              <p id={`${reasonId}-error`} className={styles.error}>
                {reasonError}
              </p>
            )}
          </div>
        </form>
      </Modal>
      {confirmClose && (
        <ConfirmDialog
          title="작성 중인 내용이 사라집니다."
          message="닫으면 입력한 내용이 저장되지 않습니다."
          cancelLabel="계속 작성"
          confirmLabel="닫기"
          onCancel={() => setConfirmClose(false)}
          onConfirm={() => {
            logger.debug('공유 요청 작성 취소');
            onClose();
          }}
        />
      )}
    </>
  );
}
