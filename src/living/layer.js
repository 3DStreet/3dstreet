/* global AFRAME */
import { TilesRenderer, LRUCache } from '3d-tiles-renderer';
import { createSceneFrame } from '../tested/geo-reference.js';
import { sourceCovers } from '../tested/geo-data-sources.js';
import { applyReferenceLayerOpacity } from '../tested/transparent-layering.js';
const T = AFRAME.THREE;

// Columns of the local north/up/east basis in ECEF.
function basis({ latitude, longitude }) {
  const lat = (latitude * Math.PI) / 180;
  const lon = (longitude * Math.PI) / 180;
  const up = new T.Vector3(
    Math.cos(lat) * Math.cos(lon),
    Math.cos(lat) * Math.sin(lon),
    Math.sin(lat)
  );
  const east = new T.Vector3(-Math.sin(lon), Math.cos(lon), 0);
  return new T.Matrix4().makeBasis(
    new T.Vector3().crossVectors(up, east),
    up,
    east
  );
}

function volume([w, n, e, s]) {
  // Allow for footprints crossing a tile edge and curvature of the baked plane.
  return {
    box: [
      -(n + s) / 2,
      150,
      (w + e) / 2,
      (s - n) / 2 + 100,
      0,
      0,
      0,
      200,
      0,
      0,
      0,
      (e - w) / 2 + 100
    ]
  };
}
function node(tile) {
  return {
    boundingVolume: volume(tile.boundsEastSouthM),
    content: { uri: tile.uri },
    refine: 'ADD',
    geometricError: 0,
    children: []
  };
}

class LivingPlugin {
  name = 'LBT2';
  priority = -1000;
  controller = new AbortController();
  pending = new Map();
  sequence = 0;
  init(tiles) {
    this.tiles = tiles;
  }
  constructor(geo) {
    this.geo = geo;
    this.worker = new Worker(new URL('./living.worker.js', import.meta.url), {
      type: 'module'
    });
    this.worker.onmessage = ({ data }) => {
      const job = this.pending.get(data.id);
      if (!job) return;
      this.pending.delete(data.id);
      if (data.error) job.reject(new Error(data.error));
      else job.resolve(data);
    };
    this.worker.onerror = () => this.cancel('Living worker failed');
  }
  cancel(message) {
    for (const job of this.pending.values()) job.reject(new Error(message));
    this.pending.clear();
  }
  dispose() {
    this.controller.abort();
    this.worker.terminate();
    this.cancel('Layer removed');
  }
  async loadRootTileset() {
    const { tiles } = this;
    const response = await fetch(tiles.rootURL, {
      signal: this.controller.signal
    });
    if (!response.ok) throw Error('Living Cities index unavailable');
    const { tiles: entries, framePolicy, extentKm } = await response.json();
    const origin = framePolicy.origin;
    const frame = createSceneFrame(this.geo);
    tiles.group.position.fromArray(
      frame.toScene(origin.longitude, origin.latitude, origin.ellipsoidalHeight)
    );
    tiles.group.quaternion.setFromRotationMatrix(
      basis(this.geo).transpose().multiply(basis(origin))
    );
    tiles.group.updateMatrixWorld(true);
    const r = extentKm * 500;
    const root = {
      boundingVolume: volume([-r, -r, r, r]),
      geometricError: Infinity,
      refine: 'ADD',
      children: entries
        .filter((t) => t.coarse)
        .map((t) => ({
          ...node(t),
          children: entries.filter((c) => c.parent === t.uri).map(node)
        }))
    };
    const set = { asset: { version: '1.1' }, geometricError: Infinity, root };
    await tiles.preprocessTileset(set, tiles.rootURL);
    return set;
  }
  parseToMesh(buffer, tile, extension, url, signal) {
    if (extension !== 'lbt2') return null;
    return this.decode(buffer, signal);
  }
  async decode(buffer, signal) {
    const id = ++this.sequence;
    const abort = () => {
      this.pending.get(id)?.reject(signal.reason);
      this.pending.delete(id);
    };
    const data = await new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      signal.addEventListener('abort', abort, { once: true });
      this.worker.postMessage({ id, buffer }, [buffer]);
    }).finally(() => signal.removeEventListener('abort', abort));
    const geometry = new T.BufferGeometry();
    geometry.setAttribute(
      'position',
      new T.BufferAttribute(new Float32Array(data.positions), 3)
    );
    geometry.setAttribute('normal', new T.BufferAttribute(data.normals, 3));
    const { min, max, center, radius } = data.bounds;
    geometry.boundingBox = new T.Box3(
      new T.Vector3(...min),
      new T.Vector3(...max)
    );
    geometry.boundingSphere = new T.Sphere(new T.Vector3(...center), radius);
    geometry.setAttribute('color', new T.BufferAttribute(data.colors, 3, true));
    return new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 })
    );
  }
}

