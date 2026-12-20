import PropTypes from 'prop-types';
import classNames from 'classnames';
import posthog from 'posthog-js';
import EntityLabel from './EntityLabel';

/**
 * A fixed row in the Scene tab's World section: something every scene has
 * exactly one of (#reference-layers, #environment). It selects like any other
 * row, so its controls are in the properties panel, but it cannot be moved,
 * renamed or removed, so it has no drag handle, context menu or eye.
 */
const WorldRow = ({ entityId, clickEvent, selectedEntity }) => {
  const entity = document.getElementById(entityId);
  if (!entity) return null;

  const onClick = () => {
    posthog.capture(clickEvent, { source: 'scene_graph' });
    // Looked up again: loading a scene replaces the element.
    AFRAME.INSPECTOR.selectEntity(document.getElementById(entityId));
  };

  return (
    <div className="layer world-row">
      <div
        className={classNames('entity option', {
          active: selectedEntity === entity
        })}
        onClick={onClick}
      >
        <span>
          <span className="drag-handle non-draggable" />
          <span className="collapsespace" aria-hidden="true" />
          <EntityLabel entity={entity} />
        </span>
      </div>
    </div>
  );
};

WorldRow.propTypes = {
  entityId: PropTypes.string.isRequired,
  clickEvent: PropTypes.string.isRequired,
  selectedEntity: PropTypes.object
};

export default WorldRow;
