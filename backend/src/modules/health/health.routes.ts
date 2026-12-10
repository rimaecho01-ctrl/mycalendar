import type { RequestHandler } from 'express';
import { config } from '../../config.ts';
import { query } from '../../db.ts';
import { ERRORS } from '../../lib/errors.ts';
import { runHealthChecks } from './health.service.ts';

// 공개 경로. DB가 죽으면 503(L-11 오류 본문 + status·checks), 외부 API만 죽으면 200 degraded [가정]
export const healthHandler: RequestHandler = async (_req, res) => {
  const report = await runHealthChecks({
    pingDb: () => query('SELECT 1'),
    targets: config.healthCheckUrls,
    timeoutMs: config.healthCheckTimeoutMs,
  });
  if (report.status === 'down') {
    const { status, message } = ERRORS.SERVICE_UNAVAILABLE;
    res.status(status).json({
      error: { code: 'SERVICE_UNAVAILABLE', message, details: [] },
      ...report,
    });
    return;
  }
  res.json(report);
};
