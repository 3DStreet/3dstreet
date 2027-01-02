/* global AFRAME */
/**
 * `geo-layer`: one Geospatial Data Source drawn as an overlay layer (#2090).
 *
 * Each data layer is its own entity, a child of `#reference-layers` (the
 * entity that carries `street-geo`):
 *
 *   <a-entity id="reference-layers" street-geo="latitude: 37.79; ...">
 *     <a-entity data-layer-name="San Francisco c. 1769 (Yelamu)"
 *               geo-layer="source: yelamu-1769; opacity: 70"></a-entity>
 *   </a-entity>
 *
 * - **Why an entity, not a component on `#reference-layers`.** A data layer
 *   is a thing with its own identity and lifecycle: users show, hide,
 *   select, rename, reorder and delete it, and #2090's per-layer state
 *   (skips of features detached by source ID) lives on the layer. The scene
 *   graph, properties panel, undo, save and the AI tools already do all of
 *   that for entities.
 * - **Pinned in place.** Its geometry is placed by geography, so the entity
 *   must not be moved: `data-no-transform` hides the gizmo and transform
 *   rows, and its transform kind (src/tested/transform-kinds.js) refuses a
 *   scale, a tilt or a move to another parent at the command layer.
 * - **Base map vs overlays.** `street-geo.maps` stays the single base map;
 *   any number of data layers draw on top of it, each with its own opacity,
 *   so an overlay can be cross-faded against the base map (1769 vs today).
 * - **Intent in scenes, facts in sources.** The entity and its settings
 *   save with the scene; the meshes are built from the source at load and
 *   never serialized.
 * - **Kinds.** `GEO_LAYER_KINDS` maps a descriptor's `kind` to a renderer
 *   `{ load(source, options, geo) → Promise<build> }`, where `build(geo,
 *   options, callbacks)` returns `{ object, info }`. A kind that streams
 *   (`streams: true`) also returns `ready` (a promise: the source opened),
 *   `tick(camera, renderer)`, `applyOpacity(opacity)`, `restyle(data)` for
 *   display settings that need no rebuild, `setShown(shown)` if something of it
 *   outlives a hidden layer, and `dispose()`.
 *   A kind only the editor draws (`editorOnly: true`) loads nothing until the
 *   editor opens.
 * - **Following the ground.** A kind whose source has no heights can return a
 *   `drape` from build: `follow(meshes, viewer)`, a generator that moves its
 *   geometry onto the surface those make, and `flatten()`. Google 3D Tiles are the only
 *   base map with a surface; the layer follows it again each time tiles finish
 *   streaming in.
 *
 * Doc: docs/geo-data-layers.md.
 */
import {
  getDataSource,
  GEO_LAYER_KINDS as KIND_IDS,
  sourceIsConfigured
} from '../tested/geo-data-sources.js';
import {
  applyReferenceLayerOpacity,
  setReferenceOpacity
} from '../tested/transparent-layering.js';
import { NO_SCALE, YAW_ONLY, NO_REPARENT } from '../tested/transform-kinds.js';
import {
  HEAT_PERIODS,
  HEAT_PIECE_LENGTHS
} from '../tested/street-layer-settings.js';
import {
  COLOR_MODES,
  POINT_CLOUD_DETAIL
} from '../tested/point-cloud-settings.js';
import {
  isUnloadedSurvey,
  loadUsgsLidarSources
} from '../usgs-lidar-sources.js';
import { ORIGIN_FIELDS, readOrigin } from './geo-origin.js';
import { debugLog } from '../shared/utils/debug.js';

// Each kind's code is a chunk of its own, fetched the first time a scene has a
// layer of that kind.
export const GEO_LAYER_KINDS = {
  [KIND_IDS.TERRAIN_GRID]: {
    load: async (source) => {
      const { terrainGridKind } = await import('./geo-layer-terrain-grid.js');
      const grid = await terrainGridKind.load(source);
      return (...args) => terrainGridKind.build(grid, ...args);
    }
  },
  [KIND_IDS.LIVING]: {
    streams: true,
    load: async (source) => {
      if (!sourceIsConfigured(source)) {
        throw new Error(`This build has no address for ${source.name}`);
      }
      const { buildLiving } = await import('../living/layer.js');
      return (...args) => buildLiving(source, ...args);
    }
  },
  [KIND_IDS.POINT_CLOUD]: {
    streams: true,
    load: async (source) => {
      const { buildPointCloud } = await import('./geo-layer-point-cloud.js');
      return (...args) => buildPointCloud(source, ...args);
    }
  },
  [KIND_IDS.STREET_HEAT]: {
    load: async (...request) => {
      const { streetHeatKind } = await import('./geo-layer-street-heat.js');
      const model = await streetHeatKind.load(...request);
      return (...args) => streetHeatKind.build(model, ...args);
    }
  },
  [KIND_IDS.BIKE_LANES]: {
    load: async (...request) => {
      const { bikeLanesKind } = await import('./geo-layer-bike-lanes.js');
      const model = await bikeLanesKind.load(...request);
      return (...args) => bikeLanesKind.build(model, ...args);
    }
  },
  [KIND_IDS.STREET_PHOTOS]: {
    editorOnly: true,
    load: async (...request) => {
      const { streetPhotosKind } = await import('./geo-layer-street-photos.js');
      const found = await streetPhotosKind.load(...request);
      return (...args) => streetPhotosKind.build(found, ...args);
    }
  }
};

