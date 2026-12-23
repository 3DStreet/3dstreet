import { useContext, useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { ContextMenu, DropdownMenu } from 'radix-ui';
import { FormattedMessage, useIntl } from 'react-intl';
import {
  faEllipsisVertical,
  faHouse,
  faPlus,
  faWandMagicSparkles
} from '@fortawesome/free-solid-svg-icons';
import useStore from '@/store';
import { AuthContext } from '@/editor/contexts';
import { createRenderBatch } from '@/editor/lib/aiRender/renderRequests.js';
import { MAX_BATCH_RENDERS } from '@/tested/render-request-model.js';
import { DEFAULT_REPLICATE_MODEL_ID } from '@shared/constants/replicateModels.js';
import {
  activateShot,
  copyShot,
  createShot,
  deleteShot,
  editShot,
  playFromShot,
  reorderShot,
  updateShotToCurrentView
} from '@/editor/lib/shots/shotActions.js';
import { showShotLocations } from '@/editor/lib/shots/shotLocations.js';
import { AwesomeIcon } from '../AwesomeIcon';
import InlineEditInput from '../InlineEditInput.jsx';
import { act, storyMessages, useShotThumbnails } from './storyUi.js';
import styles from './Story.module.scss';

const DRAG_TYPE = 'application/x-3dstreet-shot';

/**
 * A shot's menu, the same from its three dots (`Menu` is Radix's DropdownMenu)
 * and from a right-click on its row (ContextMenu).
 */
const ShotMenuContent = ({ Menu, shot, onRename, ...props }) => {
  const item = (action, run, message) => (
    <Menu.Item className={styles.menuItem} onSelect={() => act(action, run)}>
      {message}
    </Menu.Item>
  );
  return (
    <Menu.Portal>
      <Menu.Content
        className={styles.menu}
        // Closing would focus the trigger and end a rename at once.
        onCloseAutoFocus={(event) => event.preventDefault()}
        {...props}
      >
        {item(
          'update',
          () => updateShotToCurrentView(shot.id),
          <FormattedMessage {...storyMessages.update} />
        )}
        {item(
          'play_from',
          () => playFromShot(shot.id),
          <FormattedMessage
            id="story.playFrom"
            defaultMessage="Play from here"
          />
        )}
        <Menu.Separator className={styles.menuSeparator} />
        {item(
          'rename_open',
          onRename,
          <FormattedMessage id="shots.rename" defaultMessage="Rename" />
        )}
        {item(
          'duplicate',
          () => copyShot(shot.id),
          <FormattedMessage id="shots.duplicate" defaultMessage="Duplicate" />
        )}
        {item(
          'delete',
          () => deleteShot(shot.id),
          <FormattedMessage id="shots.delete" defaultMessage="Delete" />
        )}
      </Menu.Content>
    </Menu.Portal>
  );
};
ShotMenuContent.propTypes = {
  Menu: PropTypes.object.isRequired,
  shot: PropTypes.object.isRequired,
  onRename: PropTypes.func.isRequired
};

const ShotMenuButton = ({ shot, onRename }) => {
  const intl = useIntl();
  const label = intl.formatMessage({
    id: 'shots.options',
    defaultMessage: 'Shot options'
  });
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className={styles.menuButton}
          aria-label={label}
          title={label}
        >
          <AwesomeIcon icon={faEllipsisVertical} size={14} />
        </button>
      </DropdownMenu.Trigger>
      <ShotMenuContent
        Menu={DropdownMenu}
        shot={shot}
        onRename={onRename}
        align="end"
      />
    </DropdownMenu.Root>
  );
};
ShotMenuButton.propTypes = {
  shot: PropTypes.object.isRequired,
  onRename: PropTypes.func.isRequired
};

