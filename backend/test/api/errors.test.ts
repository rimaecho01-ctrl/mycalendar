import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AppError } from '../../src/lib/errors.ts';
import { parseInput } from '../../src/lib/validation.ts';
import { errorHandler, notFoundHandler } from '../../src/middleware/error-handler.ts';
import { createTestApp } from '../helpers/app.ts';

const mini = express();
mini.use(express.json());
mini.post('/v', (req, res) => {
  res.json(parseInput(z.strictObject({ title: z.string().max(5) }), req.body));
});
mini.get('/boom', () => {
  throw new Error('boom');
});
mini.get('/boom-async', async () => {
  throw new Error('boom');
});
mini.get('/app-error', () => {
  throw new AppError('CATEGORY_NAME_DUPLICATE');
});
mini.use(notFoundHandler);
mini.use(errorHandler);

type ErrBody = { error: { code: string; message: string; details: unknown[] } };
function expectErrorShape(body: ErrBody, code: string) {
  expect(Object.keys(body)).toEqual(['error']);
  expect(Object.keys(body.error).sort()).toEqual(['code', 'details', 'message']);
  expect(body.error.code).toBe(code);
  expect(typeof body.error.message).toBe('string');
  expect(body.error.message.length).toBeGreaterThan(0);
  expect(Array.isArray(body.error.details)).toBe(true);
}

describe('errors', () => {
  it('L-11 존재하지 않는 경로는 404 RESOURCE_NOT_FOUND', async () => {
    const app = createTestApp();
    for (const path of ['/api/v1/nowhere', '/nowhere']) {
      for (const method of ['get', 'post'] as const) {
        const res = await request(app)[method](path);
        expect(res.status).toBe(404);
        expectErrorShape(res.body, 'RESOURCE_NOT_FOUND');
      }
    }
  });

  it('L-11 잘못된 JSON 본문은 400 VALIDATION_FAILED, details [{reason:INVALID_FORMAT}]', async () => {
    const res = await request(createTestApp())
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send('{bad');
    expect(res.status).toBe(400);
    expectErrorShape(res.body, 'VALIDATION_FAILED');
    expect(res.body.error.details).toEqual([{ reason: 'INVALID_FORMAT' }]);
  });

  it('L-11 본문이 100kb를 넘으면 400 VALIDATION_FAILED, details [{reason:TOO_LONG}]', async () => {
    const res = await request(createTestApp())
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ a: 'x'.repeat(200 * 1024) }));
    expect(res.status).toBe(400);
    expectErrorShape(res.body, 'VALIDATION_FAILED');
    expect(res.body.error.details).toEqual([{ reason: 'TOO_LONG' }]);
  });

  it('L-11 검증 실패는 400 VALIDATION_FAILED와 details[field,reason]', async () => {
    const res = await request(mini).post('/v').send({ title: 'abcdef' });
    expect(res.status).toBe(400);
    expectErrorShape(res.body, 'VALIDATION_FAILED');
    expect(res.body.error.details).toEqual([{ field: 'title', reason: 'TOO_LONG' }]);
  });

  it('S-08 정의되지 않은 필드는 400 UNKNOWN_FIELD', async () => {
    const res = await request(mini).post('/v').send({ title: 'a', extra: 1 });
    expect(res.status).toBe(400);
    expectErrorShape(res.body, 'VALIDATION_FAILED');
    expect(res.body.error.details).toEqual([{ field: 'extra', reason: 'UNKNOWN_FIELD' }]);
  });

  it('L-11 예상 못 한 동기 예외는 500 INTERNAL_ERROR, 원래 메시지를 노출하지 않는다', async () => {
    const res = await request(mini).get('/boom');
    expect(res.status).toBe(500);
    expectErrorShape(res.body, 'INTERNAL_ERROR');
    expect(res.body.error.details).toEqual([]);
    expect(res.text).not.toContain('boom');
  });

  it('L-11 예상 못 한 비동기 예외도 500 INTERNAL_ERROR', async () => {
    const res = await request(mini).get('/boom-async');
    expect(res.status).toBe(500);
    expectErrorShape(res.body, 'INTERNAL_ERROR');
    expect(res.text).not.toContain('boom');
  });

  it('L-11 AppError는 그 status·code·details 그대로', async () => {
    const res = await request(mini).get('/app-error');
    expect(res.status).toBe(409);
    expectErrorShape(res.body, 'CATEGORY_NAME_DUPLICATE');
    expect(res.body.error.details).toEqual([]);
  });
});
