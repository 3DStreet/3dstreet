/* global STREET */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// #2224 map readiness (coordinate frame, elevation, tiles, flattening, and
// camera invalidation) and #2225 setShapeFlattening / setMapLayerVisibility,
// through the real commands and History (the placement harness).

const { mountPlacementScene, entityIn } =
  await import('./groups/_placementHarness.js');
const { registerJsonComponents, withJsonComponents } =
  await import('./mcp/_jsonComponents.js');
const { readMapReadiness, waitForMapReady, resetMapReadinessState } =
  await import('@/editor/lib/geo/mapReadiness.js');
const {
  describeShapeFlattening,
  setMapLayerVisibilityHandler,
  setShapeFlatteningHandler
} = await import('@/editor/lib/commands/mapLayerTools.js');
const { getShapeHandler } = await import('@/editor/lib/commands/shapeTools.js');
const { listMCPTools, getWebMCPAnnotations } =
  await import('@/editor/lib/mcp/dispatch.js');

const TEST_SITE = {
  maps: 'google3d',
  latitude: 40.0123,
  longitude: -100.0456,
  ellipsoidalHeight: 1480,
  enableFlattening: true,
  opacity: 100
};

let scene;
let geo;
let aerial;
let flattenSystem;

function fakeTiles(overrides = {}) {
  return {
    root: {},
    isLoading: false,
    loadProgress: 1,
    stats: { queued: 0, downloading: 0, parsing: 0, failed: 0, visible: 12 },
    group: new THREE.Group(),
    ellipsoid: {},
    ...overrides
  };
}

function mountGeo(data = TEST_SITE) {
  geo = withJsonComponents(
    entityIn(scene.sceneEl, { id: 'reference-layers' }),
    ['street-geo']
  );
  geo.setAttribute('street-geo', { ...data });
  const aerialEl = entityIn(geo, { id: 'google3d' });
  aerialEl.setAttribute('google-maps-aerial', '');
  aerial = {
    tiles: fakeTiles(),
    flattenEntries: new Map(),
    flattenRegistryDirty: false
  };
  aerialEl.components['google-maps-aerial'] = aerial;
  return geo;
}

function shape(id, { closed = true } = {}) {
  const el = withJsonComponents(entityIn(scene.root, { id }), [
    'shape',
    'geo-flatten'
  ]);
  el.setAttribute('shape', { closed, fillOpacity: 40, lineWidth: 0.15 });
  return el;
}

