import { NavLink, Outlet, useMatch } from 'react-router';
import PageHeader from '../../components/PageHeader.tsx';
import { ROUTES } from '../../routes.ts';
import ShareRequestModal from './ShareRequestModal.tsx';
import { useShareRequestModal } from './useShareRequestModal.ts';
import styles from './SharesPage.module.css';

// 탭은 role="tab" 이 아닌 라우트 링크(aria-current)다. 공유 요청 모달(?share=new)의 호스트이기도 하다.
export default function SharesPage() {
  const modal = useShareRequestModal();
  const onSent = useMatch(ROUTES.sharesSent) !== null;
  return (
    <section>
      <PageHeader
        title="공유"
        actions={
          onSent ? (
            <button type="button" className={styles.newRequest} onClick={modal.open}>
              + 공유 요청
            </button>
          ) : undefined
        }
      />
      <nav aria-label="공유 하위 메뉴" className={styles.tabs}>
        <NavLink to={ROUTES.sharesReceived}>받은 요청</NavLink>
        <NavLink to={ROUTES.sharesSent}>보낸 요청</NavLink>
        <NavLink to={ROUTES.sharesManage}>공유 관리</NavLink>
      </nav>
      <Outlet />
      {modal.isOpen && <ShareRequestModal onClose={modal.close} />}
    </section>
  );
}
