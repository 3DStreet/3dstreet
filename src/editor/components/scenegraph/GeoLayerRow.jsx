import PropTypes from 'prop-types';
import classNames from 'classnames';
import posthog from 'posthog-js';
import EntityLabel from './EntityLabel';

/**
 * The geospatial layer (#reference-layers) as a fixed row above the scene's
 * own layers. It selects like any other row, so its controls (GeoSidebar) are
 * in the properties panel, but it cannot be moved, renamed or removed, so it
 * has no drag handle, context menu or eye ("No Map" hides it).
 */
const GeoLayerRow = ({ selectedEntity }) => {
  const entity = document.getElementById('reference-layers');
  if (!entity) return null;

  const onClick = () => {
    posthog.capture('geo_layer_clicked', { source: 'scene_graph' });
    // Looked up again: loading a scene replaces the element.
    AFRAME.INSPECTOR.selectEntity(document.getElementById('reference-layers'));
  };

  return (
    <div className="layer layer-pinned">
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

GeoLayerRow.propTypes = {
  selectedEntity: PropTypes.object
};

export default GeoLayerRow;
