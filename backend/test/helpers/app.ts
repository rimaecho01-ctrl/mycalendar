import type { Express } from 'express';
import { createApp } from '../../src/app.ts';

export function createTestApp(): Express {
  return createApp();
}