// ADD keeps coarse content resident and lets the renderer request only
// in-frustum children. Replace as a unit, including after a camera change.
function refine(parent, visible) {
  const mesh = parent.engineData?.scene;
  if (!mesh) return;
  const wanted = parent.children.filter(
    (c) => c.traversal?.inFrustum && c.traversal.used
  );
  const complete = wanted.length > 0 && wanted.every((c) => visible.has(c));
  mesh.visible = !complete;
  for (const child of parent.children) {
    if (child.engineData?.scene) child.engineData.scene.visible = complete;
  }
}

export function buildLiving(source, geo, options, { onDraw, onStreaming }) {
  if (!sourceCovers(source, geo.longitude, geo.latitude)) {
    return { object: null, info: { status: 'outside' } };
  }
  const tiles = new TilesRenderer(source.dataUrl);
  const cache = new LRUCache();
  cache.unloadPriorityCallback = tiles.lruCache.unloadPriorityCallback;
  cache.maxBytesSize = 192 * 1024 * 1024;
  cache.minBytesSize = 128 * 1024 * 1024;
  tiles.lruCache = cache;
  tiles.registerPlugin(new LivingPlugin(geo));
  tiles.group.raycast = () => false;
  tiles.loadSiblings = false;
  let camera;
  let opacity = options.opacity / 100;
  tiles.addEventListener('tiles-load-start', () => onStreaming(true));
  tiles.addEventListener('tiles-load-end', () => onStreaming(false));
  tiles.addEventListener('load-model', ({ scene }) => {
    if (opacity > 0) applyReferenceLayerOpacity(scene, opacity);

    onDraw();
  });
  tiles.addEventListener('dispose-model', ({ tile }) => {
    if (tile.children.length) tile.geometricError = 0;
  });
  tiles.addEventListener('tile-visibility-change', onDraw);
  let reveal;
  const ready = new Promise((resolve, reject) => {
    reveal = resolve;
    tiles.addEventListener('load-root-tileset', () => {
      onDraw();
    });
    tiles.addEventListener('load-error', ({ tile, error }) => {
      if (!tile || tile.children.length) reject(error);
      else console.warn('Living tile unavailable', error);
    });
  });
  // Keep the layer out of the draw pass until every visible quadrant has
  // coarse coverage. The wrapper owns the user's opacity/visibility.
  const object = new T.Group();
  object.add(tiles.group);
  tiles.group.visible = false;
  return {
    object,
    tiles,
    info: { status: 'ok' },
    ready,
    tick(active, renderer) {
      if (camera !== active) {
        if (camera) tiles.deleteCamera(camera);
        camera = active;
        tiles.setCamera(camera);
      }
      tiles.setResolutionFromRenderer(camera, renderer);
      tiles.update();
      if (!tiles.root) return;
      const parents = tiles.root.children;
      const needed = parents.filter((t) => t.traversal?.inFrustum);
      if (needed.length && needed.every((t) => tiles.visibleTiles.has(t))) {
        if (!tiles.group.visible) {
          tiles.group.visible = true;
          reveal();
          onDraw();
        }
        for (const parent of needed) {
          if (!parent.geometricError) {
            parent.geometricError = 12;
            onDraw();
          }
        }
      }
      for (const parent of parents) {
        refine(parent, tiles.visibleTiles);
      }
    },
    applyOpacity(value) {
      opacity = value;
      tiles.forEachLoadedModel((scene) =>
        applyReferenceLayerOpacity(scene, value)
      );
    },
    dispose() {
      tiles.dispose();
    }
  };
}
