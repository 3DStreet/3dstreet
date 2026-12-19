/* global AFRAME */
import {
  faChevronLeft,
  faChevronRight,
  faPlay,
  faRotateRight
} from '@fortawesome/free-solid-svg-icons';
import { FormattedMessage, useIntl } from 'react-intl';
import useStore from '@/store';
import { AwesomeIcon } from '../AwesomeIcon';
import { Button } from '../Button';
import styles from './ShotTourBar.module.scss';

const system = (name) => AFRAME.scenes[0].systems[name];

/**
 * Viewer bar while a scene's shots play (shot-player.js, #2230): the current
 * shot, previous / next, Resume after the visitor has taken the camera, and
 * Replay at the end.
 */
export const ShotTourBar = () => {
  const intl = useIntl();
  const tour = useStore((s) => s.shotTour);
  if (!tour) return null;
  const { status, index, count, name } = tour;
  const previous = intl.formatMessage({
    id: 'shotTour.previous',
    defaultMessage: 'Previous shot'
  });
  const next = intl.formatMessage({
    id: 'shotTour.next',
    defaultMessage: 'Next shot'
  });
  const goTo = (i) => system('shot-player').goTo(i);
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
        onClick={() => goTo(index - 1)}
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
      <Button
        variant="toolbtn"
        disabled={index === count - 1}
        onClick={() => goTo(index + 1)}
        aria-label={next}
        title={next}
        leadingIcon={<AwesomeIcon icon={faChevronRight} size={14} />}
      />
      {status === 'stopped' && (
        <Button
          variant="toolbtn"
          onClick={() => {
            system('play-mode').resume();
            goTo(index);
          }}
          leadingIcon={<AwesomeIcon icon={faPlay} size={14} />}
        >
          <FormattedMessage
            id="shotTour.resume"
            defaultMessage="Resume shots"
          />
        </Button>
      )}
      {status === 'ended' && (
        <Button
          variant="toolbtn"
          onClick={() => system('play-mode').reset()}
          leadingIcon={<AwesomeIcon icon={faRotateRight} size={14} />}
        >
          <FormattedMessage id="shotTour.replay" defaultMessage="Replay" />
        </Button>
      )}
    </div>
  );
};
