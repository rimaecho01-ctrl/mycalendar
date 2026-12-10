import { useLocation, useNavigate, useSearchParams } from 'react-router';

// SCR-12 모달은 ?share=new. schedule-modal-route 와 같은 규칙(열 때 push, 닫을 때 fromModal 이면 뒤로) [가정].
export function useShareRequestModal() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const fromModal = (location.state as { fromModal?: boolean } | null)?.fromModal === true;

  const searchWith = (share: boolean) => {
    const next = new URLSearchParams(params);
    if (share) next.set('share', 'new');
    else next.delete('share');
    const text = next.toString();
    return text ? `?${text}` : '';
  };

  return {
    isOpen: params.get('share') === 'new',
    open: () => void navigate({ search: searchWith(true) }, { state: { fromModal: true } }),
    close: () => {
      if (fromModal) void navigate(-1);
      else void navigate({ search: searchWith(false) }, { replace: true });
    },
  };
}
