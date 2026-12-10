import { countGraphemes } from '../lib/text.ts';
import styles from './CharCounter.module.css';

// value 는 원문 그대로 센다(trim 없음).
export default function CharCounter({ value, max }: { value: string; max: number }) {
  const count = countGraphemes(value);
  return (
    <span className={styles.counter} data-over={count > max ? 'true' : undefined}>
      {`${count}/${max}`}
    </span>
  );
}
