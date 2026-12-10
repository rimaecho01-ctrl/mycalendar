import { Router } from 'express';
import { parseInput } from '../../lib/validation.ts';
import { occurrencesQuerySchema } from './occurrences.schema.ts';
import { listOccurrences } from './occurrences.service.ts';

export const occurrencesRouter = Router();

occurrencesRouter.get('/', async (req, res) => {
  res.json(await listOccurrences(req.userId!, parseInput(occurrencesQuerySchema, req.query)));
});
