import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import posthog from 'posthog-js';
import { DropdownMenu } from 'radix-ui';
import { FormattedMessage, useIntl } from 'react-intl';
import {
  faChevronRight,
  faEllipsisVertical,
  faPlay,
  faPlus,
  faXmark
} from '@fortawesome/free-solid-svg-icons';
import useStore from '@/store';
import { makeScreenshot } from '@/editor/lib/SceneUtils';
import {
  activateShot,
  copyShot,
  createShot,
  deleteShot,
  editShot,
  isViewOnActiveShot,
  playShots,
  reorderShot,
  setStartingShot,
  startingShotId,
  updateShotToCurrentView
} from '@/editor/lib/shots/shotActions.js';
import { showShotLocations } from '@/editor/lib/shots/shotLocations.js';
import { ShotThumbnails } from '@/editor/lib/shots/shotThumbnails.js';
import { AwesomeIcon } from '../AwesomeIcon';
import { Button } from '../Button';
import InlineEditInput from '../InlineEditInput.jsx';
import { StartActionSelect } from '../StartAction';
import styles from './ShotsPanel.module.scss';

const STATUS_POLL_MS = 300;
const DRAG_TYPE = 'application/x-3dstreet-shot';

// Run a shot action from the UI: count it, and show why it was refused.
function act(action, run) {
  posthog.capture('shot_action', { action });
  return Promise.resolve()
    .then(run)
    .catch((error) => {
      console.error(`shot ${action} failed:`, error);
      STREET.notify.errorMessage(error.message);
    });
}

// Whether the view has left the active shot, and which shot is the starting
// view. Polled: the camera, the Starting View entity and undo all change them,
// and it costs one comparison while the panel is open.
function useShotStatus() {
  const [status, setStatus] = useState({ onShot: false, startId: null });
  useEffect(() => {
    const check = () => {
      const onShot = isViewOnActiveShot();
      const startId = startingShotId();
      setStatus((old) =>
        old.onShot === onShot && old.startId === startId
          ? old
          : { onShot, startId }
      );
    };
    check();
    const timer = setInterval(check, STATUS_POLL_MS);
    return () => clearInterval(timer);
  }, []);
  return status;
}

function useThumbnails(shots) {
  const [images, setImages] = useState(new Map());
  const ref = useRef(null);
  useEffect(() => {
    const thumbnails = new ShotThumbnails(setImages);
    ref.current = thumbnails;
    // Models and textures that arrive later change every picture.
    const off = useStore.subscribe(
      (s) => s.assetLoadSummary.pending,
      (pending, before) => {
        if (pending === 0 && before > 0) thumbnails.refresh();
      }
    );
    return () => {
      off();
      thumbnails.dispose();
    };
  }, []);
  useEffect(() => ref.current?.setShots(shots), [shots]);
  return [images, (id) => ref.current?.refresh(id)];
}

const MenuItem = ({ children, ...props }) => (
  <DropdownMenu.Item className={styles.menuItem} {...props}>
    {children}
  </DropdownMenu.Item>
);
MenuItem.propTypes = { children: PropTypes.node };

