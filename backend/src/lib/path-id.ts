import { AppError, type ErrorCode } from './errors.ts';

// 정수가 아닌 경로 ID는 400이 아니라 해당 NOT_FOUND(존재 숨김, 가정 A-7)
export function parsePathId(raw: string | undefined, notFoundCode: ErrorCode): number {
  if (!raw || !/^[1-9]\d{0,15}$/.test(raw)) throw new AppError(notFoundCode);
  return Number(raw);
}
