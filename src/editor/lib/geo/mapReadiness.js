/**
 * Map readiness for AI tools (#2224): what an agent may rely on, reported as
 * separate layers, because they become true at different times and mean
 * different things.
 *
 *   coordinateFrame  scene ↔ lat/lon conversion works (getGeoFrame: a
 *                    location, Google 3D Tiles, the elevation, the tileset
 *                    root). Needed by wgs84 shapes and getGeoContext. Does
 *                    not depend on the camera.
 *   elevation        the location's ground height was looked up
 *                    (street-geo.ellipsoidalHeight): the geospatial feature
 *                    is activated.
 *   tiles            per map layer (Google 3D Tiles, the 2D basemap): what
 *                    the CURRENT camera sees has finished loading. Any camera
 *                    change invalidates it until the tiles for the new view
 *                    have loaded and stayed idle for `settleMs`.
 *   flattening       every active geo-flatten volume is applied to the tiles
 *                    (or flattening is off).
 *
 * `visual.ready` = tiles and flattening ready for this camera pose: what a
 * capture needs. `readMapReadiness` is a synchronous sample; `waitForMapReady`
 * polls it, bounded, and reports a timeout and the incomplete layers rather
 * than throwing.
 */
import { GeoFrameError, getGeoFrame } from './geoFrame.js';
import { baseMapOpacity, baseMapType } from '../../../tested/base-map.js';
import { isCityShown, livingCityEntities } from './dataLayers.js';
import { isStreetFootprint } from '../../../living/settings.js';

export const DEFAULT_SETTLE_MS = 400;
export const POLL_MS = 100;
export const MAX_WAIT_MS = 30000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A string that changes whenever the active camera's view changes. */
export function cameraSignature(camera) {
  if (!camera) return 'no-camera';
  camera.updateMatrixWorld?.(true);
  const parts = [];
  const push = (elements) => {
    for (const v of elements || []) parts.push(Math.round(v * 1e4));
  };
  push(camera.matrixWorld?.elements);
  push(camera.projectionMatrix?.elements);
  return parts.join(',');
}

// Per camera: the pose the previous sample saw, and since when it has not
// changed (a pose an agent has not been told about is never "ready"). Kept
// per camera so sampling a diagnostic capture camera (#2226) does not reset
// the editor camera's settle time, or the other way round.
let signatures = new WeakMap();
let noCameraState = { signature: null, since: 0 };

/** Test hook: forget the previous samples. */
export function resetMapReadinessState() {
  signatures = new WeakMap();
  noCameraState = { signature: null, since: 0 };
}

function stillSince(camera, signature, now) {
  let state = camera ? signatures.get(camera) : noCameraState;
  if (!state) {
    state = { signature: null, since: 0 };
    signatures.set(camera, state);
  }
  if (state.signature !== signature) {
    state.signature = signature;
    state.since = now;
  }
  return now - state.since;
}

function geoElement(doc) {
  return doc.querySelector('#reference-layers[street-geo]');
}

function frameState() {
  try {
    getGeoFrame();
    return { ready: true };
  } catch (error) {
    if (!(error instanceof GeoFrameError)) throw error;
    return { ready: false, reason: error.reason, message: error.message };
  }
}

/** Tile-loading state of one TilesRenderer-backed layer. */
export function describeTileLayer(layer, name, el, opacity) {
  const tiles = layer?.tiles;
  const hidden = opacity <= 0 || el?.getAttribute?.('visible') === false;
  if (hidden) {
    // An invisible layer stops updating (google-maps-aerial / tiled-basemap
    // tick): nothing loads, and nothing of it is drawn.
    return { layer: name, state: 'hidden', ready: true, visible: false };
  }
  if (!tiles) {
    return { layer: name, state: 'not-mounted', ready: false, visible: true };
  }
  const stats = tiles.stats || {};
  const loading =
    (stats.queued || 0) + (stats.downloading || 0) + (stats.parsing || 0);
  const out = {
    layer: name,
    visible: true,
    rootLoaded: !!tiles.root,
    loadProgress: Math.round((tiles.loadProgress ?? 0) * 1000) / 1000,
    loading,
    failed: stats.failed || 0,
    visibleTiles: stats.visible ?? null
  };
  if (!tiles.root) return { ...out, state: 'loading-root', ready: false };
  if (tiles.isLoading || loading > 0 || layer.preparing) {
    return { ...out, state: 'loading', ready: false };
  }
  return {
    ...out,
    state: out.failed ? 'idle-with-failures' : 'idle',
    ready: true
  };
}

