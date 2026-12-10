import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.ts';

const app = createTestApp();

describe('docs', () => {
  it('[가정] Swagger UI: /api-docs/는 Swagger UI를 200으로 보여 주고 swagger.yaml 파싱 결과(MyCalendar API)를 담는다', async () => {
    const page = await request(app).get('/api-docs/');
    expect(page.status).toBe(200);
    expect(page.headers['content-type']).toMatch(/text\/html/);
    const init = await request(app).get('/api-docs/swagger-ui-init.js');
    expect(init.status).toBe(200);
    expect(init.text).toContain('"title": "MyCalendar API"');
    expect(init.text).toContain('"url": "/"');
  });

  it('[가정] Swagger UI: /api-docs는 인증 없이 열리고 UI 자원은 CSP script-src self로 로딩된다', async () => {
    const res = await request(app).get('/api-docs/');
    expect(res.headers['content-security-policy']).toContain("script-src 'self'");
    expect(res.headers['content-security-policy']).not.toContain('upgrade-insecure-requests');
    expect((await request(app).get('/api-docs/swagger-ui-bundle.js')).status).toBe(200);
  });
});
