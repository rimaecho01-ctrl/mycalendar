import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import { ROUTES } from '../routes.ts';
import { IconCalendar, IconList, IconShare, IconTag } from './icons.tsx';
import styles from './ShellNav.module.css';

interface NavItem {
  to: string;
  label: string;
  icon: (p?: { size?: number }) => ReactNode;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: ROUTES.calendar, label: '캘린더', icon: IconCalendar },
  { to: ROUTES.schedules, label: '일정 목록', icon: IconList },
  { to: ROUTES.categories, label: '카테고리', icon: IconTag },
  { to: ROUTES.shares, label: '공유', icon: IconShare },
];

// 표시 형식일 뿐 판정이 아니다.
export function formatBadgeCount(count: number): string | null {
  if (!Number.isInteger(count) || count <= 0) return null;
  return count >= 100 ? '99+' : String(count);
}

// 한 세트의 DOM 을 CSS 가 하단 탭·72px 막대·220px 사이드로 바꾼다.
export default function ShellNav({ shareCount }: { shareCount: number }) {
  const badge = formatBadgeCount(shareCount);
  return (
    <nav aria-label="주 메뉴" className={styles.nav}>
      <ul className={styles.list}>
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <li key={to}>
            <NavLink
              to={to}
              className={({ isActive }) =>
                isActive ? `${styles.link} ${styles.active}` : styles.link
              }
            >
              <Icon />
              <span className={styles.label}>{label}</span>
              {to === ROUTES.shares && badge !== null && (
                <span className={styles.badge}>{badge}</span>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