/** `onPick`: the list is picking shots to render, so a click picks this one. */
const ShotRow = ({
  shot,
  index,
  image,
  isActive,
  onGo,
  onPick,
  isPicked,
  pickDisabled
}) => {
  const [isRenaming, setIsRenaming] = useState(false);
  const [dropSide, setDropSide] = useState(null);
  const rowRef = useRef(null);
  useEffect(() => {
    if (isActive) rowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [isActive]);

  const sideOf = (event) => {
    const { top, height } = event.currentTarget.getBoundingClientRect();
    return event.clientY < top + height / 2 ? 'before' : 'after';
  };
  const onDrop = (event) => {
    const id = event.dataTransfer.getData(DRAG_TYPE);
    setDropSide(null);
    if (!id) return;
    event.preventDefault();
    const { shots } = useStore.getState().story;
    const from = shots.findIndex((s) => s.id === id);
    const gap = index + (sideOf(event) === 'after' ? 1 : 0);
    act('reorder', () => reorderShot(id, gap > from ? gap - 1 : gap));
  };

  // After the menu has closed, so its focus handling is done.
  const onRename = () => setTimeout(() => setIsRenaming(true));

  const row = (
    <li
      ref={rowRef}
      className={classNames(styles.row, {
        [styles.active]: onPick ? isPicked : isActive,
        [styles.dropBefore]: dropSide === 'before',
        [styles.dropAfter]: dropSide === 'after'
      })}
      draggable={!isRenaming && !onPick}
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
        type="button"
        className={styles.rowButton}
        onClick={onPick || (() => act('activate', onGo))}
        onDoubleClick={onPick ? undefined : () => setIsRenaming(true)}
        disabled={!!onPick && pickDisabled}
        aria-label={shot.name}
        title={shot.name}
        aria-pressed={onPick ? isPicked : isActive}
      />
      {onPick ? (
        <input
          type="checkbox"
          className={styles.pick}
          checked={isPicked}
          readOnly
          tabIndex={-1}
          aria-hidden
        />
      ) : (
        <span className={styles.number}>{index + 1}</span>
      )}
      <span className={styles.thumbnail}>
        {image && <img src={image} alt="" draggable={false} />}
      </span>
      <div className={styles.rowText}>
        {index === 0 && (
          <span className={styles.opensHere}>
            <AwesomeIcon icon={faHouse} size={10} />
            <FormattedMessage {...storyMessages.opensHere} />
          </span>
        )}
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
          <span className={styles.name}>{shot.name}</span>
        )}
      </div>
      {!onPick && <ShotMenuButton shot={shot} onRename={onRename} />}
    </li>
  );
  return (
    <ContextMenu.Root>
      {/* Does not select the shot: that moves the camera, and Update to
          current view would then save the shot's own view. The name field
          keeps the browser's menu. */}
      <ContextMenu.Trigger asChild disabled={isRenaming || !!onPick}>
        {row}
      </ContextMenu.Trigger>
      <ShotMenuContent Menu={ContextMenu} shot={shot} onRename={onRename} />
    </ContextMenu.Root>
  );
};
ShotRow.propTypes = {
  shot: PropTypes.object.isRequired,
  index: PropTypes.number.isRequired,
  image: PropTypes.string,
  isActive: PropTypes.bool.isRequired,
  onGo: PropTypes.func.isRequired,
  onPick: PropTypes.func,
  isPicked: PropTypes.bool,
  pickDisabled: PropTypes.bool
};

/**
 * Render several shots with AI (#2267), as an agent's requestRenderBatch
 * does: pick shots here, then review the images, prompts and cost.
 * `picked` is the set of shot ids, or null while the list is not picking.
 */
