export const ERRORS = {
  VALIDATION_FAILED: { status: 400, message: '입력값을 확인해 주세요.' },
  SHARE_REQUEST_SELF: { status: 400, message: '자기 자신에게는 공유를 요청할 수 없습니다.' },
  UNAUTHENTICATED: { status: 401, message: '인증이 필요합니다.' },
  INVALID_CREDENTIALS: { status: 401, message: '이메일 또는 비밀번호가 올바르지 않습니다.' },
  REFRESH_TOKEN_INVALID: { status: 401, message: '리프레시 토큰이 유효하지 않습니다.' },
  ORIGIN_NOT_ALLOWED: { status: 403, message: '허용되지 않은 출처입니다.' },
  RESOURCE_NOT_FOUND: { status: 404, message: '요청한 경로를 찾을 수 없습니다.' },
  SCHEDULE_NOT_FOUND: { status: 404, message: '일정을 찾을 수 없습니다.' },
  CATEGORY_NOT_FOUND: { status: 404, message: '카테고리를 찾을 수 없습니다.' },
  SHARE_REQUEST_NOT_FOUND: { status: 404, message: '공유 요청을 찾을 수 없습니다.' },
  USER_NOT_FOUND: { status: 404, message: '해당 사용자를 찾을 수 없습니다.' },
  EMAIL_ALREADY_EXISTS: { status: 409, message: '이미 가입된 이메일입니다.' },
  CATEGORY_NAME_DUPLICATE: { status: 409, message: '이미 같은 이름의 카테고리가 있습니다.' },
  DEFAULT_CATEGORY_IMMUTABLE: {
    status: 409,
    message: '기본 카테고리는 수정하거나 삭제할 수 없습니다.',
  },
  SHARE_REQUEST_DUPLICATE: { status: 409, message: '이미 처리 대기 중인 공유 요청이 있습니다.' },
  SHARE_REQUEST_ALREADY_PROCESSED: { status: 409, message: '이미 처리된 공유 요청입니다.' },
  LOGIN_LOCKED: {
    status: 429,
    message: '로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.',
  },
  INTERNAL_ERROR: { status: 500, message: '서버 오류가 발생했습니다.' },
  SERVICE_UNAVAILABLE: { status: 503, message: '데이터베이스에 연결할 수 없습니다.' },
} as const;

export type ErrorCode = keyof typeof ERRORS;
export type ErrorDetail = { field?: string; reason: string; [key: string]: unknown };

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: ErrorDetail[];
  constructor(code: ErrorCode, options?: { message?: string; details?: ErrorDetail[] }) {
    super(options?.message ?? ERRORS[code].message);
    this.name = 'AppError';
    this.code = code;
    this.status = ERRORS[code].status;
    this.details = options?.details ?? [];
  }
}