const ShotMenu = ({ shot, index, count, isStart, onGo, onRename }) => {
  const intl = useIntl();
  const captures = useStore((s) => s.shotCaptures[shot.id]);
  const label = intl.formatMessage({
    id: 'shots.options',
    defaultMessage: 'Shot options'
  });
  const capture = async () => {
    if (!(await onGo())) return;
    await makeScreenshot();
    useStore.getState().setModal('screenshot');
  };
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button className={styles.menuButton} aria-label={label} title={label}>
          <AwesomeIcon icon={faEllipsisVertical} size={12} />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className={styles.menu}
          side="top"
          align="end"
          // Closing would focus the trigger and end a rename at once.
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          <MenuItem
            onSelect={() =>
              act('update', () => updateShotToCurrentView(shot.id))
            }
          >
            <FormattedMessage
              id="shots.update"
              defaultMessage="Update to Current View"
            />
          </MenuItem>
          <MenuItem
            disabled={isStart}
            onSelect={() => act('set_start', () => setStartingShot(shot.id))}
          >
            <FormattedMessage
              id="appMenu.view.setStartingView"
              defaultMessage="Set as Starting View"
            />
          </MenuItem>
          <MenuItem onSelect={() => act('capture', capture)}>
            <FormattedMessage
              id="appMenu.view.snapshotRender"
              defaultMessage="Capture & Render..."
            />
          </MenuItem>
          {captures?.length > 0 && (
            <DropdownMenu.Sub>
              <DropdownMenu.SubTrigger className={styles.menuItem}>
                <FormattedMessage
                  id="shots.captures"
                  defaultMessage="Captures ({count})"
                  values={{ count: captures.length }}
                />
                <AwesomeIcon icon={faChevronRight} size={12} />
              </DropdownMenu.SubTrigger>
              <DropdownMenu.Portal>
                <DropdownMenu.SubContent className={styles.menu}>
                  {captures.map((c) => (
                    <MenuItem
                      key={c.assetId}
                      onSelect={() => {
                        // Opens the asset's details (AssetDeepLinkModal).
                        window.location.hash = `asset:${encodeURIComponent(c.owner)}/${c.assetId}`;
                      }}
                    >
                      {`${c.label} · ${intl.formatDate(c.capturedAt)} ${intl.formatTime(c.capturedAt)}`}
                    </MenuItem>
                  ))}
                </DropdownMenu.SubContent>
              </DropdownMenu.Portal>
            </DropdownMenu.Sub>
          )}
          <DropdownMenu.Separator className={styles.menuSeparator} />
          <MenuItem onSelect={onRename}>
            <FormattedMessage id="shots.rename" defaultMessage="Rename" />
          </MenuItem>
          <MenuItem onSelect={() => act('duplicate', () => copyShot(shot.id))}>
            <FormattedMessage id="shots.duplicate" defaultMessage="Duplicate" />
          </MenuItem>
          <MenuItem
            disabled={index === 0}
            onSelect={() =>
              act('reorder', () => reorderShot(shot.id, index - 1))
            }
          >
            <FormattedMessage id="shots.moveLeft" defaultMessage="Move Left" />
          </MenuItem>
          <MenuItem
            disabled={index === count - 1}
            onSelect={() =>
              act('reorder', () => reorderShot(shot.id, index + 1))
            }
          >
            <FormattedMessage
              id="shots.moveRight"
              defaultMessage="Move Right"
            />
          </MenuItem>
          <DropdownMenu.Separator className={styles.menuSeparator} />
          <MenuItem onSelect={() => act('delete', () => deleteShot(shot.id))}>
            <FormattedMessage id="shots.delete" defaultMessage="Delete" />
          </MenuItem>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
};
ShotMenu.propTypes = {
  shot: PropTypes.object.isRequired,
  index: PropTypes.number.isRequired,
  count: PropTypes.number.isRequired,
  isStart: PropTypes.bool.isRequired,
  onGo: PropTypes.func.isRequired,
  onRename: PropTypes.func.isRequired
};

const ShotCard = ({
  shot,
  index,
  count,
  image,
  isActive,
  onShot,
  isStart,
  onGo
}) => {
  const intl = useIntl();
  const [isRenaming, setIsRenaming] = useState(false);
  const [dropSide, setDropSide] = useState(null);
  const cardRef = useRef(null);
  useEffect(() => {
    if (isActive) {
      cardRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [isActive]);

  const sideOf = (event) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    return event.clientX < left + width / 2 ? 'before' : 'after';
  };
  const onDrop = (event) => {
    const id = event.dataTransfer.getData(DRAG_TYPE);
    setDropSide(null);
    if (!id) return;
    event.preventDefault();
    const from = useStore.getState().shots.findIndex((s) => s.id === id);
    const gap = index + (sideOf(event) === 'after' ? 1 : 0);
    act('reorder', () => reorderShot(id, gap > from ? gap - 1 : gap));
  };

  return (
    <div
      ref={cardRef}
      className={classNames(styles.card, {
        [styles.active]: isActive,
        [styles.dropBefore]: dropSide === 'before',
        [styles.dropAfter]: dropSide === 'after'
      })}
      draggable={!isRenaming}
      onDragStart={(event) => {
        event.dataTransfer.setData(DRAG_TYPE, shot.id);
        event.dataTransfer.effectAllowed = 'move';
      }}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
        event.preventDefault();
        setDropSide(sideOf(event));
      }}
      onDragLeave={() => setDropSide(null)}
      onDrop={onDrop}
    >
      <button
        className={styles.thumbnail}
        onClick={() => act('activate', onGo)}
        aria-label={shot.name}
        aria-pressed={isActive}
      >
        {image && <img src={image} alt="" draggable={false} />}
        {isStart && (
          <span className={styles.startBadge}>
            <FormattedMessage id="shots.startBadge" defaultMessage="Start" />
          </span>
        )}
      </button>
      {isActive && !onShot && (
        <button
          className={styles.updateButton}
          title={intl.formatMessage({
            id: 'shots.update',
            defaultMessage: 'Update to Current View'
          })}
          onClick={() => act('update', () => updateShotToCurrentView(shot.id))}
        >
          <FormattedMessage id="shots.updateShort" defaultMessage="Update" />
        </button>
      )}
      <div className={styles.cardFooter}>
        <span className={styles.number}>{index + 1}</span>
        {isRenaming ? (
          <InlineEditInput
            className={styles.nameInput}
            defaultValue={shot.name}
            onCommit={(name) => {
              if (name.trim() && name.trim() !== shot.name) {
                act('rename', () => editShot(shot.id, { name }));
              }
            }}
            onClose={() => setIsRenaming(false)}
          />
        ) : (
          <span
            className={styles.name}
            title={shot.name}
            onDoubleClick={() => setIsRenaming(true)}
          >
            {shot.name}
          </span>
        )}
        <ShotMenu
          shot={shot}
          index={index}
          count={count}
          isStart={isStart}
          onGo={onGo}
          // After the menu has closed, so its focus handling is done.
          onRename={() => setTimeout(() => setIsRenaming(true))}
        />
      </div>
    </div>
  );
};
ShotCard.propTypes = {
  shot: PropTypes.object.isRequired,
  index: PropTypes.number.isRequired,
  count: PropTypes.number.isRequired,
  image: PropTypes.string,
  isActive: PropTypes.bool.isRequired,
  onShot: PropTypes.bool.isRequired,
  isStart: PropTypes.bool.isRequired,
  onGo: PropTypes.func.isRequired
};

