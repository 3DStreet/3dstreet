/* global AFRAME */
import { ArcGISSurface } from '../tested/arcgis-surface.js';
import { googleSatellite } from '../tested/google-satellite.js';
import { TilesRenderer } from '3d-tiles-renderer';
import {
  GeneratedSurfacePlugin,
  TilesFadePlugin,
  XYZTilesOverlay
} from '3d-tiles-renderer/plugins';
import {
  applyReferenceLayerOpacity,
  setReferenceOpacity
} from '../tested/transparent-layering.js';

import { localMapScale } from '../tested/geo-reference.js';

const MathUtils = AFRAME.THREE.MathUtils;
const Vector3 = AFRAME.THREE.Vector3;

const _pos = new Vector3();

// Brief failures (offline, rate limit, server error) are retried after this
// long, doubling up to the maximum.
const RETRY_MS = 2000;
const MAX_RETRY_MS = 60000;

// No status means the request never got an answer.
const isTransient = ({ status }) =>
  status === undefined || status === 429 || status >= 500;

if (typeof AFRAME === 'undefined') {
  throw new Error(
    'Component attempted to register before AFRAME was available.'
  );
}

/**
 * Camera-driven tiled 2D basemap (#1962 step A).
 *
 * Streams raster XYZ ("slippy map") tiles as a planar tiled surface with
 * proper level-of-detail via the same 3d-tiles-renderer machinery that
 * powers `google-maps-aerial`: GeneratedSurfacePlugin builds a quadtree of
 * plane tiles from the overlay's tiling scheme and the TilesRenderer core
 * drives camera-based refinement, the download priority queue, fade and
 * unload. Replacement path for the static single-plane `mapbox2d` layer and
 * osm4vr's fixed-zoom `osm-tiles`.
 *
 * The surface is generated in the entity's local XY plane facing +Z, same
 * as the legacy map planes — hosts lay it flat with rotation "-90 -90 0"
 * (with A-Frame's YXZ rotation order that maps plane east → +Z world and
 * plane north → +X world, matching google3d's legacy frame).
 *
 * Lifecycle (camera tracking, opacity, failed-tile recovery on tab
 * visibility) mirrors google-maps-aerial.
 */
