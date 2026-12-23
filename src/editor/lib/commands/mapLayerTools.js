/**
 * Terrain flattening and map layer visibility over WebMCP (#2225).
 *
 * In a field test, real terrain and trees in the Google 3D Tiles hid
 * the proposed pavement; the agent could not tell a missing shape from an
 * occluded one, nor use the flattening the editor already has (browser
 * review declined a generic componentAdd).
 *
 *   setShapeFlattening    a closed shape flattens the tiles inside its
 *                         outline (the `geo-flatten` component, as Add
 *                         Component → Flatten Terrain adds it). Scene-local:
 *                         nothing changes in the map data, and it reverses
 *                         when turned off.
 *   setMapLayerVisibility hide or show the map layer (street-geo.mapVisible,
 *                         the Base map row's eye) or set its opacity (the Geo
 *                         panel's slider), keeping the location,
 *                         the geographic frame and every coordinate.
 *   getMapLayers          the map layer's state.
 *
 * Every change is an editor command (undoable, saved with the scene).
 * `describeShapeFlattening` is what getShape reports.
 */
import { RefusedError, runAsOneUndoStep } from './oneUndoStep.js';
import { readMapReadiness } from '../geo/mapReadiness.js';
import { baseMapOpacity, baseMapType } from '../../../tested/base-map.js';

const GEO_SELECTOR = '#reference-layers[street-geo]';

function geoEl() {
  const el = document.querySelector(GEO_SELECTOR);
  if (!el || !el.getAttribute('street-geo')) {
    throw new Error(
      'The scene has no map layer (no geographic location). Call setLatLon first.'
    );
  }
  return el;
}

function shapeElOf(entityId) {
  if (typeof entityId !== 'string' || !entityId) {
    throw new Error('entityId: expected the id of a shape');
  }
  const el = document.getElementById(entityId);
  if (!el) throw new Error(`entityId: no entity "${entityId}"`);
  if (!el.hasAttribute('shape')) {
    throw new Error(
      `entityId: "${entityId}" is not a shape. setShapeFlattening is for closed drawn shapes (streets flatten under themselves already).`
    );
  }
  return el;
}

function shapeData(el) {
  const value = el.getAttribute('shape');
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return {};
    }
  }
  return value || {};
}

function flattenData(el) {
  const value = el.getAttribute('geo-flatten');
  if (value === null || value === undefined || value === false) return null;
  if (typeof value === 'object') return value;
  // A plain attribute string (tests, or before the component initialised).
  return { enabled: !/enabled:\s*false/.test(String(value)) };
}

const isHidden = (el) => el.getAttribute('visible') === false;

function hiddenAncestor(el) {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (p.id === 'street-container') return null;
    if (p.isEntity !== false && p.getAttribute?.('visible') === false) {
      return p;
    }
  }
  return null;
}

/**
 * Flush any deferred rAF `shape.rederive()` so freshly created or freshly
 * closed shapes have an up-to-date flatten ring before we check it.
 */
function shapeRingStatus(el) {
  const shapeComp = el.components?.shape;
  if (!shapeComp) return { hasComponent: false, vertexCount: null, ring: null };
  if (shapeComp.rafId !== null && typeof shapeComp.rederive === 'function') {
    cancelAnimationFrame(shapeComp.rafId);
    shapeComp.rafId = null;
    shapeComp.rederive();
  }
  const vertexCount =
    typeof shapeComp.getVertexEls === 'function'
      ? shapeComp.getVertexEls().length
      : el.querySelectorAll(':scope > [shape-vertex]').length;
  return {
    hasComponent: true,
    vertexCount,
    ring: shapeComp.getFlattenRing?.() ?? null
  };
}

/**
 * The flattening state of shape `el`: configured (the component is on) and
 * effective (it flattens the tiles right now), with why not.
 */
