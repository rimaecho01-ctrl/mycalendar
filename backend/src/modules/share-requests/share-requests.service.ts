import { pool, withTransaction } from '../../db.ts';
import { AppError } from '../../lib/errors.ts';
import { logger } from '../../lib/logger.ts';
import { toKstIso } from '../../lib/time.ts';
import * as repo from './share-requests.repo.ts';
import type { ApproveInput, CreateInput, ListQuery } from './share-requests.schema.ts';
import {
  assertTransition,
  ShareTransitionError,
  type ShareAction,
  type ShareActorRole,
  type ShareStatus,
} from './share-status.ts';

type Party = { id: number; email: string; displayName: string };
export type ShareRequest = {
  id: number;
  requesterId: number;
  requester: Party;
  ownerId: number;
  owner: Party;
  reason: string;
  status: ShareStatus;
  sharedCategoryIds: number[] | null;
  requestedAt: string;
  decidedAt: string | null;
  endedAt: string | null;
};
export type Ctx = { now?: Date; reqId?: string };

// sharedCategoryIds 노출 규칙(APQ-12)은 repo SQL이 보는 사람 기준으로 이미 적용한다.
const toShareRequest = (r: repo.ShareRequestRow): ShareRequest => ({
  id: r.id,
  requesterId: r.requesterId,
  requester: { id: r.requesterId, email: r.requesterEmail, displayName: r.requesterDisplayName },
  ownerId: r.ownerId,
  owner: { id: r.ownerId, email: r.ownerEmail, displayName: r.ownerDisplayName },
  reason: r.reason,
  status: r.status,
  sharedCategoryIds: r.sharedCategoryIds,
  requestedAt: toKstIso(r.requestedAt),
  decidedAt: r.decidedAt && toKstIso(r.decidedAt),
  endedAt: r.endedAt && toKstIso(r.endedAt),
});

// 이메일·사유 원문은 로그에 남기지 않는다.
function logTransition(
  ctx: Ctx,
  userId: number,
  action: string,
  shareRequestId: number,
  from: ShareStatus | null,
  to: ShareStatus,
  extra: object = {},
): void {
  logger.info(
    { reqId: ctx.reqId, userId, action, shareRequestId, from, to, ...extra },
    'share transition',
  );
}

function mapCreateError(err: unknown): never {
  const e = err as { code?: string; constraint?: string };
  if (e.code === '23505' && e.constraint === 'share_requests_active_pair_uk') {
    throw new AppError('SHARE_REQUEST_DUPLICATE');
  }
  throw err;
}

export async function createShareRequest(
  userId: number,
  input: CreateInput,
  ctx: Ctx = {},
): Promise<ShareRequest> {
  const ownerId = await repo.findUserIdByEmail(pool, input.ownerEmail);
  if (ownerId === null) throw new AppError('USER_NOT_FOUND');
  if (ownerId === userId) throw new AppError('SHARE_REQUEST_SELF');
  let id: number;
  try {
    id = await repo.insertShareRequest(pool, userId, ownerId, input.reason, ctx.now ?? new Date());
  } catch (err) {
    return mapCreateError(err);
  }
  logTransition(ctx, userId, 'create', id, null, 'REQUESTED');
  return toShareRequest((await repo.findShareRequest(pool, id, userId))!);
}

export async function listShareRequests(userId: number, query: ListQuery): Promise<ShareRequest[]> {
  const rows = await repo.listShareRequests(pool, userId, query.role, query.status ?? null);
  return rows.map(toShareRequest);
}

// 존재·당사자·주체(404) -> 상태(409). 주체가 아니거나 당사자가 아니면 존재를 숨긴다(AQ-04).
async function loadAndCheck(
  db: Parameters<typeof repo.findShareRequest>[0],
  userId: number,
  id: number,
  action: ShareAction,
): Promise<{ row: repo.ShareRequestRow; next: ShareStatus }> {
  const row = await repo.findShareRequest(db, id, userId);
  if (!row) throw new AppError('SHARE_REQUEST_NOT_FOUND');
  const role: ShareActorRole | null =
    userId === row.requesterId ? 'requester' : userId === row.ownerId ? 'owner' : null;
  if (!role) throw new AppError('SHARE_REQUEST_NOT_FOUND');
  try {
    return { row, next: assertTransition(row.status, action, role) };
  } catch (err) {
    if (err instanceof ShareTransitionError) {
      throw new AppError(
        err.reason === 'ACTOR' ? 'SHARE_REQUEST_NOT_FOUND' : 'SHARE_REQUEST_ALREADY_PROCESSED',
      );
    }
    throw err;
  }
}

