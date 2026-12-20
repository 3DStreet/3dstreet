import { useContext, useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { FormattedMessage, useIntl } from 'react-intl';
import { faFilm, faFlag } from '@fortawesome/free-solid-svg-icons';
import useStore from '@/store';
import { resolveEnding } from '@/tested/story-model.js';
import { AuthContext } from '@/editor/contexts';
import { useEnding, useEndingOptions } from '@/editor/hooks';
import { assetsService } from '@shared/assets';
import {
  ENDING_ROW_ID,
  activateShot,
  isViewOnShot,
  setPlaySettings,
  updateShotToCurrentView
} from '@/editor/lib/shots/shotActions.js';
import { findShotCaptures } from '@/editor/lib/shots/shotCaptures.js';
import { AwesomeIcon } from '../AwesomeIcon';
import { Button } from '../Button';
import { act, endingMessages, storyMessages } from './storyUi.js';
import styles from './Story.module.scss';

const VIEW_POLL_MS = 300;

// Polled: every camera move changes the answer, and it costs one comparison
// while a shot is selected.
function useIsViewOnShot(shot) {
  const [isOnShot, setIsOnShot] = useState(false);
  useEffect(() => {
    const check = () => setIsOnShot(isViewOnShot(shot));
    check();
    const timer = setInterval(check, VIEW_POLL_MS);
    return () => clearInterval(timer);
  }, [shot]);
  return isOnShot;
}

// Looked up, never read from the scene (docs/shots.md).
function useCaptures(shotId) {
  const { currentUser } = useContext(AuthContext) || {};
  const sceneId = useStore((s) => s.sceneId);
  const [captures, setCaptures] = useState([]);
  useEffect(() => {
    let current = true;
    const load = () =>
      findShotCaptures(shotId, currentUser, sceneId)
        .then((found) => current && setCaptures(found))
        .catch((error) =>
          console.error('could not look up shot captures:', error)
        );
    setCaptures([]);
    load();
    // Snapshots are saved by this page, renders by the server.
    const { events } = assetsService;
    events.addEventListener('assetAdded', load);
    events.addEventListener('assetDeleted', load);
    window.addEventListener('assets:refresh', load);
    return () => {
      current = false;
      events.removeEventListener('assetAdded', load);
      events.removeEventListener('assetDeleted', load);
      window.removeEventListener('assets:refresh', load);
    };
  }, [shotId, currentUser, sceneId]);
  return captures;
}

const Captures = ({ shotId }) => {
  const intl = useIntl();
  const captures = useCaptures(shotId);
  if (!captures.length) return null;
  return (
    <>
      <h3 className={styles.sectionTitle}>
        <FormattedMessage id="story.captures" defaultMessage="Captures" />
      </h3>
      <div className={styles.captures}>
        {captures.map(({ owner, assetId, label, thumbnailUrl, createdAt }) => (
          <button
            key={`${owner}/${assetId}`}
            type="button"
            title={[label, createdAt && intl.formatDate(createdAt)]
              .filter(Boolean)
              .join(' · ')}
            onClick={() => {
              // Opens the asset's details (AssetDeepLinkModal).
              window.location.hash = `asset:${encodeURIComponent(owner)}/${assetId}`;
            }}
          >
            <img src={thumbnailUrl} alt={label} loading="lazy" />
          </button>
        ))}
      </div>
    </>
  );
};
Captures.propTypes = { shotId: PropTypes.string.isRequired };

const ShotProperties = ({ shot, isFirst }) => {
  const image = useStore((s) => s.shotImages[shot.id]);
  const isOnShot = useIsViewOnShot(shot);
  return (
    <div className={styles.properties}>
      <h2 className={styles.title}>
        <AwesomeIcon icon={faFilm} size={14} />
        <span className={styles.name}>{shot.name}</span>
      </h2>
      <div className={styles.preview}>
        {image && <img src={image} alt="" />}
      </div>
      {isFirst && (
        <p className={styles.hint}>
          <FormattedMessage {...storyMessages.opensHere} />
        </p>
      )}
      <div className={styles.buttons}>
        <Button
          variant="toolbtn"
          disabled={isOnShot}
          onClick={() => act('update', () => updateShotToCurrentView(shot.id))}
        >
          <FormattedMessage {...storyMessages.update} />
        </Button>
        <Button
          variant="toolbtn"
          disabled={isOnShot}
          onClick={() => act('activate', () => activateShot(shot.id))}
        >
          <FormattedMessage id="story.go" defaultMessage="Go" />
        </Button>
      </div>
      <Captures shotId={shot.id} />
    </div>
  );
};
ShotProperties.propTypes = {
  shot: PropTypes.object.isRequired,
  isFirst: PropTypes.bool.isRequired
};

const EndingProperties = () => {
  const intl = useIntl();
  const story = useStore((s) => s.story);
  const ending = useEnding() || 'explore';
  const options = useEndingOptions();
  // A saved ending the scene no longer supports counts as none.
  const picked = options.includes(story.ending) ? story.ending : '';
  const automatic = resolveEnding('', {
    drive: options.includes('drive'),
    fly: options.includes('fly')
  });
  // Start would go straight to a vehicle, which always waits for a press.
  const canAutoStart = story.shots.length > 1 || ending === 'explore';
  const set = (event, changes) => {
    act('play_settings', () => setPlaySettings(changes));
    // A focused input keeps the keys that move the camera.
    event.target.blur();
  };
  return (
    <div className={styles.properties}>
      <h2 className={styles.title}>
        <AwesomeIcon icon={faFlag} size={14} />
        <FormattedMessage {...storyMessages.afterLastShot} />
      </h2>
      <select
        className={styles.select}
        value={picked}
        aria-label={intl.formatMessage(storyMessages.afterLastShot)}
        onChange={(event) => set(event, { ending: event.target.value })}
      >
        <option value="">
          {intl.formatMessage(
            {
              id: 'story.automatic',
              defaultMessage: 'Automatic: {ending}'
            },
            {
              ending: intl.formatMessage(endingMessages[automatic])
            }
          )}
        </option>
        {options.map((option) => (
          <option key={option} value={option}>
            {intl.formatMessage(endingMessages[option])}
          </option>
        ))}
      </select>
      {canAutoStart && (
        <label className={styles.checkbox}>
          <input
            type="checkbox"
            checked={story.autoStart}
            onChange={(event) =>
              set(event, { autoStart: event.target.checked })
            }
          />
          <FormattedMessage
            id="story.autoStart"
            defaultMessage="Start automatically"
          />
        </label>
      )}
      <label className={styles.checkbox}>
        <input
          type="checkbox"
          checked={story.freeLook}
          onChange={(event) => set(event, { freeLook: event.target.checked })}
        />
        <FormattedMessage
          id="story.freeLook"
          defaultMessage="Visitors can move the camera"
        />
      </label>
    </div>
  );
};

/** The right panel while a row of the Story tab is selected (#2230). */
export const StoryProperties = () => {
  const shots = useStore((s) => s.story.shots);
  const activeShotId = useStore((s) => s.activeShotId);
  if (activeShotId === ENDING_ROW_ID) return <EndingProperties />;
  const index = shots.findIndex((s) => s.id === activeShotId);
  if (index === -1) return null;
  return (
    <ShotProperties
      key={activeShotId}
      shot={shots[index]}
      isFirst={index === 0}
    />
  );
};
