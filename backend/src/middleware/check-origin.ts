import type { RequestHandler } from 'express';
import { config } from '../config.ts';
import { AppError } from '../lib/errors.ts';

// [가정] Origin 없음 + Cookie 없음은 모바일(본문 토큰)이라 통과, Origin 없음 + Cookie 있음은 위조 의심
export const checkOrigin: RequestHandler = (req, _res, next) => {
  const origin = req.headers.origin;
  const ok = origin === undefined ? req.headers.cookie === undefined : origin === config.appOrigin;
  next(ok ? undefined : new AppError('ORIGIN_NOT_ALLOWED'));
};