// Milliseconds of each frame that following the ground may take.
const DRAPE_BUDGET_MS = 5;

// Live instances, for the shared credit line.
const activeLayers = new Set();

function renderCredits() {
  const el = document.getElementById('geo-layer-credits');
  if (!el) return;
  // Layers from one provider share a credit. The full attribution and the
  // caveat are in the tooltip and in the layer's panel.
  const credits = new Map();
  for (const { built, source } of activeLayers) {
    if (built) credits.set(source.credit, source);
  }
  el.replaceChildren('Data layers: ');
  for (const source of credits.values()) {
    const link = document.createElement('a');
    link.href = source.homepage;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = source.credit;
    link.title = [source.attribution, source.caveat].filter(Boolean).join('. ');
    if (el.children.length) el.append(' · ');
    el.append(link);
  }
  el.hidden = !credits.size;
}

function sameOrigin(a, b) {
  if (!a || !b) return a === b;
  return ORIGIN_FIELDS.every(
    (f) => a[f] === b[f] || (Number.isNaN(a[f]) && Number.isNaN(b[f]))
  );
}

function disposeObject(object) {
  object.traverse((node) => {
    if (node.geometry) node.geometry.dispose();
    const materials = Array.isArray(node.material)
      ? node.material
      : node.material
        ? [node.material]
        : [];
    for (const m of materials) {
      m.map?.dispose();
      m.dispose();
    }
  });
}

