/**
 * One quiet line above the action bar: what is selected, and what the mouse
 * will do. Rendered by the ActionBar, which knows the tool in use. See
 * docs/status-bar.md.
 */
import { useEffect, useReducer, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import Events from '../../../lib/Events';
import {
  getEntityDisplayName,
  getEntityIcon,
  isManagedStreetSegment
} from '../../../lib/entity';
import { isUserGroup } from '../../../lib/groups/groupModel.js';
import { NO_SCALE } from '@/tested/transform-kinds.js';
import { useStatusBarStore } from '../../../lib/statusBar/statusBarStore.js';
import { useTutorialStore } from '../../../lib/tutorials/tutorialStore.js';
import { statusFor } from './statusFor.js';
import { actions, statusMessages } from './messages.js';
import styles from './StatusBar.module.scss';

// Moving across a scene passes over the gaps between things; without a pause
// the line would flicker back at every one.
const LEAVE_MS = 150;

/** What a click would select, as the hover box shows it. */
function useHoveredEntity() {
  const [hovered, setHovered] = useState(null);
  useEffect(() => {
    let timer = null;
    const onEnter = (el) => {
      clearTimeout(timer);
      setHovered({
        el,
        opensGroup: !!AFRAME.INSPECTOR?.groupScope?.hoverOpens
      });
    };
    const onLeave = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setHovered(null), LEAVE_MS);
    };
    Events.on('raycastermouseenter', onEnter);
    Events.on('raycastermouseleave', onLeave);
    return () => {
      clearTimeout(timer);
      Events.off('raycastermouseenter', onEnter);
      Events.off('raycastermouseleave', onLeave);
    };
  }, []);
  return hovered;
}

/** Whether the mouse is on a gizmo handle or drags one (viewport.js). */
function useGizmoHandle() {
  const [handle, setHandle] = useState(null);
  useEffect(() => {
    Events.on('gizmohandlechange', setHandle);
    return () => Events.off('gizmohandlechange', setHandle);
  }, []);
  return handle;
}

const Line = ({ tool, mode, selectedEntity, canMove }) => {
  const intl = useIntl();
  const hovered = useHoveredEntity();
  const handle = useGizmoHandle();
  // A rename changes the entity, not the selection.
  const [, refresh] = useReducer((count) => count + 1, 0);
  useEffect(() => {
    Events.on('historychanged', refresh);
    return () => Events.off('historychanged', refresh);
  }, []);

  const selected = selectedEntity?.isScene ? null : selectedEntity;
  // Those that can't be resized keep the move handles in scale mode.
  const isUnscalable =
    selected?.hasAttribute(NO_SCALE) || isUserGroup(selected);
  const action = statusFor({
    tool,
    mode: mode === 'scale' && isUnscalable ? 'translate' : mode,
    selected: !!selected,
    hover: !hovered
      ? null
      : hovered.el !== selected
        ? 'other'
        : hovered.opensGroup
          ? 'group'
          : 'selected',
    handle,
    isLane: isManagedStreetSegment(selected),
    canMove
  });

  return (
    <div
      className={styles.bar}
      role="group"
      aria-label={intl.formatMessage(statusMessages.label)}
    >
      <span className={styles.selection}>
        {selected ? (
          <>
            <span className={styles.icon}>{getEntityIcon(selected)}</span>
            <span className={styles.name}>
              {getEntityDisplayName(selected)}
            </span>
          </>
        ) : (
          <FormattedMessage {...statusMessages.nothing} />
        )}
      </span>
      <span className={styles.action}>
        <FormattedMessage
          {...actions[action]}
          values={{ name: hovered ? getEntityDisplayName(hovered.el) : '' }}
        />
      </span>
    </div>
  );
};

export const StatusBar = (props) => {
  const visible = useStatusBarStore((state) => state.visible);
  // The tutorial strip takes the same place, and says more.
  const inTutorial = useTutorialStore((state) => !!state.active);
  return visible && !inTutorial ? <Line {...props} /> : null;
};
