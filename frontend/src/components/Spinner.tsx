import styles from './Spinner.module.css';

export default function Spinner() {
  return <span className={styles.ring} aria-hidden="true" />;
}
