import { useContext, useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { ContextMenu, DropdownMenu } from 'radix-ui';
import { FormattedMessage, useIntl } from 'react-intl';
import {
  faCheck,
  faEllipsisVertical,
  faHouse,
  faPlus,
  faXmark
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
  deleteShots,
  editShot,
  playFromShot,
  reorderShot,
  updateShotToCurrentView
} from '@/editor/lib/shots/shotActions.js';
import { showShotLocations } from '@/editor/lib/shots/shotLocations.js';
import { useViewOnlyTip } from '@/editor/lib/useViewOnly';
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
  const viewOnlyTip = useViewOnlyTip();
  const item = (action, run, message, isEdit = true) => (
    <Menu.Item
      className={styles.menuItem}
      disabled={isEdit && !!viewOnlyTip}
      onSelect={() => act(action, run)}
    >
      {message}
    </Menu.Item>
  );
  return (
    <Menu.Portal>
      <Menu.Content
        className={styles.menu}
        title={viewOnlyTip || undefined}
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
          />,
          false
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

/**
 * A click goes to the shot. The checkbox over its number selects it for the
 * bulk actions, as Ctrl/Cmd-click and Shift-click (a range) on the row do.
 */
const ShotRow = ({
  shot,
  index,
  image,
  isActive,
  onGo,
  isSelected,
  isSelecting,
  onSelect,
  selectDisabled
}) => {
  const intl = useIntl();
  const isViewOnly = !!useViewOnlyTip();
  const [isRenaming, setIsRenaming] = useState(false);
  const [dropSide, setDropSide] = useState(null);
  const rowRef = useRef(null);
  useEffect(() => {
    if (isActive) rowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [isActive]);
  // The bar that appears with the first selection takes room from the list.
  useEffect(() => {
    if (isSelecting && isSelected) {
      rowRef.current?.scrollIntoView({ block: 'nearest' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSelecting]);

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
        [styles.active]: isActive,
        [styles.selected]: isSelected,
        [styles.selecting]: isSelecting,
        [styles.dropBefore]: dropSide === 'before',
        [styles.dropAfter]: dropSide === 'after'
      })}
      draggable={!isRenaming && !isViewOnly}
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
        onClick={(event) => {
          if (event.shiftKey || event.ctrlKey || event.metaKey) {
            if (!selectDisabled) onSelect(event.shiftKey);
          } else act('activate', onGo);
        }}
        onDoubleClick={(event) => {
          if (event.shiftKey || event.ctrlKey || event.metaKey) return;
          if (isViewOnly) return;
          setIsRenaming(true);
        }}
        aria-label={shot.name}
        title={shot.name}
        aria-pressed={isActive}
      />
      <button
        type="button"
        role="checkbox"
        className={styles.select}
        aria-checked={isSelected}
        aria-label={intl.formatMessage(
          { id: 'story.selectShot', defaultMessage: 'Select {name}' },
          { name: shot.name }
        )}
        disabled={selectDisabled}
        onClick={(event) => onSelect(event.shiftKey)}
      >
        <span className={styles.number}>{index + 1}</span>
        <span className={styles.box}>
          {isSelected && <AwesomeIcon icon={faCheck} size={10} />}
        </span>
      </button>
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
      <ShotMenuButton shot={shot} onRename={onRename} />
    </li>
  );
  return (
    <ContextMenu.Root>
      {/* Does not select the shot: that moves the camera, and Update to
          current view would then save the shot's own view. The name field
          keeps the browser's menu. */}
      <ContextMenu.Trigger asChild disabled={isRenaming}>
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
  isSelected: PropTypes.bool.isRequired,
  isSelecting: PropTypes.bool.isRequired,
  onSelect: PropTypes.func.isRequired,
  selectDisabled: PropTypes.bool.isRequired
};

/** What can be done to the selected shots; on screen only while some are. */
const BulkActions = ({
  count,
  isAll,
  onSelectAll,
  onClear,
  onRender,
  onDelete,
  isCapturing
}) => {
  const intl = useIntl();
  const clearLabel = intl.formatMessage({
    id: 'story.clearSelection',
    defaultMessage: 'Clear selection'
  });
  const viewOnlyTip = useViewOnlyTip();
  const tooMany = count > MAX_BATCH_RENDERS;
  return (
    <div
      className={styles.bulk}
      role="toolbar"
      aria-label={intl.formatMessage({
        id: 'story.bulkActions',
        defaultMessage: 'Actions for the selected shots'
      })}
    >
      <div className={styles.bulkHeader}>
        <span role="status">
          <FormattedMessage
            id="story.selectedCount"
            defaultMessage="{count} selected"
            values={{ count }}
          />
        </span>
        {!isAll && (
          <button
            type="button"
            className={styles.selectAll}
            onClick={onSelectAll}
            disabled={isCapturing}
          >
            <FormattedMessage
              id="story.selectAll"
              defaultMessage="Select all"
            />
          </button>
        )}
        <button
          type="button"
          className={styles.clear}
          onClick={onClear}
          disabled={isCapturing}
          aria-label={clearLabel}
          title={clearLabel}
        >
          <AwesomeIcon icon={faXmark} size={14} />
        </button>
      </div>
      <div className={styles.bulkButtons}>
        <button
          type="button"
          onClick={onRender}
          disabled={isCapturing || tooMany}
        >
          {isCapturing ? (
            <FormattedMessage
              id="story.capturingShots"
              defaultMessage="Capturing shots…"
            />
          ) : (
            <FormattedMessage id="story.render" defaultMessage="Render…" />
          )}
        </button>
        <button
          type="button"
          onClick={onDelete}
          disabled={isCapturing || !!viewOnlyTip}
          title={viewOnlyTip || undefined}
        >
          <FormattedMessage id="shots.delete" defaultMessage="Delete" />
        </button>
      </div>
      {tooMany && (
        <p className={styles.hint}>
          <FormattedMessage
            id="story.renderLimit"
            defaultMessage="Render up to {max} shots at a time."
            values={{ max: MAX_BATCH_RENDERS }}
          />
        </p>
      )}
    </div>
  );
};
BulkActions.propTypes = {
  count: PropTypes.number.isRequired,
  isAll: PropTypes.bool.isRequired,
  onSelectAll: PropTypes.func.isRequired,
  onClear: PropTypes.func.isRequired,
  onRender: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
  isCapturing: PropTypes.bool.isRequired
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
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  // Where a Shift-click's range starts: the shot last selected on its own.
  const anchorId = useRef(null);
  const [isCapturing, setIsCapturing] = useState(false);
  // In story order, without shots deleted since they were selected.
  const shotIds = shots.map((s) => s.id);
  const selected = shotIds.filter((id) => selectedIds.has(id));

  const clearSelection = () => {
    anchorId.current = null;
    setSelectedIds(new Set());
  };

  const selectShot = (id, isRange) => {
    const next = new Set(selected);
    const from = shotIds.indexOf(anchorId.current ?? activeShotId);
    if (isRange && from >= 0) {
      const to = shotIds.indexOf(id);
      shotIds
        .slice(Math.min(from, to), Math.max(from, to) + 1)
        .forEach((shotId) => next.add(shotId));
    } else {
      if (!next.delete(id)) next.add(id);
      anchorId.current = id;
    }
    setSelectedIds(next);
  };

  // The only renderer yet is AI (#2267): the review names the model and its
  // cost. Another way to render is a choice to add there, not a button here.
  const renderSelected = () => {
    if (!currentUser) {
      useStore.getState().setModal('signin');
      return;
    }
    setIsCapturing(true);
    act('render_selected', async () => {
      await createRenderBatch(
        {
          model: DEFAULT_REPLICATE_MODEL_ID,
          renders: selected.map((shotId) => ({ shotId }))
        },
        currentUser,
        'user'
      );
      clearSelection();
    }).finally(() => setIsCapturing(false));
  };

  useEffect(
    () => (locationsVisible ? showShotLocations() : undefined),
    [locationsVisible]
  );

  const viewOnlyTip = useViewOnlyTip();
  const isEmpty = shots.length === 0;
  return (
    <div className={styles.tab}>
      <div className={styles.scroll}>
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
              isSelected={selected.includes(shot.id)}
              isSelecting={selected.length > 0}
              onSelect={(isRange) => selectShot(shot.id, isRange)}
              selectDisabled={isCapturing}
              onGo={async () => {
                if (await activateShot(shot.id)) refreshImage(shot.id);
              }}
            />
          ))}
        </ol>
        <button
          type="button"
          className={classNames(styles.addButton, { [styles.large]: isEmpty })}
          disabled={!!viewOnlyTip}
          title={viewOnlyTip || undefined}
          onClick={() => act('add', () => createShot())}
        >
          <AwesomeIcon icon={faPlus} size={12} />
          <FormattedMessage
            id="shots.add"
            defaultMessage="Add shot from current view"
          />
        </button>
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
      {selected.length > 0 && (
        <BulkActions
          count={selected.length}
          isAll={selected.length === shots.length}
          onSelectAll={() => setSelectedIds(new Set(shotIds))}
          onClear={clearSelection}
          onRender={renderSelected}
          onDelete={() =>
            act('delete_selected', () => {
              deleteShots(selected);
              clearSelection();
            })
          }
          isCapturing={isCapturing}
        />
      )}
    </div>
  );
};
