/* global AFRAME */
import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { ContextMenu, DropdownMenu } from 'radix-ui';
import { FormattedMessage, useIntl } from 'react-intl';
import {
  faEllipsisVertical,
  faHouse,
  faPlus
} from '@fortawesome/free-solid-svg-icons';
import useStore from '@/store';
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
 * Drag to reorder. The whole tab takes the drop, not only the rows: the browser
 * discards a release over anything that refuses it, such as the space between
 * two rows. The scene loop is held meanwhile, as native drag events wait for
 * the main thread and a heavy scene leaves them little of it.
 *
 * `gap` is where the shot would land (0 = before the first row), or null when
 * there is nothing to show.
 */
function useShotReorder(shots) {
  const listRef = useRef(null);
  const drag = useRef(null); // { id, release }
  const [gap, setGap] = useState(null);

  const end = () => {
    drag.current?.release?.();
    drag.current = null;
    setGap(null);
  };
  // Also when the list changes under the drag (undo, an agent): the browser
  // sends no dragend for a row that is gone.
  useEffect(() => end, [shots]);

  // The new index at this pointer height, or null where it would not move.
  const targetAt = (clientY) => {
    const gap = [...listRef.current.children].filter((row) => {
      const { top, height } = row.getBoundingClientRect();
      return clientY >= top + height / 2;
    }).length;
    const from = shots.findIndex((s) => s.id === drag.current.id);
    if (gap === from || gap === from + 1) return null;
    return { gap, index: gap > from ? gap - 1 : gap };
  };

  return {
    listRef,
    gap,
    start: (event, id) => {
      event.dataTransfer.setData(DRAG_TYPE, id);
      event.dataTransfer.effectAllowed = 'move';
      end();
      const loop = AFRAME.scenes[0]?.systems['render-on-demand'];
      drag.current = { id, release: loop?.hold() };
    },
    dropHandlers: {
      onDragOver: (event) => {
        if (!drag.current) return;
        event.preventDefault();
        setGap(targetAt(event.clientY)?.gap ?? null);
      },
      onDragLeave: (event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setGap(null);
      },
      onDrop: (event) => {
        if (!drag.current) return;
        event.preventDefault();
        const { id } = drag.current;
        const target = targetAt(event.clientY);
        end();
        if (target) act('reorder', () => reorderShot(id, target.index));
      },
      onDragEnd: end
    }
  };
}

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

const ShotRow = ({
  shot,
  index,
  image,
  isActive,
  dropSide,
  onDragStart,
  onGo
}) => {
  const [isRenaming, setIsRenaming] = useState(false);
  const rowRef = useRef(null);
  useEffect(() => {
    if (isActive) rowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [isActive]);

  // After the menu has closed, so its focus handling is done.
  const onRename = () => setTimeout(() => setIsRenaming(true));

  const row = (
    <li
      ref={rowRef}
      className={classNames(styles.row, {
        [styles.active]: isActive,
        [styles.dropBefore]: dropSide === 'before',
        [styles.dropAfter]: dropSide === 'after'
      })}
      draggable={!isRenaming}
      onDragStart={onDragStart}
    >
      <button
        type="button"
        className={styles.rowButton}
        onClick={() => act('activate', onGo)}
        onDoubleClick={() => setIsRenaming(true)}
        aria-label={shot.name}
        title={shot.name}
        aria-pressed={isActive}
      />
      <span className={styles.number}>{index + 1}</span>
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
  dropSide: PropTypes.oneOf(['before', 'after']),
  onDragStart: PropTypes.func.isRequired,
  onGo: PropTypes.func.isRequired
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
  const { listRef, gap, start, dropHandlers } = useShotReorder(shots);
  const dropSideOf = (index) => {
    if (gap === index) return 'before';
    const isLast = index === shots.length - 1;
    return isLast && gap === shots.length ? 'after' : undefined;
  };

  useEffect(
    () => (locationsVisible ? showShotLocations() : undefined),
    [locationsVisible]
  );

  const isEmpty = shots.length === 0;
  return (
    <div className={styles.tab} {...dropHandlers}>
      {isEmpty && (
        <p className={styles.empty}>
          <FormattedMessage
            id="story.empty"
            defaultMessage="Frame a view and add it as a shot. The scene opens at the first shot, and visitors press Next to see the others."
          />
        </p>
      )}
      <ol ref={listRef} className={styles.list}>
        {shots.map((shot, index) => (
          <ShotRow
            key={shot.id}
            shot={shot}
            index={index}
            image={images[shot.id]}
            isActive={shot.id === activeShotId}
            dropSide={dropSideOf(index)}
            onDragStart={(event) => start(event, shot.id)}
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