export function describeShapeFlattening(el) {
  const data = flattenData(el);
  const configured = !!data && data.enabled !== false;
  const reasons = [];
  if (!configured) {
    return {
      configured: false,
      hasComponent: !!data,
      effective: false,
      reasons: [data ? 'disabled on this shape' : 'not set on this shape']
    };
  }
  const shape = shapeData(el);
  const component = el.components?.['geo-flatten'];
  const ringStatus = shapeRingStatus(el);
  if (!shape.closed) {
    reasons.push('the shape is open: only closed shapes flatten');
  } else if (ringStatus.hasComponent && !ringStatus.ring) {
    reasons.push(
      ringStatus.vertexCount !== null && ringStatus.vertexCount < 3
        ? 'the shape needs at least 3 vertices to have an interior to flatten'
        : 'the outline crosses itself, so it has no interior to flatten'
    );
  }
  if (component?.suspensionOwners?.size) {
    reasons.push('suspended while the shape is being placed');
  }
  const geoElement = document.querySelector(GEO_SELECTOR);
  const geo = geoElement?.getAttribute('street-geo');
  if (!geo) reasons.push('the scene has no map layer');
  else {
    if (geo.maps !== 'google3d') {
      reasons.push(
        `flattening applies to Google 3D Tiles only (map layer is "${geo.maps}")`
      );
    }
    if (geo.enableFlattening === false) {
      reasons.push(
        'terrain flattening is off for the whole scene (Geo panel; street-geo.enableFlattening)'
      );
    }
    if (baseMapOpacity(geo) <= 0) reasons.push('the map layer is hidden');
    const aerial = geoElement.querySelector('[google-maps-aerial]')
      ?.components?.['google-maps-aerial'];
    if (geo.maps === 'google3d' && !aerial?.tiles?.root) {
      reasons.push('the map tiles have not loaded yet');
    } else if (
      component &&
      aerial?.flattenEntries &&
      !aerial.flattenEntries.has(component) &&
      reasons.length === 0
    ) {
      reasons.push('not applied to the tiles yet (retry in a moment)');
    }
  }
  const hiddenBy = isHidden(el) ? el : hiddenAncestor(el);
  return {
    configured: true,
    hasComponent: true,
    effective: reasons.length === 0,
    reasons,
    ...(hiddenBy
      ? {
          note: `The shape is hidden${hiddenBy === el ? '' : ` (by its group "${hiddenBy.getAttribute('data-layer-name') || hiddenBy.id}")`}; hiding does not stop flattening.`
        }
      : {})
  };
}

const INVISIBLE_FOOTPRINT = {
  lineWidth: 0,
  fillOpacity: 0,
  fillPattern: 'none'
};

/** `setShapeFlattening` */
export async function setShapeFlatteningHandler(args = {}) {
  const el = shapeElOf(args.entityId);
  if (typeof args.enabled !== 'boolean') {
    throw new Error('enabled: expected true or false');
  }
  if (
    args.invisibleFootprint !== undefined &&
    typeof args.invisibleFootprint !== 'boolean'
  ) {
    throw new Error('invisibleFootprint: expected true or false');
  }
  const shape = shapeData(el);
  if (args.enabled && !shape.closed) {
    throw new Error(
      `"${el.id}" is an open path: only a closed shape has an interior to flatten. Close it first (shapeUpdate { "closed": true }), or draw the footprint as a closed shape.`
    );
  }
  const ringStatus = args.enabled ? shapeRingStatus(el) : null;
  if (args.enabled && ringStatus?.hasComponent && !ringStatus.ring) {
    if (ringStatus.vertexCount !== null && ringStatus.vertexCount < 3) {
      throw new Error(
        `"${el.id}" has fewer than 3 vertices, so it has no interior to flatten. Add vertices with shapeUpdate first.`
      );
    }
    throw new Error(
      `"${el.id}" crosses itself, so it has no interior to flatten. Fix its vertices with shapeUpdate first.`
    );
  }
  const data = flattenData(el);
  const tuples = [];
  if (args.enabled && !data) {
    // As Add Component → Flatten Terrain does (the mode is ignored for shapes).
    tuples.push([
      'componentadd',
      { entity: el, component: 'geo-flatten', value: '' }
    ]);
  } else if (data && (data.enabled !== false) !== args.enabled) {
    tuples.push([
      'entityupdate',
      {
        entity: el,
        component: 'geo-flatten',
        property: 'enabled',
        value: args.enabled,
        noSelectEntity: true
      }
    ]);
  }
  if (args.invisibleFootprint) {
    for (const [key, value] of Object.entries(INVISIBLE_FOOTPRINT)) {
      if (shape[key] !== value) {
        tuples.push([
          'entityupdate',
          {
            entity: el,
            component: 'shape',
            property: key,
            value,
            noSelectEntity: true
          }
        ]);
      }
    }
  }
  const warnings = [];
  try {
    const outcome = await runAsOneUndoStep(tuples, {
      name: args.enabled ? 'Flatten terrain' : 'Stop flattening terrain'
    });
    if (outcome === 'timeout') warnings.push('the change is still applying');
  } catch (error) {
    if (error instanceof RefusedError) {
      throw new Error(`setShapeFlattening refused: ${error.message}`);
    }
    throw error;
  }
  return {
    entityId: el.id,
    changes: tuples.length,
    flattening: describeShapeFlattening(el),
    warnings,
    note: 'Flattening lowers the map tiles inside the outline to the height of its first vertex. It only changes this scene (the map data is untouched) and reverses when disabled, undone, or the shape is deleted. Hiding the shape keeps it flattening.'
  };
}