AFRAME.registerComponent('geo-layer', {
  schema: {
    // Registry id (src/tested/geo-data-sources.js).
    source: { type: 'string', default: '' },
    // Percent, like street-geo.opacity. 0 skips drawing.
    opacity: { type: 'number', default: 100, min: 0, max: 100 },
    // Metres around the street-geo origin to draw, clamped to the source's
    // extent. The default covers a whole city-scale source.
    radius: { type: 'int', default: 20000, min: 25, max: 20000 },
    // Feature toggles for terrain-grid sources.
    water: { type: 'boolean', default: true },
    creeks: { type: 'boolean', default: true },
    // For street-heat sources: which reports to count, and the length in
    // metres of the pieces of street they are counted on.
    period: { type: 'string', default: 'all', oneOf: HEAT_PERIODS },
    pieceLength: { type: 'string', default: '100', oneOf: HEAT_PIECE_LENGTHS },
    // Metres the busiest streets stick up; quieter ones less.
    height: { type: 'number', default: 4, min: 4, max: 100 },
    // For point-cloud sources: how finely to load, what colours the points,
    // and their size (1 just fills the gaps between them).
    detail: {
      type: 'string',
      default: 'medium',
      oneOf: Object.keys(POINT_CLOUD_DETAIL)
    },
    colorBy: { type: 'string', default: 'height', oneOf: COLOR_MODES },
    pointSize: { type: 'number', default: 1, min: 0.25, max: 4 }
  },

  init: function () {
    const el = this.el;
    // Transform kind 'geo-layer' (src/tested/transform-kinds.js): the
    // command guard reads the kind; the stock gizmo reads these markers.
    el.setAttribute(NO_SCALE, '');
    el.setAttribute(YAW_ONLY, '');
    el.setAttribute(NO_REPARENT, '');
    // UI gate: no gizmo and no transform rows.
    el.setAttribute('data-no-transform', '');
    el.setAttribute('data-ignore-raycaster', '');

    this.generation = 0;
    this.source = null;
    this.layer = null;
    // Where a kind that can look elsewhere does: see searchAround.
    this.center = null;
    this.built = false;
    this.builtOrigin = null;
    // What the last build reported; the layer's panel reads its status.
    this.info = null;
    this.drape = null;
    this.drapeFrame = null;
    this.isDraped = false;
    // The street-geo entity is the parent (#reference-layers); a layer
    // anywhere else has no origin and draws nothing.
    this.geoEl = el.parentEl?.hasAttribute('street-geo')
      ? el.parentEl
      : el.closest('#reference-layers');
    this.onGeoChanged = (event) => {
      if (event.target !== this.geoEl) return;
      if (event.detail?.name !== 'street-geo') return;
      if (!sameOrigin(readOrigin(this.geoEl), this.builtOrigin)) {
        this.center = null;
        this.rebuild();
      } else {
        this.followGround();
      }
    };
    this.onStreamIdle = (event) => {
      if (event.detail?.kind === 'tiles') this.followGround();
    };
    this.geoEl?.addEventListener('stream-idle', this.onStreamIdle);
    this.geoEl?.addEventListener('componentchanged', this.onGeoChanged);
    this.geoEl?.addEventListener('componentinitialized', this.onGeoChanged);
    activeLayers.add(this);
    // The editor pauses the scene, but a streaming layer must tick there too:
    // it resumes entities with this marker when it opens, and one added while
    // it is open resumes itself.
    el.setAttribute('data-no-pause', '');
    const playInEditor = () => {
      if (AFRAME.INSPECTOR?.opened) el.play();
    };
    if (el.hasLoaded) playInEditor();
    else el.addEventListener('loaded', playInEditor, { once: true });
  },

  // Opening the editor plays every `data-no-pause` entity.
  play: function () {
    if (this.waitsForEditor && AFRAME.INSPECTOR?.opened) this.rebuild();
  },

  tick: function () {
    const shown = this.data.opacity > 0 && this.isVisible();
    // Shape fills are repainted over a translucent layer. Reported each tick
    // because hiding the layer, or a parent, does not update this component.
    setReferenceOpacity(
      this,
      this.built && shown ? this.data.opacity / 100 : null
    );
    this.layer?.setShown?.(shown);
    const { camera, renderer } = this.el.sceneEl;
    // A hidden layer must not download.
    if (!this.layer?.tick || !camera || !shown) return;
    this.layer.tick(camera, renderer);
  },

  isVisible: function () {
    for (let o = this.el.object3D; o; o = o.parent) {
      if (!o.visible) return false;
    }
    return true;
  },

  update: function (oldData) {
    const diff = AFRAME.utils.diff(oldData || {}, this.data);
    const structural = [
      'source',
      'radius',
      'water',
      'creeks',
      'period',
      'pieceLength',
      'height'
    ].some((key) => key in diff);
    if (structural || !oldData || !Object.keys(oldData).length) {
      this.rebuild();
    } else {
      this.layer?.restyle?.(this.data);
      if ('opacity' in diff) this.applyOpacity();
    }
  },

  remove: function () {
    this.geoEl?.removeEventListener('stream-idle', this.onStreamIdle);
    this.geoEl?.removeEventListener('componentchanged', this.onGeoChanged);
    this.geoEl?.removeEventListener('componentinitialized', this.onGeoChanged);
    this.generation++;
    this.clear();
    setReferenceOpacity(this, null);
    activeLayers.delete(this);
    renderCredits();
  },

  /**
   * Load around another place than the scene's location, for the kinds that
   * can (street-photos). Not saved: a scene opens at its location.
   *
   * @param {Object} center `{ longitude, latitude, keepId }`, where `keepId` is
   *   a photo that must stay
   */
  searchAround: function (center) {
    this.center = center;
    return this.rebuild();
  },

  /** Rebuild from scratch for the current source and origin. */
  rebuild: async function () {
    const generation = ++this.generation;
    const el = this.el;
    if (this.info?.status === 'failed') this.info = null;
    if (isUnloadedSurvey(this.data.source)) {
      try {
        await loadUsgsLidarSources();
      } catch (err) {
        if (generation !== this.generation) return;
        console.warn('geo-layer: could not load the lidar surveys', err);
        this.clear();
        el.emit('geo-layer-error', {
          source: this.data.source,
          message: err.message
        });
        return;
      }
      if (generation !== this.generation) return;
    }
    const source = getDataSource(this.data.source);
    const kind = source && GEO_LAYER_KINDS[source.kind];
    if (!kind) {
      if (this.data.source) {
        console.warn(`geo-layer: unknown data source "${this.data.source}"`);
      }
      this.clear();
      return;
    }
    if (!el.getAttribute('data-layer-name')) {
      el.setAttribute('data-layer-name', source.name);
    }
    const origin = readOrigin(this.geoEl);
    if (!origin) {
      // No location yet; a street-geo change retries.
      this.clear();
      return;
    }

    this.waitsForEditor = !!kind.editorOnly && !AFRAME.INSPECTOR?.opened;
    if (this.waitsForEditor) {
      this.clear();
      return;
    }

    // A streaming kind reports its own activity.
    if (!kind.streams) el.emit('stream-active', { kind: 'geo-layer' });
    try {
      const options = this.center
        ? { ...this.data, center: this.center }
        : this.data;
      const build = await kind.load(source, options, origin);
      if (generation !== this.generation) return;
      const layer = build(origin, options, {
        onStreaming: (active) =>
          el.emit(active ? 'stream-active' : 'stream-idle', {
            kind: 'geo-layer'
          }),
        getFlatteners: () =>
          this.geoEl?.components['street-geo']?.data.enableFlattening
            ? (el.sceneEl.systems['geo-flatten']?.getActiveComponents() ?? [])
            : [],
        getEnvironment: () => el.sceneEl.systems['street-environment']?.env,
        renderOnDemand: el.sceneEl.systems['render-on-demand'],
        onDraw: () => el.sceneEl.systems['render-on-demand']?.requestFrame()
      });
      const { object, info, drape } = layer;
      this.replaceObject(object);
      this.layer = layer;
      this.source = source;
      this.builtOrigin = origin;
      this.built = Boolean(object);
      this.info = info;
      this.drape = drape || null;
      this.applyOpacity();
      this.followGround();
      debugLog('[geo-layer]', source.id, info);
      if (info.status === 'outside') {
        console.info(
          `geo-layer: the scene location is outside ${source.name}'s coverage`
        );
      }
      renderCredits();
      await layer.ready;
      if (generation !== this.generation) return;
      el.emit('geo-layer-built', { source: source.id, ...info });
    } catch (err) {
      if (generation !== this.generation) return;
      console.warn(`geo-layer: could not load ${source.id}`, err);
      this.info = { status: 'failed' };
      el.emit('geo-layer-error', { source: source.id, message: err.message });
    } finally {
      // A newer rebuild reports its own activity.
      if (generation === this.generation) {
        if (!kind.streams) el.emit('stream-idle', { kind: 'geo-layer' });
        renderCredits();
      }
    }
  },

  /** Put the layer on the 3D base map's surface, or flat if there is none. */
  followGround: function () {
    if (!this.drape) return;
    const tiles = this.geoEl.querySelector('[google-maps-aerial]')?.components[
      'google-maps-aerial'
    ];
    const sceneEl = this.el.sceneEl;
    const redraw = () => sceneEl.systems['render-on-demand']?.invalidate();
    if (!tiles || tiles.data.opacity <= 0) {
      this.stopFollowing();
      if (this.isDraped) this.drape.flatten();
      this.isDraped = false;
      redraw();
      return;
    }
    if (this.drapeFrame !== null) {
      // Finish this pass so a steady stream of tiles can't starve it.
      this.drapeAgain = true;
      return;
    }
    const viewer = sceneEl.camera.getWorldPosition(new AFRAME.THREE.Vector3());
    const pass = this.drape.follow(tiles.getSurfaceMeshes(), viewer);
    const step = () => {
      this.drapeFrame = null;
      const end = performance.now() + DRAPE_BUDGET_MS;
      let done = !tiles.tiles;
      while (!done && performance.now() < end) done = pass.next().done;
      if (!done) {
        this.drapeFrame = requestAnimationFrame(step);
        return;
      }
      this.isDraped = true;
      redraw();
      if (this.drapeAgain) {
        this.drapeAgain = false;
        this.followGround();
      }
    };
    this.drapeFrame = requestAnimationFrame(step);
  },

  stopFollowing: function () {
    cancelAnimationFrame(this.drapeFrame);
    this.drapeFrame = null;
    this.drapeAgain = false;
  },

  replaceObject: function (object) {
    this.stopFollowing();
    this.drape = null;
    this.isDraped = false;
    if (this.layer?.dispose) {
      this.layer.dispose();
      this.el.emit('stream-idle', { kind: 'geo-layer' });
    }
    this.layer = null;
    const old = this.el.getObject3D('mesh');
    if (old) {
      this.el.removeObject3D('mesh');
      disposeObject(old);
    }
    if (object) this.el.setObject3D('mesh', object);
  },

  applyOpacity: function () {
    const object = this.el.getObject3D('mesh');
    if (!object) return;
    const opacity = this.data.opacity / 100;
    // Opacity 0 skips the draw. This is the layer's own inner group, not an
    // entity's object3D: the entity's `visible` stays the user's show/hide
    // toggle, and this mesh is never batched.
    object.visible = opacity > 0;
    if (opacity <= 0) return;
    if (this.layer?.applyOpacity) this.layer.applyOpacity(opacity);
    else applyReferenceLayerOpacity(object, opacity);
  },

  clear: function () {
    this.replaceObject(null);
    this.el.emit('geo-layer-cleared');
    this.info = null;
    this.built = false;
    this.builtOrigin = null;
    this.el.emit('stream-idle', { kind: 'geo-layer' });
    renderCredits();
  }
});
