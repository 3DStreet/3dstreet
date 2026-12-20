/* global AFRAME */
import { useEffect } from 'react';
import {
  faCarSide,
  faChevronLeft,
  faChevronRight,
  faHelicopter,
  faRotateRight
} from '@fortawesome/free-solid-svg-icons';
import { FormattedMessage, useIntl } from 'react-intl';
import useStore from '@/store';
import { AwesomeIcon } from '../AwesomeIcon';
import { Button } from '../Button';
import styles from './ShotTourBar.module.scss';

const player = () => AFRAME.scenes[0].systems['shot-player'];

// What presentation remotes send. The arrow keys move the camera.
function usePresenterKeys(isActive) {
  useEffect(() => {
    if (!isActive) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== 'PageDown' && event.key !== 'PageUp') return;
      if (event.repeat || useStore.getState().modal) return;
      if (event.target.closest?.('input, textarea, select')) return;
      event.preventDefault();
      if (event.key === 'PageDown') player().next();
      else player().previous();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isActive]);
}

/**
 * Viewer bar while a scene shows its shots (shot-player.js, docs/shots.md): the
 * current shot, previous and Next. The last shot has Start over, and Drive or
 * Fly if that is what follows.
 */
export const ShotTourBar = () => {
  const intl = useIntl();
  const tour = useStore((s) => s.shotTour);
  usePresenterKeys(!!tour);
  if (!tour) return null;
  const { index, count, name, ending } = tour;
  const isLast = index === count - 1;
  const previous = intl.formatMessage({
    id: 'shotTour.previous',
    defaultMessage: 'Previous shot'
  });
  const startOver = intl.formatMessage({
    id: 'shotTour.startOver',
    defaultMessage: 'Start over'
  });
  const step = isLast ? ending : 'next';
  const forward = {
    next: {
      icon: faChevronRight,
      label: <FormattedMessage id="shotTour.next" defaultMessage="Next" />
    },
    drive: {
      icon: faCarSide,
      label: <FormattedMessage id="shotTour.drive" defaultMessage="Drive" />
    },
    fly: {
      icon: faHelicopter,
      label: <FormattedMessage id="shotTour.fly" defaultMessage="Fly" />
    }
  }[step];
  return (
    <div
      className={`clickable ${styles.bar}`}
      role="group"
      aria-label={intl.formatMessage({
        id: 'shots.title',
        defaultMessage: 'Shots'
      })}
    >
      <Button
        variant="toolbtn"
        disabled={index === 0}
        onClick={() => player().previous()}
        aria-label={previous}
        title={previous}
        leadingIcon={<AwesomeIcon icon={faChevronLeft} size={14} />}
      />
      <div className={styles.caption} aria-live="polite">
        <span className={styles.name}>{name}</span>
        <span className={styles.position}>
          <FormattedMessage
            id="shotTour.position"
            defaultMessage="{index} of {count}"
            values={{ index: index + 1, count }}
          />
        </span>
      </div>
      {isLast && (
        <Button
          variant="toolbtn"
          onClick={() => player().goTo(0)}
          aria-label={startOver}
          title={startOver}
          leadingIcon={<AwesomeIcon icon={faRotateRight} size={14} />}
        >
          <span className={forward ? styles.wideOnly : undefined}>
            {startOver}
          </span>
        </Button>
      )}
      {forward && (
        <Button
          variant="toolbtn"
          onClick={() => player().next()}
          leadingIcon={<AwesomeIcon icon={forward.icon} size={14} />}
        >
          {forward.label}
        </Button>
      )}
    </div>
  );
};
