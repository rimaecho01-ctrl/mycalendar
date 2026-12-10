import type { z } from 'zod';
import { AppError, type ErrorDetail } from './errors.ts';

function valueAt(input: unknown, path: PropertyKey[]): unknown {
  let cur = input;
  for (const k of path) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<PropertyKey, unknown>)[k];
  }
  return cur;
}

function toDetails(issues: z.core.$ZodIssue[], input: unknown): ErrorDetail[] {
  const details: ErrorDetail[] = [];
  for (const issue of issues) {
    const field = (path: PropertyKey[]) =>
      path.length ? { field: path.map(String).join('.') } : {};
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) {
        details.push({
          field: [...issue.path, key].map(String).join('.'),
          reason: 'UNKNOWN_FIELD',
        });
      }
      continue;
    }
    let reason = 'INVALID_VALUE';
    if (issue.code === 'invalid_type') {
      reason = valueAt(input, issue.path) === undefined ? 'REQUIRED' : 'INVALID_FORMAT';
    } else if (issue.code === 'invalid_format') {
      reason = 'INVALID_FORMAT';
    } else if (issue.code === 'too_small' || issue.code === 'too_big') {
      if (issue.origin === 'string' || issue.origin === 'array') {
        reason = issue.code === 'too_small' ? 'TOO_SHORT' : 'TOO_LONG';
      }
    } else if (issue.code === 'custom') {
      const r = issue.params?.reason;
      if (typeof r === 'string') reason = r;
    }
    details.push({ ...field(issue.path), reason });
  }
  return details;
}

export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new AppError('VALIDATION_FAILED', { details: toDetails(result.error.issues, input) });
}
