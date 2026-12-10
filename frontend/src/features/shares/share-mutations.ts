import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { QueryKey } from '@tanstack/react-query';
import {
  approveShareRequest,
  cancelShareRequest,
  createShareRequest,
  rejectShareRequest,
  stopShareRequest,
  unsubscribeShareRequest,
} from '../../api/share-requests.ts';
import type { CreateShareRequestInput, Id } from '../../api/types.ts';
import { invalidateKeys } from '../categories/categories-query.ts';
import { SHARE_ACCESS_INVALIDATION_KEYS, SHARE_INVALIDATION_KEYS } from './shares-query.ts';

// 성공하면 관련 쿼리를 무효화한다(기다리지 않음). 409·404 는 호출 쪽이 SHARE_INVALIDATION_KEYS 로 새로고침한다.
function useShareMutation<V>(
  fn: (v: V) => ReturnType<typeof cancelShareRequest>,
  keys: readonly QueryKey[],
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    retry: false,
    onSuccess: () => void invalidateKeys(client, keys),
  });
}

export const useSendShareRequest = () =>
  useShareMutation(
    (input: CreateShareRequestInput) => createShareRequest(input),
    SHARE_INVALIDATION_KEYS,
  );
export const useCancelShareRequest = () =>
  useShareMutation((id: Id) => cancelShareRequest(id), SHARE_INVALIDATION_KEYS);
export const useApproveShareRequest = () =>
  useShareMutation(
    ({ id, sharedCategoryIds }: { id: Id; sharedCategoryIds: Id[] }) =>
      approveShareRequest(id, { sharedCategoryIds }),
    SHARE_ACCESS_INVALIDATION_KEYS,
  );
export const useRejectShareRequest = () =>
  useShareMutation((id: Id) => rejectShareRequest(id), SHARE_INVALIDATION_KEYS);
export const useStopShareRequest = () =>
  useShareMutation((id: Id) => stopShareRequest(id), SHARE_ACCESS_INVALIDATION_KEYS);
export const useUnsubscribeShareRequest = () =>
  useShareMutation((id: Id) => unsubscribeShareRequest(id), SHARE_ACCESS_INVALIDATION_KEYS);
