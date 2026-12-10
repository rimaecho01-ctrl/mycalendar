import { ApiError } from '../../api/api-error.ts';
import type { Id } from '../../api/types.ts';
import { countGraphemes } from '../../lib/text.ts';

export const CATEGORY_NAME_MAX = 20;

export const CATEGORY_MESSAGES = {
  required: '카테고리 이름을 입력해 주세요.',
  tooLong: '카테고리 이름은 20자 이하로 입력해 주세요.',
  duplicate: '이미 있는 카테고리 이름입니다.',
  generic: '일시적인 오류가 발생했습니다.',
  gone: '이미 삭제된 카테고리입니다.',
  immutable: '기본 카테고리는 이름을 바꾸거나 삭제할 수 없습니다.',
  renamed: '카테고리 이름을 변경했습니다.',
  previewFailed: '삭제 영향을 확인하지 못했습니다. 다시 시도해 주세요.',
  deleteFailed: '삭제하지 못했습니다. 변경된 내용은 없습니다.',
} as const;

export const addedMessage = (name: string): string => `'${name}' 카테고리를 추가했습니다.`;
export const deletedMessage = (name: string): string => `'${name}' 카테고리를 삭제했습니다.`;

// 클라이언트 검사는 편의이고 최종 판정은 서버(409)가 한다.
export function validateCategoryName(
  raw: string,
  existing: readonly { id: Id; name: string }[],
  selfId?: Id,
): string | null {
  const t = raw.trim();
  const n = countGraphemes(t);
  if (n === 0) return CATEGORY_MESSAGES.required;
  if (n > CATEGORY_NAME_MAX) return CATEGORY_MESSAGES.tooLong;
  const key = t.toLowerCase();
  if (existing.some((c) => c.id !== selfId && c.name.trim().toLowerCase() === key)) {
    return CATEGORY_MESSAGES.duplicate;
  }
  return null;
}

export type CategoryErrorOutcome =
  | { kind: 'field'; message: string }
  | { kind: 'gone' }
  | { kind: 'immutable' }
  | { kind: 'generic' };

export function mapCategoryError(error: unknown, rawName: string): CategoryErrorOutcome {
  if (!(error instanceof ApiError)) return { kind: 'generic' };
  if (error.status === 409 && error.code === 'CATEGORY_NAME_DUPLICATE') {
    return { kind: 'field', message: CATEGORY_MESSAGES.duplicate };
  }
  if (error.status === 409 && error.code === 'DEFAULT_CATEGORY_IMMUTABLE') {
    return { kind: 'immutable' };
  }
  if (error.status === 404 && error.code === 'CATEGORY_NOT_FOUND') return { kind: 'gone' };
  if (error.status === 400 && error.code === 'VALIDATION_FAILED') {
    if (error.details.some((d) => d.field === 'name')) {
      // 서버 reason 이 아니라 입력 길이로 판정한다.
      const n = countGraphemes(rawName.trim());
      if (n === 0) return { kind: 'field', message: CATEGORY_MESSAGES.required };
      if (n > CATEGORY_NAME_MAX) return { kind: 'field', message: CATEGORY_MESSAGES.tooLong };
    }
  }
  return { kind: 'generic' };
}
