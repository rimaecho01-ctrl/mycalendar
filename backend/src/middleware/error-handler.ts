import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError, ERRORS, type ErrorCode, type ErrorDetail } from '../lib/errors.ts';
import { logger } from '../lib/logger.ts';

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new AppError('RESOURCE_NOT_FOUND'));
};

function isBodyParserError(err: unknown): err is { type: string; status: number } {
  const e = err as { type?: unknown; status?: unknown } | null;
  return (
    typeof e?.type === 'string' && typeof e.status === 'number' && e.status >= 400 && e.status < 500
  );
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  let status: number;
  let code: ErrorCode;
  let message: string;
  let details: ErrorDetail[] = [];
  if (err instanceof AppError) {
    ({ status, code, message, details } = err);
  } else if (isBodyParserError(err)) {
    code = 'VALIDATION_FAILED';
    status = 400;
    message = ERRORS[code].message;
    details = [{ reason: err.type === 'entity.too.large' ? 'TOO_LONG' : 'INVALID_FORMAT' }];
  } else {
    code = 'INTERNAL_ERROR';
    status = 500;
    message = ERRORS[code].message;
    const e = err as Error | null;
    logger.error(
      { reqId: res.locals.requestId, err: { name: e?.name, message: e?.message, stack: e?.stack } },
      'unhandled error',
    );
  }
  res.status(status).json({ error: { code, message, details } });
};