AFRAME.registerComponent('tiled-basemap', {
  schema: {
    // XYZ URL template with {z}/{x}/{y} placeholders. Provider/API-key
    // handling arrives with the provider registry (#1962 step B); until
    // then callers pass a full template.
    attribution: { type: 'string', default: '' },
    urlTemplate: { type: 'string', default: '' },
    latitude: { type: 'number', default: 0 },
    longitude: { type: 'number', default: 0 },
    // Deepest tile level to fetch. 20 ≈ 15 cm/px at mid latitudes.
    maxLevel: { type: 'number', default: 20 },
    opacity: { type: 'number', default: 1, min: 0, max: 1 }
  },

  init: function () {
    this.previous = null;
    this.rootLoaded = false;
    this.onLoadRootTileSet = () => {
      this.rootLoaded = true;
      this.positionSurface();
    };
    this.onLoadModel = ({ scene }) => {
      // Apply opacity per tile as it loads — no per-frame traversal and no
      // flash of opaque tiles popping in (same pattern as google3d).
      if (this.data.opacity < 1) {
        this.applyOpacityToObject(scene);
      }
    };
    // Streaming activity for the editor's asset-load indicators (#2009).
    this.onTilesLoadStart = () =>
      this.el.emit('stream-active', { kind: 'tiles' });
    this.onTilesLoadEnd = () => {
      // Settled with nothing left to retry: the next failure starts over.
      if (this.tiles && !this.retryTimer) this.retries = 0;
      this.el.emit('stream-idle', { kind: 'tiles' });
    };

    // The renderer counts failed children as finished and can hide their
    // valid parent. Stop refinement on that branch until the next retry.
    this.retries = 0;
    this.onLoadError = ({ tile, error }) => {
      if (!tile) return;
      const transient = !!error?.transient;
      this.failedTiles.set(tile, transient);
      if (transient) this.scheduleRetry();
      const parent = tile.parent;
      if (!parent?.content || this.limitedParents.has(parent)) return;
      this.limitedParents.set(parent, parent.geometricError);
      parent.geometricError = 0;
    };
    this.onCoverageError = () => this.scheduleRetry();

    // Ask again for everything that failed, missing tiles included, when the
    // tab is shown (#1882, same as google3d) or the connection returns.
    this.onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      this.retries = 0;
      this.retryFailed(true);
    };
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('online', this.onVisibilityChange);

    this.createTiles();

    if (AFRAME.INSPECTOR && AFRAME.INSPECTOR.opened) {
      // emit play event to start loading tiles in aframe-inspector
      this.play();
    }
  },

  createTiles: function () {
    const data = this.data;
    if (!data.urlTemplate) {
      return;
    }

    if (data.attribution) this.showCredit(data.attribution);
    if (data.opacity <= 0) return;
    if (!data.urlTemplate.includes('{session}')) {
      this.startRenderer(data);
      return;
    }
    this.openSession();
  },

  // Google imagery needs a session. When one is being renewed the current
  // map stays on screen until the new session is ready.
  openSession: function () {
    this.sessionFailed = false;
    this.sessionController?.abort();
    this.sessionController = new AbortController();
    const { signal } = this.sessionController;
    if (!this.tiles) this.onTilesLoadStart();
    googleSatellite(this.data, signal)
      .then((source) => {
        if (signal.aborted) return;
        this.disposeTiles();
        this.startRenderer(source);
      })
      .catch((error) => {
        if (signal.aborted) return;
        // Once per outage: later attempts would repeat the same report.
        if (this.retries === 0) {
          console.error('Opening the Google imagery session failed:', error);
        }
        this.sessionFailed = true;
        if (!this.tiles) {
          this.onTilesLoadEnd();
          this.showCredit(
            'Google Maps · Imagery unavailable. Try another map source.'
          );
        }
        if (isTransient(error)) this.scheduleRetry();
      });
  },

  scheduleRetry: function () {
    if (this.retryTimer) return;
    const delay = Math.min(MAX_RETRY_MS, RETRY_MS * 2 ** this.retries);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.retries++;
      this.retryFailed(false);
    }, delay);
  },

  // Download failed tiles again: all of them, or only the ones that failed
  // for a passing reason (a provider's missing tile stays missing).
  retryFailed: function (all) {
    clearTimeout(this.retryTimer);
    this.retryTimer = null;
    // Nothing downloads while hidden; update() retries when shown again.
    if (this.data.opacity <= 0) return;
    if (this.sessionFailed) this.openSession();
    if (!this.tiles) return;
    // Not tiles.resetFailedTiles(): it throws when a tile has children the
    // renderer has not processed yet, which a limited parent often has.
    const { lruCache, stats } = this.tiles;
    const stillLimited = new Set();
    for (const [tile, transient] of this.failedTiles) {
      if (!all && !transient) {
        stillLimited.add(tile.parent);
        continue;
      }
      this.failedTiles.delete(tile);
      lruCache.remove(tile);
      stats.failed = Math.max(0, stats.failed - 1);
    }
    for (const [parent, geometricError] of this.limitedParents) {
      if (stillLimited.has(parent)) continue;
      parent.geometricError = geometricError;
      this.limitedParents.delete(parent);
    }
    this.active.surfacePlugin.retryCoverage?.();
  },

  showCredit: function (text) {
    const credit = document.getElementById('map-copyright');
    if (credit) credit.textContent = text;
  },

  startRenderer: function (source) {
    const overlay = new XYZTilesOverlay({
      url: source.urlTemplate,
      // XYZ levels include zero.
      levels: source.maxLevel + 1,
      tileDimension: 256
    });
    const fetchTile = overlay.fetch.bind(overlay);
    overlay.fetch = async (...args) => {
      let response;
      try {
        response = await fetchTile(...args);
      } catch (error) {
        if (error.name === 'AbortError') throw error;
        throw Object.assign(new Error('Map tile request failed'), {
          cause: error,
          transient: true
        });
      }
      if (
        this.data.attribution &&
        this.active?.overlay === overlay &&
        [401, 403, 429].includes(response.status)
      ) {
        this.showCredit(
          this.active.attribution +
            ' · Imagery unavailable. Try another map source.'
        );
      }
      if (!response.ok && isTransient(response)) {
        throw Object.assign(new Error('Map tile HTTP ' + response.status), {
          transient: true
        });
      }
      return response;
    };
    // The overlay caches a failed download under the tile's key and would
    // answer every retry with it: let go of it so a retry asks again.
    const lockTexture = overlay.lockTexture.bind(overlay);
    overlay.lockTexture = async (...args) => {
      try {
        return await lockTexture(...args);
      } catch (error) {
        if (error.name !== 'AbortError') overlay.releaseTexture(...args);
        throw error;
      }
    };
    const surfaceOptions = {
      overlay,
      projection: 'source',
      applyOverlayTexture: true
    };
    const surfacePlugin = source.urlTemplate.startsWith(
      'https://ibasemaps-api.arcgis.com/'
    )
      ? new ArcGISSurface(surfaceOptions, source.urlTemplate)
      : new GeneratedSurfacePlugin(surfaceOptions);

    const tiles = new TilesRenderer();
    tiles.registerPlugin(surfacePlugin);
    tiles.registerPlugin(new TilesFadePlugin());
    this.attachRenderer({
      tiles,
      overlay,
      surfacePlugin,
      failedTiles: new Map(),
      limitedParents: new Map(),
      // Match the original template, not the temporary Google session URL.
      urlTemplate: this.data.urlTemplate,
      maxLevel: this.data.maxLevel,
      attribution: source.attribution,
      expiry: source.expiry
    });
  },

  attachRenderer: function (entry) {
    this.active = entry;
    this.tiles = entry.tiles;
    this.failedTiles = entry.failedTiles;
    this.limitedParents = entry.limitedParents;
    this.rootLoaded = !!entry.ready;
    if (entry.attribution) this.showCredit(entry.attribution);
    if (Number.isFinite(entry.expiry)) {
      this.renewal = setTimeout(
        () => {
          // Hidden: drop the expiring view, showing it again starts afresh.
          if (this.data.opacity <= 0) this.disposeTiles();
          else this.openSession();
        },
        Math.max(60000, entry.expiry - Date.now() - 60000)
      );
    }
    this.tiles.addEventListener('load-root-tileset', this.onLoadRootTileSet);
    this.tiles.addEventListener('load-error', this.onLoadError);
    this.tiles.addEventListener('coverage-error', this.onCoverageError);
    this.tiles.addEventListener('load-model', this.onLoadModel);
    this.tiles.addEventListener('tiles-load-start', this.onTilesLoadStart);
    this.tiles.addEventListener('tiles-load-end', this.onTilesLoadEnd);

    this.el.object3D.add(this.tiles.group);

    this.renderer = this.el.sceneEl.renderer;
    this.activeCamera = this.el.sceneEl.camera;
    if (this.activeCamera) {
      this.tiles.setCamera(this.activeCamera);
      this.tiles.setResolutionFromRenderer(this.activeCamera, this.renderer);
    }
    if (entry.ready) {
      this.applyOpacityToLoadedTiles();
      this.positionSurface();
      this.retryFailed(true);
    }
    this.tiles.update();
  },

  detachRenderer: function () {
    this.sessionController?.abort();
    this.sessionController = null;
    clearTimeout(this.renewal);
    clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.retries = 0;
    this.sessionFailed = false;
    if (!this.tiles) {
      this.onTilesLoadEnd();
      return;
    }
    this.rootLoaded = false;
    this.tiles.removeEventListener('load-root-tileset', this.onLoadRootTileSet);
    this.tiles.removeEventListener('load-error', this.onLoadError);
    this.tiles.removeEventListener('coverage-error', this.onCoverageError);
    this.tiles.removeEventListener('load-model', this.onLoadModel);
    this.tiles.removeEventListener('tiles-load-start', this.onTilesLoadStart);
    this.tiles.removeEventListener('tiles-load-end', this.onTilesLoadEnd);
    this.el.emit('stream-idle', { kind: 'tiles' });
    this.el.object3D.remove(this.tiles.group);
    if (this.activeCamera) this.tiles.deleteCamera(this.activeCamera);
    const entry = this.active;
    this.active = null;
    this.tiles = null;
    this.failedTiles = null;
    this.limitedParents = null;
    this.activeCamera = null;
    return entry;
  },

  disposeTiles: function () {
    this.detachRenderer()?.tiles.dispose();
  },

  clearPrevious: function () {
    this.previous?.tiles.dispose();
    this.previous = null;
  },

  switchSource: function () {
    // Only retain one other view. Detached renderers never tick. Cancel
    // outstanding work through the renderer's normal tile eviction path
    // so pending downloads don't compete with the visible source.
    const { urlTemplate, maxLevel, opacity } = this.data;
    const next = this.previous;
    const reuse =
      next &&
      next.urlTemplate === urlTemplate &&
      next.maxLevel === maxLevel &&
      opacity > 0 &&
      (!Number.isFinite(next.expiry) || next.expiry > Date.now() + 60000);
    if (reuse) this.previous = null;
    const ready = this.rootLoaded;
    const outgoing = this.detachRenderer();
    if (outgoing && ready && outgoing.tiles.stats.loaded > 0) {
      this.clearPrevious();
      for (const tile of [...outgoing.tiles.loadingTiles]) {
        outgoing.tiles.lruCache.remove(tile);
      }
      outgoing.ready = true;
      this.previous = outgoing;
    } else {
      outgoing?.tiles.dispose();
    }
    if (reuse) this.attachRenderer(next);
    else this.createTiles();
  },

  // Scale the normalized world-square to true meters at the scene latitude
  // and translate it so latitude/longitude lands on the entity's origin.
  // Requires the root tileset (the plugin's tiling scheme is derived from
  // the overlay during loadRootTileset), hence the rootLoaded gate.
  positionSurface: function () {
    if (!this.tiles || !this.rootLoaded) {
      return;
    }
    const latRad = this.data.latitude * MathUtils.DEG2RAD;
    const lonRad = this.data.longitude * MathUtils.DEG2RAD;
    const { worldWidth, worldHeight } = localMapScale(this.data.latitude);
    this.tiles.surface.getCartographicToPosition(latRad, lonRad, 0, _pos);
    // Before the entity rotation, plane X is east and Y is north.
    this.tiles.group.scale.set(worldWidth, worldHeight, worldWidth);
    this.tiles.group.position.set(
      -_pos.x * worldWidth,
      -_pos.y * worldHeight,
      0
    );
  },

  // Set opacity on every material under `object`, once — tiles keep their
  // stock materials, so no extra draw cost at opacity 1 and only standard
  // alpha blending below it (same as google-maps-aerial). While translucent
  // the tiles are overlays drawn after the splats (#1754).
  applyOpacityToObject: function (object) {
    applyReferenceLayerOpacity(object, this.data.opacity);
  },

  applyOpacityToLoadedTiles: function () {
    if (!this.tiles) {
      return;
    }
    this.tiles.forEachLoadedModel((scene) => {
      this.applyOpacityToObject(scene);
    });
  },

  update: function (oldData) {
    setReferenceOpacity(this, this.data.opacity);
    const data = this.data;

    if (oldData.urlTemplate === undefined) return;

    if (
      oldData.latitude !== data.latitude ||
      oldData.longitude !== data.longitude
    ) {
      this.clearPrevious();
      this.disposeTiles();
      this.createTiles();
      return;
    }
    if (
      oldData.urlTemplate !== data.urlTemplate ||
      oldData.maxLevel !== data.maxLevel ||
      (oldData.opacity === 0 && data.opacity > 0 && !this.tiles)
    ) {
      this.switchSource();
      return;
    }
    if (data.opacity === 0 && !this.tiles && this.sessionController) {
      this.disposeTiles();
      return;
    }

    if (this.tiles && oldData.opacity !== data.opacity) {
      this.applyOpacityToLoadedTiles();
      if (oldData.opacity === 0) this.retryFailed(true);
    }
  },

  tick: function () {
    // At opacity 0 the layer is fully hidden (street-geo sets visible:false
    // on this entity), so skip tiles.update() entirely — no tile downloads
    // while invisible. Resumes on the first tick after opacity returns.
    if (this.data.opacity <= 0) {
      return;
    }
    if (this.tiles && this.el.sceneEl.camera) {
      // Track the scene's active camera; register only on change so the
      // tileset doesn't refine against stale cameras after mode switches.
      const camera = this.el.sceneEl.camera;
      if (camera !== this.activeCamera) {
        if (this.activeCamera) {
          this.tiles.deleteCamera(this.activeCamera);
        }
        this.tiles.setCamera(camera);
        this.activeCamera = camera;
      }
      this.tiles.setResolutionFromRenderer(camera, this.renderer);
      this.tiles.update();
    }
  },

  remove: function () {
    setReferenceOpacity(this, null);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('online', this.onVisibilityChange);
    this.clearPrevious();
    this.disposeTiles();
  }
});
