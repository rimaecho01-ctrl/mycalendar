import type { RequestHandler } from 'express';
import { AppError } from '../lib/errors.ts';
import { logger } from '../lib/logger.ts';
import { verifyAccessToken } from '../modules/auth/tokens.ts';

export const authenticate: RequestHandler = async (req, res, next) => {
  const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization ?? '')?.[1];
  const userId = token ? await verifyAccessToken(token) : null;
  if (userId === null) {
    logger.info(
      { reqId: res.locals.requestId, reason: token ? 'INVALID' : 'MISSING' },
      'authentication failed',
    );
    res.set('WWW-Authenticate', 'Bearer');
    return next(new AppError('UNAUTHENTICATED'));
  }
  req.userId = userId;
  next();
};
