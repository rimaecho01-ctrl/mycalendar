import { useQueryClient } from '@tanstack/react-query';
import type { ShareRequest } from '../../api/types.ts';
import ConfirmDialog from '../../components/ConfirmDialog.tsx';
import { useToast } from '../../components/useToast.ts';
import { logger } from '../../lib/logger.ts';
import { invalidateKeys } from '../categories/categories-query.ts';
import { SHARE_MESSAGES, mapActionError } from './share-errors.ts';
import { useStopShareRequest, useUnsubscribeShareRequest } from './share-mutations.ts';
import { SHARE_INVALIDATION_KEYS, logShareError } from './shares-query.ts';

interface Props {
  request: ShareRequest;
  kind: 'stop' | 'unsubscribe';
  onClose: () => void;
}

// D-05. 실패하면 다이얼로그를 유지한다. 이미 끝난 공유(409·404)는 새로고침하고 닫는다.
export default function EndShareDialog({ request, kind, onClose }: Props) {
  const client = useQueryClient();
  const toast = useToast();
  const stop = useStopShareRequest();
  const unsubscribe = useUnsubscribeShareRequest();
  const isStop = kind === 'stop';
  const name = (isStop ? request.requester : request.owner).displayName;

  const confirm = async () => {
    try {
      await (isStop ? stop : unsubscribe).mutateAsync(request.id);
    } catch (error) {
      logShareError(isStop ? '공유 중지 실패' : '구독 해지 실패', error);
      const outcome = mapActionError(error, 'end');
      if (outcome.kind !== 'processed' && outcome.kind !== 'notFound') throw error;
      void invalidateKeys(client, SHARE_INVALIDATION_KEYS);
      toast.show(outcome.message);
      onClose();
      return;
    }
    logger.debug(isStop ? '공유 중지' : '구독 해지');
    toast.show(isStop ? SHARE_MESSAGES.stopped : SHARE_MESSAGES.unsubscribed);
    onClose();
  };

  return (
    <ConfirmDialog
      title={isStop ? `${name}님과의 공유를 중지할까요?` : `${name}님의 일정 구독을 해지할까요?`}
      message={
        isStop
          ? `${name}님은 더 이상 내 일정을 볼 수 없습니다. 중지한 공유는 다시 열 수 없고, 상대가 새로 요청해야 합니다.`
          : `${name}님의 일정이 내 목록과 캘린더에서 사라집니다. 다시 보려면 새로 요청해야 합니다.`
      }
      confirmLabel={isStop ? '공유 중지' : '구독 해지'}
      onConfirm={confirm}
      onCancel={onClose}
    />
  );
}
