import { ownerColorStyle } from '../lib/owner-color.ts';
import styles from './OwnerChip.module.css';

export default function OwnerChip({ ownerId, label }: { ownerId: number; label: string }) {
  return (
    <span className={styles.chip} style={ownerColorStyle(ownerId)}>
      <span className={styles.dot} aria-hidden="true" />
      {label}
    </span>
  );
}
