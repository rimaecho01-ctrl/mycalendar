import { firstGrapheme } from '../lib/text.ts';
import styles from './CategoryIcon.module.css';

// 내 일정 전용. 이름은 이웃 텍스트가 전달하므로 장식이다.
export default function CategoryIcon({ name, size = 'sm' }: { name: string; size?: 'sm' | 'md' }) {
  return (
    <span className={styles.icon} data-size={size} aria-hidden="true">
      {firstGrapheme(name)}
    </span>
  );
}
