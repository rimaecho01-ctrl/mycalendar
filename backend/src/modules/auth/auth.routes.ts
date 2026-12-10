import { Router, type CookieOptions, type Response } from 'express';
import { AppError } from '../../lib/errors.ts';
import { parseInput } from '../../lib/validation.ts';
import { checkOrigin } from '../../middleware/check-origin.ts';
import { logInSchema, refreshSchema, signUpSchema } from './auth.schema.ts';
import * as service from './auth.service.ts';
import type { AuthSession } from './auth.service.ts';
import { REFRESH_TOKEN_TTL_MS } from './tokens.ts';

export const authRouter = Router();
export const REFRESH_COOKIE = 'refresh_token';
const cookieOpts: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: '/api/v1/auth',
};

function send(res: Response, status: number, s: AuthSession): void {
  const { refreshToken, clientType, ...rest } = s;
  const body = { ...rest, tokenType: 'Bearer' as const };
  if (clientType === 'WEB') {
    res.cookie(REFRESH_COOKIE, refreshToken, { ...cookieOpts, maxAge: REFRESH_TOKEN_TTL_MS.WEB });
    res.status(status).json(body);
  } else {
    res.status(status).json({ ...body, refreshToken });
  }
}

authRouter.post('/signup', async (req, res) => {
  const input = parseInput(signUpSchema, req.body ?? {});
  const { user } = await service.signUp(input);
  send(res, 201, await service.startSession(user, input.clientType));
});

authRouter.post('/login', async (req, res) => {
  try {
    send(res, 200, await service.logIn(parseInput(logInSchema, req.body ?? {})));
  } catch (err) {
    if (err instanceof AppError && err.code === 'LOGIN_LOCKED') {
      const until = Date.parse(String(err.details[0]?.lockedUntil));
      res.set('Retry-After', String(Math.max(1, Math.ceil((until - Date.now()) / 1000))));
    }
    throw err;
  }
});

authRouter.post('/refresh', checkOrigin, async (req, res) => {
  const { refreshToken } = parseInput(refreshSchema, req.body ?? {});
  send(res, 200, await service.refresh(refreshToken ?? req.cookies?.[REFRESH_COOKIE]));
});

authRouter.post('/logout', checkOrigin, async (req, res) => {
  const { refreshToken } = parseInput(refreshSchema, req.body ?? {});
  await service.logOut(refreshToken ?? req.cookies?.[REFRESH_COOKIE]);
  res.cookie(REFRESH_COOKIE, '', { ...cookieOpts, maxAge: 0 });
  res.status(204).end();
});