/** The map layer's state, as getMapLayers and setMapLayerVisibility report it. */
export function describeMapLayers() {
  const el = geoEl();
  const geo = el.getAttribute('street-geo');
  const readiness = readMapReadiness();
  return {
    mapType: baseMapType(geo),
    visible: baseMapOpacity(geo) > 0,
    opacityPercent: geo.opacity,
    location: {
      latitude: geo.latitude,
      longitude: geo.longitude,
      ellipsoidalHeight: Number.isFinite(geo.ellipsoidalHeight)
        ? geo.ellipsoidalHeight
        : null
    },
    flatteningEnabled: geo.enableFlattening !== false,
    flatteningVolumes:
      document
        .querySelector('a-scene')
        ?.systems?.['geo-flatten']?.getActiveComponents().length ?? null,
    coordinateFrameReady: readiness.coordinateFrame.ready,
    tiles: readiness.tiles.map((t) => ({ layer: t.layer, state: t.state }))
  };
}

/** `setMapLayerVisibility` */
export async function setMapLayerVisibilityHandler(args = {}) {
  const el = geoEl();
  const geo = el.getAttribute('street-geo');
  if (args.visible === undefined && args.opacity === undefined) {
    throw new Error('Give visible (true/false) and/or opacity (0-100).');
  }
  if (args.visible !== undefined && typeof args.visible !== 'boolean') {
    throw new Error('visible: expected true or false');
  }
  let opacity;
  if (args.opacity !== undefined) {
    opacity = Number(args.opacity);
    if (!Number.isFinite(opacity) || opacity < 0 || opacity > 100) {
      throw new Error('opacity: expected a number from 0 to 100 (percent)');
    }
  }
  if (args.visible === false && opacity > 0) {
    throw new Error(
      'visible false hides the layer; do not pass a positive opacity with it.'
    );
  }
  if (args.visible === true && opacity === 0) {
    throw new Error('visible true needs an opacity above 0.');
  }
  const changes = {};
  if (args.visible === false) {
    if (geo.mapVisible !== false) changes.mapVisible = false;
  } else {
    // A layer at opacity 0 is as hidden as one that is switched off.
    if (args.visible === true && opacity === undefined && geo.opacity <= 0) {
      opacity = 100;
    }
    if (opacity !== undefined && opacity !== geo.opacity) {
      changes.opacity = opacity;
    }
    if (geo.mapVisible === false && opacity !== 0) changes.mapVisible = true;
  }
  const before = {
    latitude: geo.latitude,
    longitude: geo.longitude,
    ellipsoidalHeight: geo.ellipsoidalHeight
  };
  const shown = baseMapOpacity({ ...geo, ...changes }) > 0;
  const tuples = Object.entries(changes).map(([property, value]) => [
    'entityupdate',
    {
      entity: el,
      component: 'street-geo',
      property,
      value,
      noSelectEntity: true
    }
  ]);
  try {
    await runAsOneUndoStep(tuples, {
      name: shown ? 'Show map layer' : 'Hide map layer'
    });
  } catch (error) {
    if (error instanceof RefusedError) {
      throw new Error(`setMapLayerVisibility refused: ${error.message}`);
    }
    throw error;
  }
  const after = el.getAttribute('street-geo');
  const unchanged =
    after.latitude === before.latitude &&
    after.longitude === before.longitude &&
    (after.ellipsoidalHeight === before.ellipsoidalHeight ||
      (Number.isNaN(after.ellipsoidalHeight) &&
        Number.isNaN(before.ellipsoidalHeight)));
  return {
    ...describeMapLayers(),
    changes: tuples.length,
    locationPreserved: unchanged,
    note: shown
      ? 'Map shown. Tiles for the current view reload; takeSnapshot waits for them in geospatial scenes.'
      : 'Map hidden: the location, geographic frame and every scene coordinate are unchanged; tiles stop loading while hidden. Shapes and streets stay where they are. Show it again with setMapLayerVisibility { "visible": true } (or undo).'
  };
}

