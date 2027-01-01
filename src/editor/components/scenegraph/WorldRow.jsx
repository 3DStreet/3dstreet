import { useEffect, useState } from 'react';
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
import {
  NO_BASE_MAP,
  activatedGeo,
  currentBaseMap,
  updateGeo
} from '../../lib/geo/baseMaps.js';
import { showPropertiesOnClickAgain } from './clickAgain.js';
import BaseMapLabel from './BaseMapLabel';
import useStore from '@/store';

// A data layer under the Geospatial row (docs/geo-data-layers.md). Geography
// places it, so it has an eye but no drag handle or context menu.
const DataLayerRow = ({ entity, isSelected }) => (
  <div
    className={classNames('entity option', {
      active: isSelected,
      novisible: !entity.object3D.visible
    })}
    onClick={(event) => {
      showPropertiesOnClickAgain(event, isSelected);
      AFRAME.INSPECTOR.selectEntity(entity);
    }}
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

// The scene's one base map: a fixed row whose name and icon follow the choice.
// Selecting it shows the map choices (GeoSidebar).
const BaseMapRow = ({ geoEl, geo, isSelected }) => {
  const selectBaseMap = useStore((state) => state.selectBaseMap);
  const hasMap = currentBaseMap(geo).value !== NO_BASE_MAP;
  const visible = geo.mapVisible !== false;
  return (
    <div
      className={classNames('entity option', {
        active: isSelected,
        novisible: hasMap && !visible
      })}
      onClick={(event) => {
        showPropertiesOnClickAgain(event, isSelected);
        posthog.capture('base_map_row_clicked');
        selectBaseMap();
      }}
    >
      <span>
        <span style={{ width: `${LEVEL_INDENT_PX}px` }} />
        <span className="drag-handle non-draggable" />
        <span className="collapsespace" aria-hidden="true" />
        <BaseMapLabel geo={geo} />
        {hasMap && (
          <span className="entityRowBar">
            <VisibilityToggle
              visible={visible}
              onToggle={(value) => updateGeo(geoEl, 'mapVisible', value)}
            />
          </span>
        )}
      </span>
    </div>
  );
};

BaseMapRow.propTypes = {
  geoEl: PropTypes.object.isRequired,
  geo: PropTypes.object.isRequired,
  isSelected: PropTypes.bool.isRequired
};

/**
 * A fixed row in the Scene tab's World section: something every scene has
 * exactly one of (#reference-layers, #environment). It selects like any other
 * row, so its controls are in the properties panel, but it cannot be moved,
 * renamed or removed, so it has no drag handle, context menu or eye. The
 * Geospatial row expands to the scene's base map, once it has a location, and
 * its data layers.
 */
const WorldRow = ({
  entityId,
  clickEvent,
  selectedEntity,
  isExpanded,
  onToggleExpanded
}) => {
  const entity = document.getElementById(entityId);
  const baseMapSelected = useStore((state) => state.baseMapSelected);
  const [, forceUpdate] = useState({});

  // street-geo announces every change of its data, whoever made it.
  useEffect(() => {
    if (entityId !== 'reference-layers') return undefined;
    const sceneEl = document.querySelector('a-scene');
    const onGeoChange = () => forceUpdate({});
    sceneEl?.addEventListener('newGeo', onGeoChange);
    return () => sceneEl?.removeEventListener('newGeo', onGeoChange);
  }, [entityId]);

  if (!entity) return null;

  const dataLayers = dataLayerEntities(entity);
  const geo = activatedGeo(entity);
  const hasRows = !!geo || dataLayers.length > 0;
  const expanded = hasRows && !!isExpanded?.(entity);
  const isSelected = selectedEntity === entity;
  const isActive = isSelected && !(baseMapSelected && expanded);

  const onClick = (event) => {
    showPropertiesOnClickAgain(event, isActive);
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
          active: isActive
        })}
        onClick={onClick}
        data-tutorial={
          entityId === 'reference-layers' ? 'geospatial' : undefined
        }
      >
        <span>
          <span className="drag-handle non-draggable" />
          {hasRows ? (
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
      {expanded && geo && (
        <BaseMapRow
          geoEl={entity}
          geo={geo}
          isSelected={isSelected && baseMapSelected}
        />
      )}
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
