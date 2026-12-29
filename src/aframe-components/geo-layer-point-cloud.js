/* global AFRAME */
/**
 * `point-cloud` layer kind for `geo-layer` (#2263): a lidar survey published
 * as Entwine Point Tiles, streamed by 3d-tiles-renderer as the camera moves,
 * like Google 3D Tiles. The format itself is src/point-cloud/ept-plugin.js.
 */
import { LRUCache, PriorityQueue, TilesRenderer } from '3d-tiles-renderer';
import { EptPlugin } from '../point-cloud/ept-plugin.js';
import { colorPoints } from '../tested/ept.js';
import { resolveVerticalAnchor } from '../tested/terrain-grid.js';
import { sourceCovers } from '../tested/geo-data-sources.js';
import { nad83ToWgs84Offset } from '../tested/geo-reference.js';
import { POINT_CLOUD_DETAIL } from '../tested/point-cloud-settings.js';
import { applyReferenceLayerOpacity } from '../tested/transparent-layering.js';

const THREE = AFRAME.THREE;
const MEGABYTE = 1024 * 1024;
// Nodes are decoded in a worker, so more can be in flight than the library's
// default for tiles parsed on the main thread.
const MAX_PARSE_JOBS = 20;
// Largest dot, in CSS pixels at point size 1. Next to a street-level camera
// points would otherwise grow until they hide the view.
const MAX_POINT_PX = 12;

export function buildPointCloud(source, geo, options, { onStreaming, onDraw }) {
  if (!sourceCovers(source, geo.longitude, geo.latitude)) {
    return { object: null, info: { status: 'outside' } };
  }
  const anchor = resolveVerticalAnchor(geo);
  let settings = { ...options };
  let camera = null;
  let warned = false;

  const group = new THREE.Group();
  group.name = 'geo-layer point-cloud';

  // US surveys are in NAD83, Google 3D Tiles in WGS84. Only ellipsoidal heights
  // get the vertical part: for the others, street-geo's geoid height (EGM96)
  // is already a WGS84 one, and shifting them too is worse on average.
  const [north, up, east] = nad83ToWgs84Offset(geo.longitude, geo.latitude);
  group.position.set(north, source.ellipsoidalHeights ? up : 0, east);

  // Without an elevation, the survey's own ground at the origin goes to y = 0,
  // refined as nearer ground points arrive.
  let ground = null;
  const onGround = (near) => {
    if (anchor.mode !== 'self' || near.distance >= ground?.distance) return;
    const moved = !ground || Math.abs(near.height - ground.height) > 0.5;
    ground = near;
    group.position.y = -near.height;
    if (moved) plugin.recolor();
  };

  const tiles = new TilesRenderer(new URL('ept.json', source.baseUrl).href);
  // Renderers share one cache and one parse queue by default. This layer's
  // limits must not apply to Google 3D Tiles.
  const cache = new LRUCache();
  cache.unloadPriorityCallback = tiles.lruCache.unloadPriorityCallback;
  tiles.lruCache = cache;
  const parseQueue = new PriorityQueue();
  parseQueue.priorityCallback = tiles.parseQueue.priorityCallback;
  parseQueue.maxJobs = MAX_PARSE_JOBS;
  tiles.parseQueue = parseQueue;

  const plugin = new EptPlugin({
    crs: source.crs,
    origin: {
      longitude: geo.longitude,
      latitude: geo.latitude,
      ellipsoidalHeight: anchor.frameEllipsoidalHeight
    },
    // Heights that are ellipsoidal already need no geoid.
    geoidHeight: source.ellipsoidalHeights ? 0 : anchor.geoidHeight,
    pointScale: settings.pointSize,
    colorize: (node, center) =>
      colorPoints(node, settings.colorBy, center.y + group.position.y),
    onGround
  });
  tiles.registerPlugin(plugin);
  // Points are never clicked; the group would otherwise test every tile.
  tiles.group.raycast = () => false;
  group.add(tiles.group);

  const applyDetail = () => {
    const detail =
      POINT_CLOUD_DETAIL[settings.detail] || POINT_CLOUD_DETAIL.medium;
    tiles.errorTarget = detail.spacingPx;
    tiles.lruCache.maxBytesSize = detail.cacheMB * MEGABYTE;
    tiles.lruCache.minBytesSize = detail.cacheMB * MEGABYTE * 0.75;
  };
  applyDetail();

  tiles.addEventListener('load-model', ({ scene }) => {
    if (settings.opacity > 0) {
      applyReferenceLayerOpacity(scene, settings.opacity / 100);
    }
    onDraw();
  });
  tiles.addEventListener('tile-visibility-change', onDraw);
  tiles.addEventListener('tiles-load-start', () => onStreaming(true));
  tiles.addEventListener('tiles-load-end', () => onStreaming(false));

  const ready = new Promise((resolve, reject) => {
    tiles.addEventListener('load-root-tileset', () => resolve());
    tiles.addEventListener('load-error', ({ tile, error }) => {
      if (!tile) reject(error);
      else if (!warned) {
        // Its area just stays coarser. One line, not one per node.
        warned = true;
        console.warn(`geo-layer: part of ${source.id} did not load`, error);
      }
    });
  });

  // Requests that failed while the tab slept are not retried by themselves.
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') tiles.resetFailedTiles();
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  return {
    object: group,
    info: { status: 'ok', anchor: anchor.mode },
    tiles,
    ready,
    tick(activeCamera, renderer) {
      if (activeCamera !== camera) {
        if (camera) tiles.deleteCamera(camera);
        tiles.setCamera(activeCamera);
        camera = activeCamera;
      }
      tiles.setResolutionFromRenderer(camera, renderer);
      plugin.maxPointSize =
        MAX_POINT_PX * settings.pointSize * renderer.getPixelRatio();
      tiles.update();
    },
    applyOpacity(opacity) {
      tiles.forEachLoadedModel((scene) =>
        applyReferenceLayerOpacity(scene, opacity)
      );
    },
    restyle(data) {
      const recolor = data.colorBy !== settings.colorBy;
      settings = { ...data };
      plugin.pointScale = settings.pointSize;
      applyDetail();
      if (recolor) plugin.recolor();
    },
    dispose() {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      tiles.dispose();
    }
  };
}
