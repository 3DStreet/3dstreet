import PropTypes from 'prop-types';
import styles from './LoadOnOpen.module.scss';

/** An empty area with a sheen sweeping across it: content on its way. */
export const Sheen = ({ className = '' }) => (
  <div className={`${styles.sheen} ${className}`} aria-hidden="true" />
);
Sheen.propTypes = { className: PropTypes.string };

/** Stands in for the scene cards while the list loads. */
export const SceneCardsSkeleton = () => (
  <div className={styles.cards} role="status" aria-busy="true">
    {Array.from({ length: 12 }, (_, index) => (
      <Sheen key={index} className={styles.card} />
    ))}
  </div>
);
