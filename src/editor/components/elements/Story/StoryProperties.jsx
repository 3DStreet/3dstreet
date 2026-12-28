import { useContext, useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import { Tooltip } from 'radix-ui';
import useStore from '@/store';
import { AuthContext } from '@/editor/contexts';
import {
  AssetDetailModal,
  assetsService,
  downloadAssetItem,
  teamIdOfOwner
} from '@shared/assets';
import { formatSharedMessage } from '@shared/i18n/sharedMessages';
import {
  activateShot,
  copyShot,
  deleteShot,
  editShot,
  isViewOnShot,
  previewFov,
  previewMotion,
  setShotMotion,
  updateShotToCurrentView,
  viewportFov
} from '@/editor/lib/shots/shotActions.js';
import { shotCameraState } from '@/tested/shot-model.js';
import { motionOf } from '@/tested/shot-motion.js';
import {
  DEFAULT_POSE_FOV_DEGREES,
  POSE_LIMITS
} from '@/editor/lib/geo/cameraPose.js';
import { findShotCaptureItems } from '@/editor/lib/shots/shotCaptures.js';
import {
  focusSnapshotScene,
  openInGenerator
} from '@/editor/lib/asset-modal-handlers.js';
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
import OpacitySliderRow from '../../widgets/OpacitySliderRow';
import Collapsible from '../../Collapsible';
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

// Polled like the view above: a glide, a WebMCP setCameraPose or Reset
// Camera View can change the lens too.
function useViewportFov() {
  const [fov, setFov] = useState(viewportFov);
  useEffect(() => {
    const timer = setInterval(() => setFov(viewportFov()), VIEW_POLL_MS);
    return () => clearInterval(timer);
  }, []);
  return [fov, setFov];
}

const presetMessages = defineMessages({
  wide: { id: 'story.fovWide', defaultMessage: 'Wide' },
  standard: { id: 'story.fovStandard', defaultMessage: 'Standard' },
  telephoto: { id: 'story.fovTelephoto', defaultMessage: 'Telephoto' }
});

const FOV_PRESETS = [
  { fov: 84, message: presetMessages.wide },
  { fov: DEFAULT_POSE_FOV_DEGREES, message: presetMessages.standard },
  { fov: 25, message: presetMessages.telephoto }
];

const sameFov = (a, b) => Math.abs(a - b) <= 0.01;
const formatFov = (fov) => `${Math.round(fov * 10) / 10}°`;

// The lens (#2251): previews on the viewport only. Update to current view
// saves it, like any other change to the view.
const LensControl = ({ shot }) => {
  const intl = useIntl();
  const [fov, setFov] = useViewportFov();
  if (fov === null) return null;
  const savedFov = shotCameraState(shot).zoom;
  // Not through act(): a slider drag would count one event per frame.
  const preview = (value) => {
    try {
      setFov(previewFov(value));
    } catch (error) {
      console.error('could not preview the lens:', error);
      STREET.notify.errorMessage(error.message);
    }
  };
  // Advanced, so collapsed until the author opens it (remembered per device,
  // like the entity panel's Transform).
  return (
    <Collapsible sectionKey="shotCamera" collapsed>
      <div className="componentHeader collapsible-header">
        <span className="componentTitle">
          <span>
            <FormattedMessage id="story.camera" defaultMessage="Camera" />
          </span>
        </span>
      </div>
      <div className={`collapsible-content ${styles.lens}`}>
        <OpacitySliderRow
          id="shot-fov"
          label={
            <span
              title={intl.formatMessage({
                id: 'story.fovTitle',
                defaultMessage: 'Vertical field of view, in degrees'
              })}
            >
              <FormattedMessage id="story.fov" defaultMessage="Vertical FOV" />
            </span>
          }
          min={POSE_LIMITS.fovMinDeg}
          max={POSE_LIMITS.fovMaxDeg}
          step={1}
          value={fov}
          onCommit={preview}
          showNumberInput
        />
        <div className={styles.lensPresets}>
          {FOV_PRESETS.map(({ fov: presetFov, message }) => (
            <Button
              key={presetFov}
              variant="toolbtn"
              aria-pressed={sameFov(fov, presetFov)}
              title={
                presetFov === DEFAULT_POSE_FOV_DEGREES
                  ? intl.formatMessage({
                      id: 'story.fovDefault',
                      defaultMessage: 'The default lens'
                    })
                  : undefined
              }
              onClick={() => preview(presetFov)}
            >
              {intl.formatMessage(message)} {formatFov(presetFov)}
            </Button>
          ))}
        </div>
        {!sameFov(fov, savedFov) && (
          <p className={styles.hint}>
            <FormattedMessage
              id="story.fovSaved"
              defaultMessage="This shot is saved at {fov}."
              values={{ fov: formatFov(savedFov) }}
            />
          </p>
        )}
      </div>
    </Collapsible>
  );
};
LensControl.propTypes = { shot: PropTypes.object.isRequired };

const moveMessages = defineMessages({
  push: { id: 'story.movePush', defaultMessage: 'Slow push in' },
  pull: { id: 'story.movePull', defaultMessage: 'Slow pull out' },
  'slide-left': { id: 'story.moveSlideLeft', defaultMessage: 'Slide left' },
  'slide-right': { id: 'story.moveSlideRight', defaultMessage: 'Slide right' },
  'arc-left': { id: 'story.moveArcLeft', defaultMessage: 'Arc left' },
  'arc-right': { id: 'story.moveArcRight', defaultMessage: 'Arc right' }
});

// Auto motion (#2328): the author frames the start of the move, the app chooses
// where it goes. Every choice plays at once, since that is how to judge it.
const MotionControl = ({ shot }) => {
  const motion = motionOf(shot);
  const choose = (action, options) =>
    act(action, () => {
      setShotMotion(shot.id, options);
      previewMotion(shot.id);
    });
  return (
    <>
      <h3 className={styles.sectionTitle}>
        <FormattedMessage id="story.motion" defaultMessage="Motion" />
      </h3>
      <div className={styles.lensPresets}>
        <Button
          variant="toolbtn"
          aria-pressed={!motion}
          onClick={() =>
            motion &&
            act('motionOff', () => editShot(shot.id, { motion: null }))
          }
        >
          <FormattedMessage id="story.motionOff" defaultMessage="Off" />
        </Button>
        <Button
          variant="toolbtn"
          aria-pressed={!!motion}
          onClick={() => !motion && choose('motionAuto')}
        >
          <FormattedMessage id="story.motionAuto" defaultMessage="Auto" />
        </Button>
      </div>
      {motion && (
        <>
          <p className={styles.hint}>
            <FormattedMessage
              id="story.motionHint"
              defaultMessage="{move}, starting from this view"
              values={{
                move: <FormattedMessage {...moveMessages[motion.move]} />
              }}
            />
          </p>
          <div className={styles.buttons}>
            <Button
              variant="toolbtn"
              onClick={() => act('motionPreview', () => previewMotion(shot.id))}
            >
              <FormattedMessage
                id="story.motionPreview"
                defaultMessage="Preview"
              />
            </Button>
            <Button
              variant="toolbtn"
              onClick={() => choose('motionNext', { after: motion.move })}
            >
              <FormattedMessage
                id="story.motionNext"
                defaultMessage="Try another"
              />
            </Button>
          </div>
        </>
      )}
    </>
  );
};
MotionControl.propTypes = { shot: PropTypes.object.isRequired };

// Looked up, never read from the scene (docs/shots.md).
function useCaptures(shotId) {
  const { currentUser } = useContext(AuthContext) || {};
  const [captures, setCaptures] = useState([]);
  useEffect(() => {
    let current = true;
    // Read at each load: the store's sceneId is never set, and a first save
    // assigns the id after this mounts.
    const load = () =>
      findShotCaptureItems(
        shotId,
        currentUser,
        STREET.utils.getCurrentSceneId()
      )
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
  }, [shotId, currentUser]);
  return captures;
}

const isSameAsset = (a, b) => a.id === b?.id && a.userId === b?.userId;

const Captures = ({ shotId }) => {
  const intl = useIntl();
  const captures = useCaptures(shotId);
  // The open capture itself, not its index: the list can change under it.
  const [openItem, setOpenItem] = useState(null);
  const openIndex = captures.findIndex((item) => isSameAsset(item, openItem));

  // A team's capture is removed from its details (TeamLibraryActions), which
  // checks who may.
  const deleteCapture = async () => {
    try {
      await assetsService.deleteAsset(openItem.id, openItem.userId);
    } catch (error) {
      console.error('could not delete a shot capture:', error);
      STREET.notify.errorMessage(formatSharedMessage('meshDeleteFailed'));
    }
  };

  if (!captures.length && !openItem) return null;
  return (
    <>
      <h3 className={styles.sectionTitle}>
        <FormattedMessage id="story.captures" defaultMessage="Captures" />
      </h3>
      <div className={styles.captures}>
        {captures.map((item) => {
          const label = item.metadata?.model || item.name || '';
          return (
            <button
              key={`${item.userId}/${item.id}`}
              type="button"
              title={[label, intl.formatDate(item.metadata.timestamp)]
                .filter(Boolean)
                .join(' · ')}
              onClick={() => setOpenItem(item)}
            >
              <img src={item.objectURL} alt={label} loading="lazy" />
            </button>
          );
        })}
      </div>
      {openItem && (
        <AssetDetailModal
          item={openItem}
          currentIndex={openIndex}
          totalItems={captures.length}
          onClose={() => setOpenItem(null)}
          onNavigate={(direction) => {
            if (openIndex === -1) return;
            const next = captures[openIndex + (direction === 'next' ? 1 : -1)];
            if (next) setOpenItem(next);
          }}
          onDownload={downloadAssetItem}
          onDelete={teamIdOfOwner(openItem.userId) ? undefined : deleteCapture}
          onUseForGenerator={(item) => openInGenerator(item, 'image')}
          onUseForVideo={(item) => openInGenerator(item, 'video')}
          onFocusScene={focusSnapshotScene}
        />
      )}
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
        <MotionControl shot={shot} />
        <Captures shotId={shot.id} />
      </div>
      <LensControl shot={shot} />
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