function flatteningState(geo, aerial, doc, fittedStreets) {
  const sceneEl = doc.querySelector('a-scene');
  const system = sceneEl?.systems?.['geo-flatten'];
  const active = system ? system.getActiveComponents() : [];
  if (!geo.enableFlattening) {
    return { enabled: false, ready: true, activeVolumes: active.length };
  }
  if (fittedStreets) {
    const applicable = active.filter(
      (c) => isStreetFootprint(c) && c.getFlattenMesh()
    );
    const applied = applicable.filter((c) => fittedStreets.has(c.el)).length;
    return {
      enabled: true,
      ready: applied === applicable.length && applied === fittedStreets.size,
      activeVolumes: active.length,
      appliedVolumes: applied,
      unapplicableVolumes: active.length - applicable.length
    };
  }
  if (!aerial) {
    return {
      enabled: true,
      ready: true,
      activeVolumes: active.length,
      appliedVolumes: 0,
      note: 'No terrain layer that supports flattening is shown.'
    };
  }
  const entries = aerial.flattenEntries;
  const applied = entries ? entries.size : 0;
  let pending = 0;
  entries?.forEach((entry) => entry.pendingUpdate && pending++);
  // An active geo-flatten component with no mesh (e.g. an open or self-crossing
  // shape) can never be added to flattenEntries and keeps flattenRegistryDirty
  // true on every tick. Wait for every applicable volume rather than hanging.
  const applicable = active.filter(
    (c) => typeof c.getFlattenMesh !== 'function' || !!c.getFlattenMesh()
  );
  const unapplicableCount = active.length - applicable.length;
  const allApplicableIn =
    !!entries &&
    entries.size === applicable.length &&
    applicable.every((c) => entries.has(c));
  const ready =
    pending === 0 &&
    (unapplicableCount === 0
      ? !aerial.flattenRegistryDirty && applied === active.length
      : allApplicableIn);
  return {
    enabled: true,
    ready,
    activeVolumes: active.length,
    appliedVolumes: applied,
    pendingUpdates: pending,
    ...(unapplicableCount > 0 ? { unapplicableVolumes: unapplicableCount } : {})
  };
}

/**
 * One synchronous sample. `now` and `camera` are injectable for tests.
 */
