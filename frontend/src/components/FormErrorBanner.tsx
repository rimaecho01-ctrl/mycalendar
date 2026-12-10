import styles from './FormErrorBanner.module.css';

export default function FormErrorBanner({ message }: { message: string }) {
  return (
    <div className={styles.banner} role="alert">
      {message}
    </div>
  );
}
