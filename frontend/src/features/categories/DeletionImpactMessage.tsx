import { NO_IMPACT_MESSAGE, SHARE_IMPACT_HEADING } from './deletion-impact.ts';
import type { DeletionImpactView } from './deletion-impact.ts';
import styles from './DeletionImpactMessage.module.css';

export default function DeletionImpactMessage({ view }: { view: DeletionImpactView }) {
  const normal = view.sharing.filter((l) => l.tone === 'normal');
  const warning = view.sharing.filter((l) => l.tone === 'warning');
  return (
    <div className={styles.impact}>
      {view.isEmpty && <p className={styles.plain}>{NO_IMPACT_MESSAGE}</p>}
      {view.moved && (
        <ul className={styles.list}>
          <li>{view.moved}</li>
        </ul>
      )}
      {view.sharing.length > 0 && (
        <>
          <h3 className={styles.heading}>{SHARE_IMPACT_HEADING}</h3>
          {normal.length > 0 && (
            <ul className={styles.list}>
              {normal.map((l) => (
                <li key={l.key}>{l.text}</li>
              ))}
            </ul>
          )}
          {warning.length > 0 && (
            <ul className={styles.warning} data-tone="warning">
              {warning.map((l) => (
                <li key={l.key}>{l.text}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
