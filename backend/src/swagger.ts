import { readFileSync } from 'node:fs';
import type { RequestHandler } from 'express';
import swaggerUi from 'swagger-ui-express';
import { parse } from 'yaml';

// swagger.yaml을 그대로 읽어 /api-docs에 Swagger UI로 보여 준다(명세의 원천은 swagger.yaml 하나).
const doc = parse(readFileSync(new URL('../swagger.yaml', import.meta.url), 'utf8'));
// 'Try it out'이 문서의 운영 주소 대신 지금 접속한 서버를 부르도록 맨 앞에 둔다.
doc.servers = [{ url: '/', description: '현재 서버' }, ...(doc.servers ?? [])];

// helmet 기본 CSP의 upgrade-insecure-requests가 http 로컬에서 UI 자원 로딩을 막아 이 경로만 완화한다.
const relaxCsp: RequestHandler = (_req, res, next) => {
  res.set(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:",
  );
  next();
};

export const swaggerDocs: RequestHandler[] = [
  relaxCsp,
  ...swaggerUi.serve,
  swaggerUi.setup(doc, { customSiteTitle: 'MyCalendar API' }),
];