beforeEach(() => {
  scene = mountPlacementScene();
  registerJsonComponents(['shape', 'geo-flatten', 'street-geo']);
  flattenSystem = {
    active: [],
    getActiveComponents: () => flattenSystem.active
  };
  scene.sceneEl.systems = { 'geo-flatten': flattenSystem };
  scene.sceneEl.camera = scene.camera;
  STREET.utils = { getCurrentSceneId: () => null };
  resetMapReadinessState();
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('map readiness', () => {
  it('waits for staged Boston tiles, shading and streets without claiming an elevation lookup', () => {
    mountGeo({ ...TEST_SITE, maps: 'none', ellipsoidalHeight: null });
    const component = {};
    geo.components['street-geo'] = component;
    component.livingPreview = { latitude: 42.3554, longitude: -71.0605 };
    const living = entityIn(geo, { id: 'preview' });
    component.living = living;
    const sample = () => readMapReadiness({ settleMs: 0 });
    expect(sample().visual.incomplete).toEqual(['tiles:living']);
    const layer = {
      tiles: fakeTiles(),
      preparing: true,
      fittedStreets: new Set()
    };
    living.components['geo-layer'] = { layer };
    geo.setAttribute('street-geo', {
      ...TEST_SITE,
      maps: 'living',
      ellipsoidalHeight: null
    });
    expect(sample()).toMatchObject({
      geospatial: true,
      mapType: 'living',
      elevation: { ready: false, reason: 'not-activated' },
      coordinateFrame: { ready: false },
      tiles: [{ layer: 'living', ready: false, state: 'loading' }],
      visual: { ready: false }
    });
    layer.preparing = false;
    layer.tiles.stats.downloading = 1;
    expect(sample().visual.ready).toBe(false);
    layer.tiles.stats.downloading = 0;
    const street = document.createElement('div');
    street.setAttribute('managed-street', '');
    flattenSystem.active = [
      { data: { mode: 'auto' }, el: street, getFlattenMesh: () => ({}) },
      { data: { mode: 'mesh' } }
    ];
    expect(sample().visual.incomplete).toEqual(['flattening']);
    layer.fittedStreets.add(street);
    expect(sample()).toMatchObject({
      flattening: {
        activeVolumes: 2,
        appliedVolumes: 1,
        unapplicableVolumes: 1
      },
      visual: { ready: true }
    });
    flattenSystem.active = [];
    expect(sample().visual.ready).toBe(false);
    layer.fittedStreets.clear();
    expect(sample().visual.ready).toBe(true);
    component.living = null;
    geo.setAttribute('street-geo', {
      ...TEST_SITE,
      maps: 'living',
      ellipsoidalHeight: null,
      mapVisible: false
    });
    expect(sample()).toMatchObject({
      visual: { ready: true },
      tiles: [{ layer: 'living', state: 'hidden' }]
    });
  });

  it('reports each layer separately, and nothing to wait for without a map', () => {
    expect(readMapReadiness()).toMatchObject({
      geospatial: false,
      coordinateFrame: { ready: false, reason: 'no-location' },
      visual: { ready: true }
    });
    mountGeo({ ...TEST_SITE, ellipsoidalHeight: null });
    const located = readMapReadiness({ now: 0 });
    expect(located.elevation).toEqual({
      ready: false,
      reason: 'not-activated'
    });
    expect(located.coordinateFrame).toMatchObject({
      ready: false,
      reason: 'not-activated'
    });
    // No map layer mounts before activation: nothing to wait for.
    expect(located.visual.ready).toBe(true);

    document.getElementById('reference-layers').remove();
    mountGeo();
    aerial.tiles = fakeTiles({ root: null, isLoading: true });
    const r = readMapReadiness({ now: 0 });
    expect(r.coordinateFrame).toMatchObject({
      ready: false,
      reason: 'tiles-loading'
    });
    expect(r.tiles[0]).toMatchObject({
      layer: 'google3d',
      state: 'loading-root'
    });
    expect(r.visual.ready).toBe(false);
    expect(r.visual.incomplete).toContain('tiles:google3d');
  });

  it('is visually ready only once the tiles are idle and the camera has held still; a camera change invalidates it (fails if a just-moved view counts as loaded)', () => {
    mountGeo();
    const first = readMapReadiness({ now: 1000 });
    expect(first.coordinateFrame.ready).toBe(true);
    expect(first.elevation).toMatchObject({
      ready: true,
      ellipsoidalHeight: 1480
    });
    expect(first.visual).toMatchObject({
      ready: false,
      incomplete: ['camera-settling']
    });
    expect(readMapReadiness({ now: 1500 }).visual.ready).toBe(true);

    scene.camera.position.set(5, 30, 40);
    expect(readMapReadiness({ now: 1600 }).visual.ready).toBe(false);
    aerial.tiles.stats.downloading = 3;
    aerial.tiles.isLoading = true;
    const loading = readMapReadiness({ now: 2500 });
    expect(loading.tiles[0]).toMatchObject({ state: 'loading', loading: 3 });
    expect(loading.visual.ready).toBe(false);
    aerial.tiles.stats.downloading = 0;
    aerial.tiles.isLoading = false;
    expect(readMapReadiness({ now: 2600 }).visual.ready).toBe(true);
  });

  it('waits for flattening to be applied, and counts a hidden map as ready', () => {
    mountGeo();
    flattenSystem.active = [{}];
    readMapReadiness({ now: 0 });
    const r = readMapReadiness({ now: 1000 });
    expect(r.flattening).toMatchObject({
      enabled: true,
      ready: false,
      activeVolumes: 1,
      appliedVolumes: 0
    });
    expect(r.visual.incomplete).toEqual(['flattening']);
    aerial.flattenEntries.set(flattenSystem.active[0], {
      pendingUpdate: false
    });
    expect(readMapReadiness({ now: 1100 }).visual.ready).toBe(true);

    geo.setAttribute('street-geo', 'opacity', 0);
    aerial.tiles.isLoading = true;
    expect(readMapReadiness({ now: 1200 }).tiles[0]).toMatchObject({
      state: 'hidden',
      ready: true
    });
  });

  it('gives up after the timeout and says what was still loading, rather than throwing', async () => {
    mountGeo();
    aerial.tiles = fakeTiles({ isLoading: true, stats: { downloading: 2 } });
    const r = await waitForMapReady({ timeoutMs: 250 });
    expect(r).toMatchObject({
      timedOut: true,
      visual: { ready: false, incomplete: ['tiles:google3d'] }
    });
    expect(r.waitedMs).toBeGreaterThanOrEqual(250);
  });
});

describe('setShapeFlattening', () => {
  it('turns flattening on for a closed shape, reports configured and effective, and one undo restores it (fails if it is not an undoable command)', async () => {
    mountGeo();
    const el = shape('pavement');
    const result = await setShapeFlatteningHandler({
      entityId: 'pavement',
      enabled: true
    });
    expect(el.hasAttribute('geo-flatten')).toBe(true);
    expect(result.flattening).toMatchObject({ configured: true });
    // Not applied by the tiles yet (no live component in this harness).
    expect(getShapeHandler({ entityId: 'pavement' }).flattening).toMatchObject({
      configured: true
    });
    scene.inspector.history.undo();
    expect(el.hasAttribute('geo-flatten')).toBe(false);
    scene.inspector.history.redo();
    expect(el.hasAttribute('geo-flatten')).toBe(true);

    await setShapeFlatteningHandler({ entityId: 'pavement', enabled: false });
    expect(el.getAttribute('geo-flatten')).toMatchObject({ enabled: false });
    expect(describeShapeFlattening(el)).toMatchObject({
      configured: false,
      hasComponent: true,
      effective: false
    });
  });

  it('refuses an open path with what to do instead', async () => {
    mountGeo();
    shape('centerline', { closed: false });
    await expect(
      setShapeFlatteningHandler({ entityId: 'centerline', enabled: true })
    ).rejects.toThrow(/open path[\s\S]*shapeUpdate \{ "closed": true \}/);
  });

  it('makes an invisible footprint in the same undo step', async () => {
    mountGeo();
    const el = shape('apron');
    const before = scene.inspector.history.undos.length;
    await setShapeFlatteningHandler({
      entityId: 'apron',
      enabled: true,
      invisibleFootprint: true
    });
    expect(scene.inspector.history.undos.length).toBe(before + 1);
    expect(el.getAttribute('shape')).toMatchObject({
      lineWidth: 0,
      fillOpacity: 0,
      fillPattern: 'none'
    });
  });

  it('says why configured flattening is not effective: off for the scene, map hidden, hidden shape still flattening', () => {
    mountGeo({ ...TEST_SITE, enableFlattening: false, opacity: 0 });
    const el = shape('island');
    el.setAttribute('geo-flatten', '');
    el.setAttribute('visible', false);
    el.object3D.visible = false;
    const state = describeShapeFlattening(el);
    expect(state.effective).toBe(false);
    expect(state.reasons.join(' | ')).toMatch(
      /off for the whole scene[\s\S]*map layer is hidden/
    );
    expect(state.note).toMatch(/hiding does not stop flattening/);
  });
});

describe('setMapLayerVisibility', () => {
  it('hides and restores the map keeping the location, as undoable commands (fails if hiding changes geolocation)', async () => {
    mountGeo({ ...TEST_SITE, opacity: 70, mapVisible: true });
    const hidden = await setMapLayerVisibilityHandler({ visible: false });
    expect(hidden).toMatchObject({
      visible: false,
      opacityPercent: 70,
      locationPreserved: true,
      location: { latitude: 40.0123, longitude: -100.0456 }
    });
    const shown = await setMapLayerVisibilityHandler({ visible: true });
    expect(shown).toMatchObject({ visible: true, opacityPercent: 70 });
    scene.inspector.history.undo();
    expect(geo.getAttribute('street-geo').mapVisible).toBe(false);
    scene.inspector.history.undo();
    expect(geo.getAttribute('street-geo')).toMatchObject({
      opacity: 70,
      latitude: 40.0123
    });
    expect(geo.getAttribute('street-geo').mapVisible).toBe(true);
  });

  it('shows a hidden map when given an opacity, and one at opacity 0', async () => {
    mountGeo({ ...TEST_SITE, mapVisible: false });
    expect(await setMapLayerVisibilityHandler({ opacity: 40 })).toMatchObject({
      visible: true,
      opacityPercent: 40
    });
    await setMapLayerVisibilityHandler({ opacity: 0 });
    expect(await setMapLayerVisibilityHandler({ visible: true })).toMatchObject(
      { visible: true, opacityPercent: 100 }
    );
  });

  it('refuses contradictory input, and errors without a map', async () => {
    await expect(
      setMapLayerVisibilityHandler({ visible: false })
    ).rejects.toThrow(/no map layer/);
    mountGeo();
    await expect(
      setMapLayerVisibilityHandler({ visible: false, opacity: 50 })
    ).rejects.toThrow(/positive opacity/);
    await expect(
      setMapLayerVisibilityHandler({ opacity: 140 })
    ).rejects.toThrow(/0 to 100/);
  });
});

it('lists the new tools, the reads as read-only (fails if a write is marked read-only)', () => {
  const names = listMCPTools().map((t) => t.name);
  for (const name of [
    'setShapeFlattening',
    'setMapLayerVisibility',
    'getMapLayers',
    'getMapReadiness'
  ]) {
    expect(names).toContain(name);
  }
  expect(getWebMCPAnnotations('getMapReadiness').readOnlyHint).toBe(true);
  expect(getWebMCPAnnotations('getMapLayers').readOnlyHint).toBe(true);
  expect(getWebMCPAnnotations('setShapeFlattening').readOnlyHint).toBe(false);
  expect(getWebMCPAnnotations('setMapLayerVisibility').readOnlyHint).toBe(
    false
  );
});

describe('flattening readiness & deferred shape rederive regressions', () => {
  it('flushes deferred shape.rederive() before setShapeFlattening checks getFlattenRing', async () => {
    mountGeo();
    const el = shape('fresh-pad', { closed: true });
    let derived = false;
    el.components = {
      shape: {
        rafId: 42,
        rederive() {
          derived = true;
        },
        getVertexEls: () => [{}, {}, {}, {}],
        getFlattenRing: () => (derived ? [{ x: 0, z: 0 }] : null)
      }
    };

    const res = await setShapeFlatteningHandler({
      entityId: 'fresh-pad',
      enabled: true
    });
    expect(derived).toBe(true);
    expect(res.flattening.configured).toBe(true);
  });

  it('does not hang flattening readiness when an active geo-flatten has no mesh', () => {
    mountGeo();
    const good = { getFlattenMesh: () => ({ id: 'mesh-1' }) };
    const open = { getFlattenMesh: () => null };
    flattenSystem.active = [good, open];
    aerial.flattenEntries = new Map([[good, { pendingUpdate: false }]]);
    aerial.flattenRegistryDirty = true;

    const r = readMapReadiness({
      doc: document,
      now: 1000,
      camera: scene.camera
    });
    expect(r.flattening.ready).toBe(true);
    expect(r.flattening.appliedVolumes).toBe(1);
    expect(r.flattening.unapplicableVolumes).toBe(1);
  });
});
