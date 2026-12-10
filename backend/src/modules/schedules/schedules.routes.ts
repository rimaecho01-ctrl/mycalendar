import { Router } from 'express';
import { parsePathId } from '../../lib/path-id.ts';
import { parseInput } from '../../lib/validation.ts';
import {
  scheduleCreateSchema,
  scheduleListQuerySchema,
  scheduleMoveSchema,
  scheduleUpdateSchema,
} from './schedules.schema.ts';
import * as service from './schedules.service.ts';

export const schedulesRouter = Router();
const idOf = (raw: string | undefined) => parsePathId(raw, 'SCHEDULE_NOT_FOUND');

schedulesRouter.post('/', async (req, res) => {
  const s = await service.createSchedule(
    req.userId!,
    parseInput(scheduleCreateSchema, req.body ?? {}),
  );
  res.status(201).location(`/api/v1/schedules/${s.id}`).json(s);
});

schedulesRouter.get('/', async (req, res) => {
  res.json(
    await service.listSchedules(req.userId!, parseInput(scheduleListQuerySchema, req.query)),
  );
});

schedulesRouter.get('/:scheduleId', async (req, res) => {
  res.json(await service.getSchedule(req.userId!, idOf(req.params.scheduleId)));
});

schedulesRouter.patch('/:scheduleId', async (req, res) => {
  const input = parseInput(scheduleUpdateSchema, req.body ?? {});
  res.json(await service.updateSchedule(req.userId!, idOf(req.params.scheduleId), input));
});

schedulesRouter.post('/:scheduleId/move', async (req, res) => {
  const input = parseInput(scheduleMoveSchema, req.body ?? {});
  res.json(
    await service.moveSchedule(
      req.userId!,
      idOf(req.params.scheduleId),
      input,
      undefined,
      res.locals.requestId,
    ),
  );
});

schedulesRouter.delete('/:scheduleId', async (req, res) => {
  await service.deleteSchedule(req.userId!, idOf(req.params.scheduleId));
  res.status(204).end();
});
