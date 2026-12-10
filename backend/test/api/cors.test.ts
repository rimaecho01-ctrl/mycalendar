import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { config } from '../../src/config.ts';
import { createTestApp } from '../helpers/app.ts';

const app = createTestApp();
const evil = 'http://evil.example';

describe('cors', () => {
  it('S-06 APP_ORIGIN이 아닌 출처의 사전 요청에는 Access-Control-Allow-* 헤더가 없다', async () => {
    const res = await request(app)
      .options('/api/v1/health')
      .set('Origin', evil)
      .set('Access-Control-Request-Method', 'POST');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
    expect(res.headers['access-control-allow-methods']).toBeUndefined();
  });

  it('S-06 APP_ORIGIN 사전 요청은 204, 그 출처 하나만 허용하고 credentials true(와일드카드 아님)', async () => {
    const res = await request(app)
      .options('/api/v1/health')
      .set('Origin', config.appOrigin)
      .set('Access-Control-Request-Method', 'POST');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(config.appOrigin);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('S-06 다른 출처의 일반 GET에도 Access-Control-Allow-Origin이 없다', async () => {
    const res = await request(app).get('/api/v1/health').set('Origin', evil);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
