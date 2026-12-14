/**
 * A usage tile on the team's Settings page (seats, library storage, AI
 * tokens): a label, the figure, and a bar of how much is used, amber when
 * nearly all of it is.
 */
import styles from './TeamSection.module.scss';

const NEARLY_FULL = 0.9;

export function UsageTile({ label, value, detail, used, total }) {
  const share = total > 0 ? Math.min(1, Math.max(0, used / total)) : null;
  return (
    <div className={styles.tile}>
      <span className={styles.tileLabel}>{label}</span>
      <span className={styles.tileValue}>{value}</span>
      {share !== null && (
        <span className={styles.bar} aria-hidden>
          <span
            className={
              share >= NEARLY_FULL ? styles.barFullish : styles.barFill
            }
            style={{ width: `${Math.round(share * 100)}%` }}
          />
        </span>
      )}
      {detail && <span className={styles.tileDetail}>{detail}</span>}
    </div>
  );
}
