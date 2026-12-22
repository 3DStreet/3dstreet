import PropTypes from 'prop-types';
import classNames from 'classnames';
import posthog from 'posthog-js';
import { faCaretDown, faCaretRight } from '@fortawesome/free-solid-svg-icons';
import { AwesomeIcon } from '../elements/AwesomeIcon';
import EntityLabel from './EntityLabel';
import EntityLoadSheen from './EntityLoadSheen';
import VisibilityToggle from './VisibilityToggle';
import { LEVEL_INDENT_PX } from './dropLevels.js';
import { dataLayerEntities } from '../../lib/geo/dataLayers.js';

// A data layer under the Geospatial row (docs/geo-data-layers.md). Geography
// places it, so it has an eye but no drag handle or context menu.
const DataLayerRow = ({ entity, isSelected }) => (
  <div
    className={classNames('entity option', {
      active: isSelected,
      novisible: !entity.object3D.visible
    })}
    onClick={() => AFRAME.INSPECTOR.selectEntity(entity)}
  >
    <EntityLoadSheen entity={entity} />
    <span>
      <span style={{ width: `${LEVEL_INDENT_PX}px` }} />
      <span className="drag-handle non-draggable" />
      <span className="collapsespace" aria-hidden="true" />
      <EntityLabel entity={entity} />
      <span className="entityRowBar">
        <VisibilityToggle entity={entity} />
      </span>
    </span>
  </div>
);

DataLayerRow.propTypes = {
  entity: PropTypes.object.isRequired,
  isSelected: PropTypes.bool.isRequired
};

/**
 * A fixed row in the Scene tab's World section: something every scene has
 * exactly one of (#reference-layers, #environment). It selects like any other
 * row, so its controls are in the properties panel, but it cannot be moved,
 * renamed or removed, so it has no drag handle, context menu or eye. The
 * Geospatial row expands to the scene's data layers.
 */
const WorldRow = ({
  entityId,
  clickEvent,
  selectedEntity,
  isExpanded,
  onToggleExpanded
}) => {
  const entity = document.getElementById(entityId);
  if (!entity) return null;

  const dataLayers = dataLayerEntities(entity);
  const expanded = dataLayers.length > 0 && !!isExpanded?.(entity);

  const onClick = () => {
    posthog.capture(clickEvent, { source: 'scene_graph' });
    // Looked up again: loading a scene replaces the element.
    AFRAME.INSPECTOR.selectEntity(document.getElementById(entityId));
  };

  const onCaretClick = (event) => {
    event.stopPropagation();
    onToggleExpanded(entity);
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
          {dataLayers.length > 0 ? (
            <span
              className="collapsespace"
              role="button"
              aria-expanded={expanded}
              onClick={onCaretClick}
            >
              <AwesomeIcon
                icon={expanded ? faCaretDown : faCaretRight}
                size={16}
              />
            </span>
          ) : (
            <span className="collapsespace" aria-hidden="true" />
          )}
          <EntityLabel entity={entity} />
        </span>
      </div>
      {expanded &&
        dataLayers.map((layer) => (
          <DataLayerRow
            key={layer.object3D.uuid}
            entity={layer}
            isSelected={selectedEntity === layer}
          />
        ))}
    </div>
  );
};

WorldRow.propTypes = {
  entityId: PropTypes.string.isRequired,
  clickEvent: PropTypes.string.isRequired,
  selectedEntity: PropTypes.object,
  isExpanded: PropTypes.func,
  onToggleExpanded: PropTypes.func
};

export default WorldRow;
