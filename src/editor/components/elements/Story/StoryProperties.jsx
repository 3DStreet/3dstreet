import { useContext, useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { FormattedMessage, useIntl } from 'react-intl';
import { Tooltip } from 'radix-ui';
import useStore from '@/store';
import { AuthContext } from '@/editor/contexts';
import { assetsService } from '@shared/assets';
import {
  activateShot,
  copyShot,
  deleteShot,
  editShot,
  isViewOnShot,
  updateShotToCurrentView
} from '@/editor/lib/shots/shotActions.js';
import { findShotCaptures } from '@/editor/lib/shots/shotCaptures.js';
import { editShortcuts } from '@/editor/lib/editShortcuts';
import { commonMessages } from '@/editor/i18n/commonMessages';
import {
  ArrowsPointingInwardIcon,
  Copy32Icon,
  Edit24Icon,
  TrashIcon
} from '@shared/icons';
import { Button } from '../Button';
import { ActionTooltip, IconButton } from '../EntityActionButtons';
import InlineEditInput from '../InlineEditInput';
import { act, storyMessages } from './storyUi.js';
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

// A film frame with the shot's number in it, as in the Story list.
const ShotNumberIcon = ({ number }) => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden>
    <rect
      x="2.5"
      y="3.5"
      width="19"
      height="17"
      rx="2"
      stroke="currentColor"
      strokeWidth="1.5"
    />
    {[6.5, 10.5, 14.5].map((y) => (
      <g key={y} fill="currentColor">
        <rect x="4" y={y} width="1.5" height="2" rx="0.5" />
        <rect x="18.5" y={y} width="1.5" height="2" rx="0.5" />
      </g>
    ))}
    <text
      x="12"
      y="12.5"
      textAnchor="middle"
      dominantBaseline="central"
      fill="currentColor"
      fontSize={number > 9 ? 8 : 10}
      fontWeight="600"
    >
      {number}
    </text>
  </svg>
);
ShotNumberIcon.propTypes = { number: PropTypes.number.isRequired };

// The entity properties header (Sidebar.jsx), for a shot: click the name to
// rename it; Focus, Duplicate and Delete as icon buttons.
const ShotHeader = ({ shot, number, isOnShot }) => {
  const intl = useIntl();
  const [isRenaming, setIsRenaming] = useState(false);
  const rename = (value) => {
    const name = value.trim();
    if (name && name !== shot.name) {
      act('rename', () => editShot(shot.id, { name }));
    }
  };
  return (
    <div id="layers-title">
      <div className="layersBlock">
        <span className="entityPrint editable">
          <span className="entityIcons">
            <ShotNumberIcon number={number} />
          </span>
          {isRenaming ? (
            <InlineEditInput
              className="entityNameInput"
              defaultValue={shot.name}
              onCommit={rename}
              onClose={() => setIsRenaming(false)}
            />
          ) : (
            <>
              <span className="entityName" onClick={() => setIsRenaming(true)}>
                &nbsp;{shot.name}
              </span>
              <button
                type="button"
                className="entityRenameButton"
                title={intl.formatMessage(commonMessages.rename)}
                aria-label={intl.formatMessage(commonMessages.rename)}
                onClick={() => setIsRenaming(true)}
              >
                <Edit24Icon />
              </button>
            </>
          )}
        </span>
      </div>
      <Tooltip.Provider>
        <div className="segment-actions entity-action-buttons">
          <ActionTooltip label={intl.formatMessage(commonMessages.focus)}>
            <IconButton
              disabled={isOnShot}
              onClick={() => act('activate', () => activateShot(shot.id))}
            >
              <ArrowsPointingInwardIcon />
            </IconButton>
          </ActionTooltip>
          <ActionTooltip label={intl.formatMessage(commonMessages.duplicate)}>
            <IconButton
              onClick={() => act('duplicate', () => copyShot(shot.id))}
            >
              <Copy32Icon />
            </IconButton>
          </ActionTooltip>
          <ActionTooltip
            label={intl.formatMessage(commonMessages.delete)}
            kbd={editShortcuts.delete}
          >
            <IconButton
              onClick={() => act('delete', () => deleteShot(shot.id))}
            >
              <TrashIcon />
            </IconButton>
          </ActionTooltip>
        </div>
      </Tooltip.Provider>
    </div>
  );
};
ShotHeader.propTypes = {
  shot: PropTypes.object.isRequired,
  number: PropTypes.number.isRequired,
  isOnShot: PropTypes.bool.isRequired
};

const ShotProperties = ({ shot, index }) => {
  const image = useStore((s) => s.shotImages[shot.id]);
  const isOnShot = useIsViewOnShot(shot);
  return (
    <div className="properties-panel">
      <ShotHeader shot={shot} number={index + 1} isOnShot={isOnShot} />
      <div className={styles.properties}>
        <div className={styles.preview}>
          {image && <img src={image} alt="" />}
        </div>
        {index === 0 && (
          <p className={styles.hint}>
            <FormattedMessage {...storyMessages.opensHere} />
          </p>
        )}
        <div className={styles.buttons}>
          <Button
            variant="toolbtn"
            disabled={isOnShot}
            onClick={() =>
              act('update', () => updateShotToCurrentView(shot.id))
            }
          >
            <FormattedMessage {...storyMessages.update} />
          </Button>
        </div>
        <Captures shotId={shot.id} />
      </div>
    </div>
  );
};
ShotProperties.propTypes = {
  shot: PropTypes.object.isRequired,
  index: PropTypes.number.isRequired
};

/** The right panel while a row of the Story tab is selected (#2230). */
export const StoryProperties = () => {
  const shots = useStore((s) => s.story.shots);
  const activeShotId = useStore((s) => s.activeShotId);
  const index = shots.findIndex((s) => s.id === activeShotId);
  if (index === -1) return null;
  return (
    <ShotProperties key={activeShotId} shot={shots[index]} index={index} />
  );
};
