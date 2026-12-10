import { Link, Outlet } from 'react-router';
import ScheduleModalHost from '../features/schedules/ScheduleModalHost.tsx';
import { useScheduleModal } from '../features/schedules/schedule-modal-route.ts';
import { usePendingShareCount } from '../features/shares/usePendingShareCount.ts';
import { ROUTES } from '../routes.ts';
import { IconPlus } from './icons.tsx';
import ShellNav from './ShellNav.tsx';
import { ToastProvider } from './ToastProvider.tsx';
import UserMenu from './UserMenu.tsx';
import styles from './AppShell.module.css';

// 헤더·내비·본문 틀(SCR-03). 토스트 Provider 를 함께 제공한다.
export default function AppShell() {
  return (
    <ToastProvider>
      <ShellInner />
    </ToastProvider>
  );
}

function ShellInner() {
  const modal = useScheduleModal();
  const shareCount = usePendingShareCount();
  const onRegister = () => modal.openCreate();

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <Link to={ROUTES.start} className={styles.logo}>
          MyCalendar
        </Link>
        <button type="button" className={styles.register} onClick={onRegister}>
          + 일정 등록
        </button>
        <UserMenu />
      </header>
      <div className={styles.navArea}>
        <ShellNav shareCount={shareCount} />
      </div>
      <main className={styles.main}>
        <Outlet />
      </main>
      <button type="button" className={styles.fab} aria-label="일정 등록" onClick={onRegister}>
        <IconPlus size={24} />
      </button>
      <ScheduleModalHost />
    </div>
  );
}
