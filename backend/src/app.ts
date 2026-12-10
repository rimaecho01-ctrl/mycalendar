import express, { type Express, type RequestHandler } from 'express';
import cors from 'cors';
import helmetImport, { type HelmetOptions } from 'helmet';
import cookieParser from 'cookie-parser';
import { config } from './config.ts';
import { swaggerDocs } from './swagger.ts';
import { requestLog } from './middleware/request-log.ts';
import { authenticate } from './middleware/authenticate.ts';
import { healthHandler } from './modules/health/health.routes.ts';
import { authRouter } from './modules/auth/auth.routes.ts';
import { categoriesRouter } from './modules/categories/categories.routes.ts';
import { occurrencesRouter } from './modules/schedules/occurrences.routes.ts';
import { schedulesRouter } from './modules/schedules/schedules.routes.ts';
import { shareRequestsRouter } from './modules/share-requests/share-requests.routes.ts';
import { errorHandler, notFoundHandler } from './middleware/error-handler.ts';

// Vercel의 TS 컴파일은 helmet 기본 내보내기를 네임스페이스로 해석해 호출 불가 오류가 난다. 두 해석 모두 받는다.
const helmet = ((helmetImport as unknown as { default?: unknown }).default ??
  helmetImport) as unknown as (options?: HelmetOptions) => RequestHandler;

// swagger.yaml의 보호 리소스 접두사. 모르는 경로는 인증 없이 404(L-11).
const PROTECTED_PREFIXES = [
  '/api/v1/categories',
  '/api/v1/schedules',
  '/api/v1/occurrences',
  '/api/v1/share-requests',
];

export function createApp(): Express {
  const app = express();
  app.use(requestLog);
  app.use(helmet());
  app.use(
    cors({ origin: (origin, cb) => cb(null, origin === config.appOrigin), credentials: true }),
  );
  app.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json());
  app.use(cookieParser());

  app.use('/api-docs', swaggerDocs);
  app.get('/api/v1/health', healthHandler);

  app.use('/api/v1/auth', authRouter);
  app.use(PROTECTED_PREFIXES, authenticate); // 이 접두사에 라우터를 붙이면 자동으로 Bearer 필수(A-12)
  app.use('/api/v1/categories', categoriesRouter);
  app.use('/api/v1/schedules', schedulesRouter);
  app.use('/api/v1/share-requests', shareRequestsRouter);
  app.use('/api/v1/occurrences', occurrencesRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