const RenderShots = ({ shots, picked, setPicked, isCapturing, onRender }) => {
  const pickAll = () =>
    setPicked(new Set(shots.slice(0, MAX_BATCH_RENDERS).map((s) => s.id)));
  if (!picked) {
    return (
      <button
        type="button"
        className={styles.addButton}
        // The whole story, unless the user unticks some.
        onClick={pickAll}
      >
        <AwesomeIcon icon={faWandMagicSparkles} size={12} />
        <FormattedMessage
          id="story.renderShots"
          defaultMessage="AI render shots…"
        />
      </button>
    );
  }
  const count = picked.size;
  const isAll = count >= Math.min(shots.length, MAX_BATCH_RENDERS);
  return (
    <div className={styles.renderShots}>
      <button
        type="button"
        className={styles.renderButton}
        onClick={onRender}
        disabled={isCapturing || !count || count > MAX_BATCH_RENDERS}
      >
        {isCapturing ? (
          <FormattedMessage
            id="story.capturingShots"
            defaultMessage="Capturing shots…"
          />
        ) : (
          <FormattedMessage
            id="story.renderSelected"
            defaultMessage="AI Render Selected Shots ({count})"
            values={{ count }}
          />
        )}
      </button>
      {shots.length > MAX_BATCH_RENDERS && (
        <p className={styles.hint}>
          <FormattedMessage
            id="story.renderLimit"
            defaultMessage="Select up to {max} shots at a time."
            values={{ max: MAX_BATCH_RENDERS }}
          />
        </p>
      )}
      <div className={styles.renderLinks}>
        <button
          type="button"
          onClick={isAll ? () => setPicked(new Set()) : pickAll}
          disabled={isCapturing}
        >
          {isAll ? (
            <FormattedMessage
              id="story.selectNone"
              defaultMessage="Select none"
            />
          ) : (
            <FormattedMessage
              id="story.selectAll"
              defaultMessage="Select all"
            />
          )}
        </button>
        <button
          type="button"
          onClick={() => setPicked(null)}
          disabled={isCapturing}
        >
          <FormattedMessage
            id="aiRenderRequest.cancel"
            defaultMessage="Cancel"
          />
        </button>
      </div>
    </div>
  );
};
RenderShots.propTypes = {
  shots: PropTypes.array.isRequired,
  picked: PropTypes.instanceOf(Set),
  setPicked: PropTypes.func.isRequired,
  isCapturing: PropTypes.bool.isRequired,
  onRender: PropTypes.func.isRequired
};

/**
 * The scene's story (#2230) in the left panel: its shots in order. The
 * selected row's details are in the right panel
 * (StoryProperties). Docs: docs/shots.md.
 */
export const StoryTab = () => {
  const shots = useStore((s) => s.story.shots);
  const activeShotId = useStore((s) => s.activeShotId);
  const images = useStore((s) => s.shotImages);
  const locationsVisible = useStore((s) => s.shotLocationsVisible);
  const { setShotLocationsVisible } = useStore.getState();
  const refreshImage = useShotThumbnails(shots);
  const { currentUser } = useContext(AuthContext) || {};
  const [pickedIds, setPicked] = useState(null);
  const [isCapturing, setIsCapturing] = useState(false);
  // A shot can be deleted while it is picked.
  const picked =
    pickedIds &&
    new Set(shots.map((s) => s.id).filter((id) => pickedIds.has(id)));

  const renderPicked = () => {
    if (!currentUser) {
      useStore.getState().setModal('signin');
      return;
    }
    setIsCapturing(true);
    act('ai_render', async () => {
      await createRenderBatch(
        {
          model: DEFAULT_REPLICATE_MODEL_ID,
          renders: [...picked].map((shotId) => ({ shotId }))
        },
        currentUser,
        'user'
      );
      setPicked(null);
    }).finally(() => setIsCapturing(false));
  };

  const togglePicked = (id) => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  };

  useEffect(
    () => (locationsVisible ? showShotLocations() : undefined),
    [locationsVisible]
  );

  const isEmpty = shots.length === 0;
  return (
    <div className={styles.tab}>
      {isEmpty && (
        <p className={styles.empty}>
          <FormattedMessage
            id="story.empty"
            defaultMessage="Frame a view and add it as a shot. The scene opens at the first shot, and visitors press Next to see the others."
          />
        </p>
      )}
      <ol className={styles.list}>
        {shots.map((shot, index) => (
          <ShotRow
            key={shot.id}
            shot={shot}
            index={index}
            image={images[shot.id]}
            isActive={shot.id === activeShotId}
            onPick={picked ? () => togglePicked(shot.id) : undefined}
            isPicked={!!picked?.has(shot.id)}
            pickDisabled={isCapturing}
            onGo={async () => {
              if (await activateShot(shot.id)) refreshImage(shot.id);
            }}
          />
        ))}
      </ol>
      <button
        type="button"
        className={classNames(styles.addButton, { [styles.large]: isEmpty })}
        onClick={() => act('add', () => createShot())}
      >
        <AwesomeIcon icon={faPlus} size={12} />
        <FormattedMessage
          id="shots.add"
          defaultMessage="Add shot from current view"
        />
      </button>
      {!isEmpty && (
        <RenderShots
          shots={shots}
          picked={picked}
          setPicked={setPicked}
          isCapturing={isCapturing}
          onRender={renderPicked}
        />
      )}
      {!isEmpty && (
        <label className={styles.checkbox}>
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
      )}
    </div>
  );
};