export const mapLayerReadTools = [
  {
    name: 'getMapLayers',
    description:
      "Read the map layer: type (google3d, tiles2d, osm3d, none), visible and opacity, the location (unchanged by hiding), whether scene-wide terrain flattening is on and how many flattening volumes are active, coordinate-frame readiness and each tile layer's loading state.",
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler: describeMapLayers
  }
];

export const mapLayerWriteTools = [
  {
    name: 'setShapeFlattening',
    description:
      "Turn terrain flattening on or off for a CLOSED shape: the Google 3D Tiles inside its outline (terrain, trees, cars, buildings) are pressed down to the height of the shape's first vertex, so proposed pavement drawn there is no longer hidden by real terrain. Scene-local and reversible: the map data is untouched; disabling, undo or deleting the shape restores the tiles. The footprint is exactly the shape's outline (getShape areaM2), nothing around it. Open paths are refused. invisibleFootprint: true also removes the shape's painted fill and outline (lineWidth 0, fillOpacity 0, fillPattern none), leaving only the flattening; hiding the shape or its group also keeps it flattening — disable it here to stop. One undo step. Returns the configured and effective state (getShape reports the same).",
    inputSchema: {
      type: 'object',
      properties: {
        entityId: { type: 'string', description: 'A closed shape entity id' },
        enabled: {
          type: 'boolean',
          description: 'Flatten (true) or stop (false)'
        },
        invisibleFootprint: {
          type: 'boolean',
          description:
            'Also make the shape an invisible footprint: no painted fill or outline.'
        }
      },
      required: ['entityId', 'enabled']
    },
    handler: setShapeFlatteningHandler
  },
  {
    name: 'setMapLayerVisibility',
    description:
      "Hide or show the map layer (Google 3D Tiles or 2D basemap), or set its opacity, as the Base map row's eye and the Geo panel's opacity slider do: one undo step, saved with the scene. Hiding keeps the location, the geographic frame and every shape and street coordinate (wgs84 tools keep working once the tiles have loaded once). Use it to tell an occluded shape from a missing one, or to compare design-only and map views. Hiding keeps the layer's opacity for when it is shown again; a positive opacity also shows a hidden layer.",
    inputSchema: {
      type: 'object',
      properties: {
        visible: {
          type: 'boolean',
          description: 'Show (true) or hide (false)'
        },
        opacity: {
          type: 'number',
          description: 'Optional opacity in percent, 0-100 (0 hides).'
        }
      },
      required: []
    },
    handler: setMapLayerVisibilityHandler
  }
];