/**
 * The scene's saved views in order (#2230), docked along the bottom between
 * the side panels. Mounted only while open: the action bar and View › Shots
 * toggle it. Docs: docs/shots.md.
 */
export const ShotsPanel = () => {
  const intl = useIntl();
  const shots = useStore((s) => s.shots);
  const activeShotId = useStore((s) => s.activeShotId);
  const panelsVisible = useStore((s) => s.panelsVisible);
  const locationsVisible = useStore((s) => s.shotLocationsVisible);
  const { setShotsPanelOpen, setShotLocationsVisible } = useStore.getState();
  const { onShot, startId } = useShotStatus();
  const [images, refreshImage] = useThumbnails(shots);

  useEffect(
    () => (locationsVisible ? showShotLocations() : undefined),
    [locationsVisible]
  );

  const close = intl.formatMessage({
    id: 'shots.close',
    defaultMessage: 'Close Shots'
  });

  return (
    <section
      className={classNames(styles.panel, {
        [styles.fullWidth]: !panelsVisible
      })}
      aria-label={intl.formatMessage({
        id: 'shots.title',
        defaultMessage: 'Shots'
      })}
    >
      <header className={styles.header}>
        <h2>
          <FormattedMessage id="shots.title" defaultMessage="Shots" />
        </h2>
        <Button
          variant="toolbtn"
          className={styles.playButton}
          disabled={shots.length === 0}
          onClick={() => act('play', playShots)}
          leadingIcon={<AwesomeIcon icon={faPlay} size={10} />}
          title={intl.formatMessage({
            id: 'shots.playTitle',
            defaultMessage: 'Play the shots in order, as visitors see them'
          })}
        >
          <FormattedMessage id="shots.play" defaultMessage="Play" />
        </Button>
        {shots.length > 0 && (
          <StartActionSelect className={styles.startAction}>
            <FormattedMessage
              id="shots.startButton"
              defaultMessage="Start button:"
            />
          </StartActionSelect>
        )}
        <label className={styles.locationsToggle}>
          <input
            type="checkbox"
            checked={locationsVisible}
            onChange={(event) => {
              setShotLocationsVisible(event.target.checked);
              // A focused input keeps the keys that move the camera.
              event.target.blur();
            }}
          />
          <FormattedMessage
            id="shots.showLocations"
            defaultMessage="Show shot locations"
          />
        </label>
        <Button
          variant="toolbtn"
          className={styles.closeButton}
          onClick={() => setShotsPanelOpen(false)}
          aria-label={close}
          title={close}
        >
          <AwesomeIcon icon={faXmark} size={14} />
        </Button>
      </header>
      <div className={styles.strip}>
        {shots.map((shot, index) => (
          <ShotCard
            key={shot.id}
            shot={shot}
            index={index}
            count={shots.length}
            image={images.get(shot.id)}
            isActive={shot.id === activeShotId}
            onShot={onShot}
            isStart={shot.id === startId}
            onGo={async () => {
              const arrived = await activateShot(shot.id);
              if (arrived) refreshImage(shot.id);
              return arrived;
            }}
          />
        ))}
        <button
          className={styles.addCard}
          onClick={() => act('add', () => createShot())}
        >
          <AwesomeIcon icon={faPlus} size={16} />
          <FormattedMessage id="shots.add" defaultMessage="Add Shot" />
        </button>
        {shots.length === 0 && (
          <p className={styles.empty}>
            <FormattedMessage
              id="shots.empty"
              defaultMessage="Frame a view and add it as a shot. Add a few, put them in order, then press Play to walk visitors through your scene."
            />
          </p>
        )}
      </div>
    </section>
  );
};
