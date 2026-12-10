import { Router, type Request, type Response } from 'express';
import { parsePathId } from '../../lib/path-id.ts';
import { parseInput } from '../../lib/validation.ts';
import {
  approveSchema,
  createShareRequestSchema,
  listQuerySchema,
} from './share-requests.schema.ts';
import * as service from './share-requests.service.ts';

export const shareRequestsRouter = Router();

const idOf = (req: Request) =>
  parsePathId(req.params.shareRequestId as string, 'SHARE_REQUEST_NOT_FOUND');
const ctxOf = (res: Response): service.Ctx => ({ reqId: res.locals.requestId });

shareRequestsRouter.post('/', async (req, res) => {
  const input = parseInput(createShareRequestSchema, req.body ?? {});
  const r = await service.createShareRequest(req.userId!, input, ctxOf(res));
  res.status(201).location(`/api/v1/share-requests/${r.id}`).json(r);
});

shareRequestsRouter.get('/', async (req, res) => {
  const query = parseInput(listQuerySchema, req.query);
  res.json({ items: await service.listShareRequests(req.userId!, query) });
});

shareRequestsRouter.post('/:shareRequestId/approve', async (req, res) => {
  const input = parseInput(approveSchema, req.body ?? {});
  res.json(await service.approveShareRequest(req.userId!, idOf(req), input, ctxOf(res)));
});

shareRequestsRouter.put('/:shareRequestId/shared-categories', async (req, res) => {
  const input = parseInput(approveSchema, req.body ?? {});
  res.json(await service.changeSharedCategories(req.userId!, idOf(req), input, ctxOf(res)));
});

// 본문 없는 동작 라우트(swagger). 본문은 읽지 않는다.
const actions = {
  reject: service.rejectShareRequest,
  cancel: service.cancelShareRequest,
  stop: service.stopShareRequest,
  unsubscribe: service.unsubscribeShareRequest,
};
for (const [name, fn] of Object.entries(actions)) {
  shareRequestsRouter.post(`/:shareRequestId/${name}`, async (req, res) => {
    res.json(await fn(req.userId!, idOf(req), ctxOf(res)));
  });
}
