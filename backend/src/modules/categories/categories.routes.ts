import { Router } from 'express';
import { parsePathId } from '../../lib/path-id.ts';
import { parseInput } from '../../lib/validation.ts';
import { categoryWriteSchema } from './categories.schema.ts';
import * as service from './categories.service.ts';

export const categoriesRouter = Router();

categoriesRouter.get('/', async (req, res) => {
  res.json({ items: await service.listCategories(req.userId!) });
});

categoriesRouter.post('/', async (req, res) => {
  const input = parseInput(categoryWriteSchema, req.body ?? {});
  const c = await service.createCategory(req.userId!, input);
  res.status(201).location(`/api/v1/categories/${c.id}`).json(c);
});

categoriesRouter.patch('/:categoryId', async (req, res) => {
  const input = parseInput(categoryWriteSchema, req.body ?? {});
  const id = parsePathId(req.params.categoryId, 'CATEGORY_NOT_FOUND');
  res.json(await service.renameCategory(req.userId!, id, input));
});

const idOf = (raw: string | undefined) => parsePathId(raw, 'CATEGORY_NOT_FOUND');

categoriesRouter.get('/:categoryId/deletion-impact', async (req, res) => {
  res.json(await service.getDeletionImpact(req.userId!, idOf(req.params.categoryId)));
});

categoriesRouter.delete('/:categoryId', async (req, res) => {
  await service.deleteCategory(req.userId!, idOf(req.params.categoryId));
  res.status(204).end();
});