export function readMapReadiness({
  doc = document,
  now = Date.now(),
  camera = doc.querySelector('a-scene')?.camera,
  settleMs = DEFAULT_SETTLE_MS
} = {}) {
  const cameraStillMs = stillSince(camera, cameraSignature(camera), now);

  const geoEl = geoElement(doc);
  const geo = geoEl?.getAttribute('street-geo');
  if (!geo) {
    return {
      geospatial: false,
      mapType: null,
      coordinateFrame: { ready: false, reason: 'no-location' },
      elevation: { ready: false, reason: 'no-location' },
      tiles: [],
      flattening: { enabled: false, ready: true },
      visual: { ready: true, note: 'No map layer: nothing to wait for.' }
    };
  }
  const mapType = baseMapType(geo);
  const opacity = baseMapOpacity(geo);
  const elevation = Number.isFinite(geo.ellipsoidalHeight)
    ? { ready: true, ellipsoidalHeight: geo.ellipsoidalHeight }
    : { ready: false, reason: 'not-activated' };

  if (!elevation.ready) {
    // Located but not activated: street-geo mounts no map layer until the
    // elevation lookup has run, so no tile will ever load. Nothing to wait
    // for; coordinate conversion is unavailable (getGeoFrame says why).
    return {
      geospatial: false,
      mapType,
      layerOpacity: opacity,
      coordinateFrame: frameState(),
      elevation,
      tiles: [],
      flattening: { enabled: geo.enableFlattening !== false, ready: true },
      visual: {
        ready: true,
        incomplete: [],
        note: 'The location is not activated (no elevation yet), so no map layer is shown. Call setLatLon to activate it.'
      }
    };
  }
  const aerialEl = geoEl.querySelector('[google-maps-aerial]');
  const aerial = aerialEl?.components?.['google-maps-aerial'] || null;
  const tiles = [];
  if (mapType === 'google3d') {
    tiles.push(describeTileLayer(aerial, 'google3d', aerialEl, opacity));
  }
  let fittedStreets = null;
  for (const el of livingCityEntities(geoEl)) {
    const { layer, info, data } = el.components['geo-layer'];
    if (info?.status === 'failed' || info?.status === 'outside') {
      // Nothing of it is going to arrive.
      tiles.push({
        layer: data.source,
        state: info.status,
        ready: true,
        visible: false
      });
      continue;
    }
    tiles.push(describeTileLayer(layer, data.source, el, data.opacity));
    if (isCityShown(el)) fittedStreets = layer?.fittedStreets ?? null;
  }
  geoEl.querySelectorAll('[tiled-basemap]').forEach((el) => {
    tiles.push(
      describeTileLayer(
        el.components?.['tiled-basemap'],
        el.id || 'basemap',
        el,
        opacity
      )
    );
  });

  if (!tiles.length && geoEl.components?.['street-geo']?.loadingMapLayers) {
    // The map layers' code is still downloading (street-geo).
    tiles.push(describeTileLayer(null, mapType, null, opacity));
  }

  const flattening = flatteningState(
    geo,
    mapType === 'google3d' && opacity > 0 ? aerial : null,
    doc,
    fittedStreets
  );
  const incomplete = [
    ...tiles.filter((t) => !t.ready).map((t) => `tiles:${t.layer}`),
    ...(flattening.ready ? [] : ['flattening'])
  ];
  const settled = cameraStillMs >= settleMs;
  if (incomplete.length === 0 && !settled) incomplete.push('camera-settling');
  return {
    geospatial: mapType !== 'none' || tiles.length > 0,
    mapType,
    layerOpacity: opacity,
    coordinateFrame:
      mapType === 'google3d'
        ? frameState()
        : {
            ready: false,
            reason: 'not-google3d',
            message: `Geographic conversion needs the Google 3D Tiles layer (street-geo.maps is '${mapType}').`
          },
    elevation,
    tiles,
    flattening,
    visual: {
      ready: incomplete.length === 0,
      incomplete,
      cameraStillMs,
      note: 'Valid for the current camera pose only: any camera change makes it false until the new view has loaded.'
    }
  };
}

/**
 * Poll until the current view is ready, or `timeoutMs`. Never throws for a
 * timeout: returns the last sample with `timedOut` and `waitedMs`.
 */
export async function waitForMapReady({
  timeoutMs = 10000,
  settleMs = DEFAULT_SETTLE_MS,
  doc = document,
  camera
} = {}) {
  const limit = Math.min(Math.max(0, timeoutMs), MAX_WAIT_MS);
  const t0 = Date.now();
  // `camera` omitted = the scene's active camera at each sample.
  const opts = () => (camera ? { doc, settleMs, camera } : { doc, settleMs });
  let sample = readMapReadiness(opts());
  while (!sample.visual.ready && Date.now() - t0 < limit) {
    await sleep(POLL_MS);
    sample = readMapReadiness(opts());
  }
  return {
    ...sample,
    timedOut: !sample.visual.ready,
    waitedMs: Date.now() - t0
  };
}