function lostRace(ctx: Ctx, userId: number, action: string, id: number): never {
  logger.warn(
    { reqId: ctx.reqId, userId, action, shareRequestId: id, outcome: 'RACE_LOST' },
    'share transition lost',
  );
  throw new AppError('SHARE_REQUEST_ALREADY_PROCESSED');
}

async function act(
  userId: number,
  id: number,
  action: 'reject' | 'cancel' | 'stop' | 'unsubscribe',
  ctx: Ctx,
): Promise<ShareRequest> {
  const { row, next } = await loadAndCheck(pool, userId, id, action);
  const setting = action === 'stop' || action === 'unsubscribe' ? 'ended' : 'decided';
  if (!(await repo.transition(pool, id, row.status, next, ctx.now ?? new Date(), setting))) {
    lostRace(ctx, userId, action, id);
  }
  logTransition(ctx, userId, action, id, row.status, next);
  return toShareRequest((await repo.findShareRequest(pool, id, userId))!);
}

export const rejectShareRequest = (userId: number, id: number, ctx: Ctx = {}) =>
  act(userId, id, 'reject', ctx);
export const cancelShareRequest = (userId: number, id: number, ctx: Ctx = {}) =>
  act(userId, id, 'cancel', ctx);
export const stopShareRequest = (userId: number, id: number, ctx: Ctx = {}) =>
  act(userId, id, 'stop', ctx);
export const unsubscribeShareRequest = (userId: number, id: number, ctx: Ctx = {}) =>
  act(userId, id, 'unsubscribe', ctx);

export async function approveShareRequest(
  userId: number,
  id: number,
  input: ApproveInput,
  ctx: Ctx = {},
): Promise<ShareRequest> {
  const ids = [...input.sharedCategoryIds].sort((a, b) => a - b);
  const result = await withTransaction(async (client) => {
    const { row, next } = await loadAndCheck(client, userId, id, 'approve');
    const owned = await repo.findOwnedCategoryIds(client, userId, ids);
    if (owned.length !== ids.length) throw new AppError('CATEGORY_NOT_FOUND');
    // UPDATE를 INSERT보다 먼저: 행 락으로 동시 취소와 직렬화되고, 패배 시 공유 행이 생기지 않는다.
    if (!(await repo.transition(client, id, row.status, next, ctx.now ?? new Date(), 'decided'))) {
      lostRace(ctx, userId, 'approve', id);
    }
    try {
      const n = await repo.insertSharedCategories(client, id, ids);
      if (n !== ids.length) throw new AppError('CATEGORY_NOT_FOUND');
    } catch (err) {
      // 검증 후 카테고리가 삭제된 경합 [가정]: 롤백되어 요청은 REQUESTED로 남는다.
      if ((err as { code?: string }).code === '23503') throw new AppError('CATEGORY_NOT_FOUND');
      throw err;
    }
    return { from: row.status, view: (await repo.findShareRequest(client, id, userId))! };
  });
  logTransition(ctx, userId, 'approve', id, result.from, 'APPROVED', {
    categoryCount: ids.length,
  });
  return toShareRequest(result.view);
}

// BR-24/40: 승인된 공유의 카테고리 집합 교체. 상태·decided_at 불변, 다음 조회부터 반영.
export async function changeSharedCategories(
  userId: number,
  id: number,
  input: ApproveInput,
  ctx: Ctx = {},
): Promise<ShareRequest> {
  const ids = [...input.sharedCategoryIds].sort((a, b) => a - b);
  const view = await withTransaction(async (client) => {
    await loadAndCheck(client, userId, id, 'change');
    const owned = await repo.findOwnedCategoryIds(client, userId, ids);
    if (owned.length !== ids.length) throw new AppError('CATEGORY_NOT_FOUND');
    if (!(await repo.lockApproved(client, id))) lostRace(ctx, userId, 'change', id);
    try {
      await repo.replaceSharedCategories(client, id, ids);
    } catch (err) {
      if ((err as { code?: string }).code === '23503') throw new AppError('CATEGORY_NOT_FOUND');
      throw err;
    }
    return (await repo.findShareRequest(client, id, userId))!;
  });
  logTransition(ctx, userId, 'change', id, 'APPROVED', 'APPROVED', { categoryCount: ids.length });
  return toShareRequest(view);
}
