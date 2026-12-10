import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { config } from '../../src/config.ts';
import { checkOrigin } from '../../src/middleware/check-origin.ts';
import { errorHandler, notFoundHandler } from '../../src/middleware/error-handler.ts';

const mini = express();
mini.post('/cookie', checkOrigin, (_req, res) => {
  res.status(204).end();
});
mini.use(notFoundHandler);
mini.use(errorHandler);

function expectForbidden(res: request.Response) {
  expect(res.status).toBe(403);
  expect(Object.keys(res.body)).toEqual(['error']);
  expect(res.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
  expect(Array.isArray(res.body.error.details)).toBe(true);
}

describe('check-origin', () => {
  it('S-06 Origin이 APP_ORIGIN이면 통과', async () => {
    const res = await request(mini).post('/cookie').set('Origin', config.appOrigin);
    expect(res.status).toBe(204);
    const withCookie = await request(mini)
      .post('/cookie')
      .set('Origin', config.appOrigin)
      .set('Cookie', 'refresh_token=x');
    expect(withCookie.status).toBe(204);
  });

  it('S-06 다른 Origin이면 403 ORIGIN_NOT_ALLOWED', async () => {
    expectForbidden(await request(mini).post('/cookie').set('Origin', 'http://evil.example'));
  });

  it('S-06 Origin 없이 Cookie만 있으면 403 ORIGIN_NOT_ALLOWED', async () => {
    expectForbidden(await request(mini).post('/cookie').set('Cookie', 'refresh_token=x'));
  });

  it('APQ-06 Origin·Cookie 모두 없으면(모바일) 통과', async () => {
    const res = await request(mini).post('/cookie');
    expect(res.status).toBe(204);
  });
});
