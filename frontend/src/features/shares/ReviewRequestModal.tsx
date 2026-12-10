import { useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Id, ShareRequest } from '../../api/types.ts';
import ConfirmDialog from '../../components/ConfirmDialog.tsx';
import ErrorBanner from '../../components/ErrorBanner.tsx';
import FormErrorBanner from '../../components/FormErrorBanner.tsx';
import Modal from '../../components/Modal.tsx';
import Skeleton from '../../components/Skeleton.tsx';
import SubmitButton from '../../components/SubmitButton.tsx';
import { useToast } from '../../components/useToast.ts';
import { logger } from '../../lib/logger.ts';
import { CATEGORIES_KEY, invalidateKeys, useCategories } from '../categories/categories-query.ts';
import actions from '../schedules/ScheduleActions.module.css';
import { peerLabel, requestedAtText } from './share-display.ts';
import { SHARE_MESSAGES, mapActionError } from './share-errors.ts';
import { useApproveShareRequest, useRejectShareRequest } from './share-mutations.ts';
import { SHARE_INVALIDATION_KEYS, logShareError } from './shares-query.ts';
import styles from './ReviewRequestModal.module.css';

const FORM_ID = 'share-review-form';
const NEED_CATEGORY = '공유할 카테고리를 1개 이상 선택해 주세요.';

// SCR-13 검토 모달. 승인은 선택한 카테고리 id 를 보낸다(BR-23).
export default function ReviewRequestModal({
  request,
  onClose,
}: {
  request: ShareRequest;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const toast = useToast();
  const approve = useApproveShareRequest();
  const reject = useRejectShareRequest();
  const categoriesQuery = useCategories();
  const errorId = useId();
  const pendingRef = useRef(false);
  const [chosen, setChosen] = useState<ReadonlySet<Id>>(new Set());
  const [banner, setBanner] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [rejecting, setRejecting] = useState(false);

  const categories = categoriesQuery.data;
  // 카테고리 순서대로, 새 목록에 있는 id 만 보낸다.
  const sharedCategoryIds = (categories ?? []).filter((c) => chosen.has(c.id)).map((c) => c.id);
  const none = categories !== undefined && sharedCategoryIds.length === 0;
  const name = request.requester.displayName;

  const toggle = (id: Id, on: boolean) =>
    setChosen((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const guardedClose = () => {
    if (!pendingRef.current) onClose();
  };

  // 409·404 는 목록이 낡았다는 뜻이라 새로고침하고 닫는다.
  const closeStale = (message: string) => {
    void invalidateKeys(client, SHARE_INVALIDATION_KEYS);
    toast.show(message);
    onClose();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pendingRef.current || sharedCategoryIds.length === 0) return;
    pendingRef.current = true;
    setPending(true);
    setBanner(null);
    try {
      await approve.mutateAsync({ id: request.id, sharedCategoryIds });
      logger.debug('공유 승인');
      toast.show(SHARE_MESSAGES.approvedOf(name));
      onClose();
    } catch (error) {
      logShareError('공유 승인 실패', error);
      const outcome = mapActionError(error, 'decide');
      if (outcome.kind === 'processed' || outcome.kind === 'notFound') closeStale(outcome.message);
      else if (outcome.kind === 'categoryMissing') {
        void invalidateKeys(client, [CATEGORIES_KEY]);
        setBanner(SHARE_MESSAGES.categoryMissing);
      } else setBanner(SHARE_MESSAGES.actionFailed);
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  };

  const confirmReject = async () => {
    try {
      await reject.mutateAsync(request.id);
    } catch (error) {
      logShareError('공유 거절 실패', error);
      const outcome = mapActionError(error, 'decide');
      if (outcome.kind === 'processed' || outcome.kind === 'notFound') {
        closeStale(outcome.message);
        return;
      }
      throw error; // ConfirmDialog 가 실패 문구를 보이고 유지한다.
    }
    logger.debug('공유 거절');
    toast.show(SHARE_MESSAGES.rejected);
    onClose();
  };

  return (
    <>
      <Modal
        title="공유 요청 검토"
        onClose={guardedClose}
        footer={
          <div className={actions.actions}>
            <button
              type="button"
              className={actions.secondary}
              disabled={pending}
              onClick={() => setRejecting(true)}
            >
              거절
            </button>
            <div className={actions.grow}>
              <SubmitButton
                pending={pending}
                disabled={none || categories === undefined}
                form={FORM_ID}
              >
                승인
              </SubmitButton>
            </div>
          </div>
        }
      >
        {banner && <FormErrorBanner message={banner} />}
        <p className={styles.who}>{peerLabel(request.requester)}</p>
        <p className={styles.time}>{requestedAtText(request)}</p>
        <h3 className={styles.heading}>요청 사유</h3>
        <p className={styles.reason}>{request.reason}</p>
        <form id={FORM_ID} noValidate onSubmit={(e) => void submit(e)}>
          <fieldset className={styles.group} aria-describedby={none ? errorId : undefined}>
            <legend className={styles.legend}>공유할 카테고리 선택</legend>
            {categories === undefined &&
              (categoriesQuery.isError ? (
                <ErrorBanner
                  onRetry={() => void categoriesQuery.refetch()}
                  retrying={categoriesQuery.isFetching}
                />
              ) : (
                <Skeleton rows={2} />
              ))}
            {categories?.map((c) => (
              <label key={c.id} className={styles.check}>
                <input
                  type="checkbox"
                  checked={chosen.has(c.id)}
                  onChange={(e) => toggle(c.id, e.target.checked)}
                />
                <span>{c.name}</span>
              </label>
            ))}
          </fieldset>
          <p className={styles.notice}>
            선택한 카테고리 일정의 제목·설명·기간·반복·완료 여부가 읽기 전용으로 모두 공개됩니다.
          </p>
          {none && (
            <p id={errorId} className={styles.error}>
              {NEED_CATEGORY}
            </p>
          )}
        </form>
      </Modal>
      {rejecting && (
        <ConfirmDialog
          title="요청을 거절할까요?"
          message={`${name}님의 요청이 거절되고 다시 열 수 없습니다. 상대가 새로 요청해야 합니다.`}
          confirmLabel="거절"
          onConfirm={confirmReject}
          onCancel={() => setRejecting(false)}
        />
      )}
    </>
  );
}
