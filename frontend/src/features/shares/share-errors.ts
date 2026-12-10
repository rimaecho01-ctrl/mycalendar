import { isApiError } from '../../api/api-error.ts';
import { SEND_FORM_MESSAGES } from './share-form.ts';

// 서버 message 는 쓰지 않고 status·code·details 로만 분기한다.
export const SHARE_MESSAGES = {
  sent: '공유 요청을 보냈습니다.',
  self: '자기 자신에게는 요청할 수 없습니다.',
  userNotFound: '해당 사용자를 찾을 수 없습니다.',
  duplicate: '이미 요청했거나 공유 중인 사용자입니다.',
  viewSent: '보낸 요청 보기',
  sendFailed: '요청을 보내지 못했습니다. 다시 시도해 주세요.', // [가정]
  cancelled: '요청을 취소했습니다.',
  cancelProcessed: '이미 처리된 요청입니다.',
  decideProcessed: '이미 처리되었거나 취소된 요청입니다.',
  approvedOf: (name: string) => `${name}님에게 공유를 승인했습니다.`,
  rejected: '요청을 거절했습니다.', // [가정]
  stopped: '공유를 중지했습니다.',
  unsubscribed: '구독을 해지했습니다.',
  ended: '이미 끝난 공유입니다.',
  actionFailed: '처리하지 못했습니다. 변경된 내용은 없습니다.', // ConfirmDialog 실패 문구와 같은 값
  categoryMissing: '카테고리를 찾을 수 없습니다. 다시 선택해 주세요.', // [가정]
} as const;

export type SendOutcome =
  | { kind: 'field'; field: 'email' | 'reason'; message: string }
  | { kind: 'duplicate' }
  | { kind: 'generic' };

const GENERIC: SendOutcome = { kind: 'generic' };
const emailField = (message: string): SendOutcome => ({ kind: 'field', field: 'email', message });

export function mapSendError(e: unknown): SendOutcome {
  if (!isApiError(e)) return GENERIC;
  if (e.status === 400 && e.code === 'SHARE_REQUEST_SELF') return emailField(SHARE_MESSAGES.self);
  if (e.status === 404 && e.code === 'USER_NOT_FOUND')
    return emailField(SHARE_MESSAGES.userNotFound);
  if (e.status === 409 && e.code === 'SHARE_REQUEST_DUPLICATE') return { kind: 'duplicate' };
  if (e.status !== 400 || e.code !== 'VALIDATION_FAILED') return GENERIC;
  for (const d of e.details) {
    if (d.field === 'ownerEmail') {
      const required = d.reason === 'REQUIRED' || d.reason === 'BLANK';
      return emailField(
        required ? SEND_FORM_MESSAGES.emailRequired : SEND_FORM_MESSAGES.emailFormat,
      );
    }
    if (d.field === 'reason') {
      if (d.reason === 'REQUIRED' || d.reason === 'BLANK')
        return { kind: 'field', field: 'reason', message: SEND_FORM_MESSAGES.reasonRequired };
      if (d.reason === 'TOO_LONG')
        return { kind: 'field', field: 'reason', message: SEND_FORM_MESSAGES.reasonTooLong };
    }
  }
  return GENERIC;
}

export type ActionContext = 'cancel' | 'decide' | 'end';
export type ActionOutcome =
  | { kind: 'processed'; message: string } // 409: 목록을 새로고침한다
  | { kind: 'notFound'; message: string } // 404 SHARE_REQUEST_NOT_FOUND: 목록을 새로고침한다
  | { kind: 'categoryMissing' } // 404 CATEGORY_NOT_FOUND(승인)
  | { kind: 'generic' };

const PROCESSED: Record<ActionContext, string> = {
  cancel: SHARE_MESSAGES.cancelProcessed,
  decide: SHARE_MESSAGES.decideProcessed,
  end: SHARE_MESSAGES.ended,
};

export function mapActionError(e: unknown, ctx: ActionContext): ActionOutcome {
  if (!isApiError(e)) return { kind: 'generic' };
  if (e.status === 409 && e.code === 'SHARE_REQUEST_ALREADY_PROCESSED')
    return { kind: 'processed', message: PROCESSED[ctx] };
  if (e.status === 404 && e.code === 'SHARE_REQUEST_NOT_FOUND')
    return {
      kind: 'notFound',
      message: ctx === 'end' ? SHARE_MESSAGES.ended : SHARE_MESSAGES.actionFailed,
    };
  if (e.status === 404 && e.code === 'CATEGORY_NOT_FOUND' && ctx === 'decide')
    return { kind: 'categoryMissing' };
  return { kind: 'generic' };
}
