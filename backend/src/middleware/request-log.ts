import type { RequestHandler } from 'express';
import { logger } from '../lib/logger.ts';

export const requestLog: RequestHandler = (req, res, next) => {
  const reqId = crypto.randomUUID();
  res.locals.requestId = reqId;
  const start = performance.now();
  const path = req.originalUrl.split('?')[0];
  res.on('finish', () => {
    logger.info(
      {
        reqId,
        method: req.method,
        path,
        status: res.statusCode,
        ms: Math.round(performance.now() - start),
        userId: req.userId ?? null,
      },
      'request',
    );
  });
  next();
};
