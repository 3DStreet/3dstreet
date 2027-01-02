/* global AFRAME */
import { TilesRenderer, LRUCache } from '3d-tiles-renderer';
import { createSceneFrame } from '../tested/geo-reference.js';
import { sourceCovers } from '../tested/geo-data-sources.js';
import { applyReferenceLayerOpacity } from '../tested/transparent-layering.js';
import { castGround } from './ground.js';
import {
  anchorCity,
  cityPin,
  sceneGroundHeight,
  terrainHeight
} from './elevation.js';
import { refine } from './refinement.js';
import { citySettings, wantsTile } from './settings.js';
import { NativeCity } from './city.js';
import { nativeIndex, regionDistance, viewWindow } from './native-index.js';
import { loadLabelFonts } from './labels.js';
const T = AFRAME.THREE;

// Waits before asking again for tiles that failed. After the last one, what
// did arrive is shown.
const RETRY_MS = [1500, 5000];
const hasFailed = (tile) => tile.internal?.loadingState === -1;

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
    extras: { skylineOnly: !!tile.skylineOnly },
    boundingVolume: volume(tile.boundsEastSouthM),
    content: { uri: tile.uri },
    refine: 'ADD',
    geometricError: 0,
    children: []
  };
}

// Keep spatial groups separate from the independent terrain and building
// refinement trees. One linear pass, even for the full regional archive.
function tileHierarchy(entries, native) {
  const parents = new Map();
  const regions = new Map();
  for (const entry of entries) {
    if (!entry.coarse) continue;
    const parent = node(entry);
    parents.set(entry.uri, parent);
    if (!native) continue;
    if (!regions.has(entry.region)) {
      const [x, y] = entry.region.split('_').map(Number);
      const east = (x + 0.5) * 4000;
      const north = (y + 0.5) * 4000;
      regions.set(entry.region, {
        extras: { east, north, coarse: 'f/' + entry.region + '.bin' },
        boundingVolume: volume([
          east - 2000,
          -north - 2000,
          east + 2000,
          -north + 2000
        ]),
        geometricError: Infinity,
        refine: 'ADD',
        children: []
      });
    }
    regions.get(entry.region).children.push(parent);
  }
  for (const entry of entries) {
    if (!entry.coarse) parents.get(entry.parent).children.push(node(entry));
  }
  return [...(native ? regions : parents).values()];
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
  }
  updateView(camera) {
    if (!this.city) return;
    const eye = new T.Vector3().setFromMatrixPosition(camera.matrixWorld);
    const dir = camera.getWorldDirection(new T.Vector3());
    // Keep the street underfoot in the nearest regions at shallow angles.
    // From high above, the target can be several regions away from the eye.
    const distance = dir.y < -0.01 ? Math.max(0, -eye.y / dir.y) : 0;
    const reach = Math.max(1800, eye.y * 4);
    eye.addScaledVector(dir, Math.min(distance, reach));
    this.tiles.group.worldToLocal(eye);
    this.city.view = viewWindow(eye.z, eye.x, this.city.view);
  }
  // A missing manifest or cancelled preview needs no decoder. Terminating
  // a starting worker can also interrupt its own script imports in dev.
  startWorker() {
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
    this.worker.onerror = (event) => {
      event.preventDefault();
      this.failed = true;
      this.cancel(event.message || 'Living worker failed');
    };
  }
  calculateTileViewError(tile, target) {
    if (!this.city) return false;
    if (!tile.content) {
      if (!tile.parent) return false;
      const region = tile.extras;
      const distance = regionDistance(region, this.city.view);
      region.distant = distance > 4000;
      if (region.coarse === this.pin?.coarse) {
        target.inView = true;
        target.error = Infinity;
        target.distance = 0;
        return true;
      }
      if (
        !region.distant ||
        (distance <= 8000 &&
          this.tiles.group.visible &&
          this.settings.display.skyline)
      ) {
        return false;
      }
      target.inView = false;
      return true;
    }
    // A saved camera can face away from the pin. Ask the renderer for its
    // terrain once, using the normal worker, cancellation and cache.
    if (this.pin && tile.content) {
      const uri = tile.content.uri;
      if (uri === this.pin.coarse || uri === this.pin.detail) {
        target.inView = true;
        target.distance = 0;
        target.error =
          uri === this.pin.coarse && this.pin.detail ? Infinity : 0;
        return true;
      }
      if (tile.parent?.content) {
        target.inView = false;
        return true;
      }
    }
    const parent = tile.parent;
    const distant = (parent.content ? parent.parent : parent).extras.distant;
    const uri = tile.content.uri;
    const allowed = distant ? /^[fl]\//.test(uri) : !tile.extras.skylineOnly;
    if (allowed && wantsTile(uri, this.settings, this.night)) {
      return false;
    }
    target.inView = false;
    return true;
  }
  cancel(message) {
    for (const job of this.pending.values()) job.reject(new Error(message));
    this.pending.clear();
  }
  dispose() {
    this.controller.abort();
    this.worker?.terminate();
    this.city?.dispose();
    this.cancel('Layer removed');
  }
  async loadRootTileset() {
    const { tiles } = this;
    const response = await fetch(tiles.rootURL, {
      signal: this.controller.signal
    });
    if (!response.ok) throw Error('Living Cities index unavailable');
    const index = await response.json();
    this.controller.signal.throwIfAborted();
    const native = index.tile === 1000 && index.tiles?.g;
    const {
      tiles: entries,
      framePolicy,
      extentKm
    } = native ? nativeIndex(index) : index;
    if (
      framePolicy.axes !== 'north,up,east' ||
      !entries.some((t) => t.coarse) ||
      (!native && entries.some((t) => !/^[-a-zA-Z0-9_]+\.lbt2$/.test(t.uri)))
    ) {
      throw Error('Unsupported Living Cities manifest');
    }
    const origin = framePolicy.origin;
    if (native) {
      this.city = new NativeCity(tiles);
      this.city.init(index);
      const pin = cityPin(index, this.geo);
      this.city.view = viewWindow(pin.east, pin.north);
      if (
        !entries.some((tile) => tile.uri === pin.coarse) ||
        (pin.detail && !entries.some((tile) => tile.uri === pin.detail))
      ) {
        throw Error('No Living Cities ground at this location');
      }
      const ground = sceneGroundHeight(this.geo);
      const height = ground === null ? null : ground - this.city.base;
      if (height === null) this.pin = pin;
      // Native north/up/east is flat everywhere. Tilting the entire plane
      // by the ECEF basis at a distant pin would also tilt the ocean.
      anchorCity(tiles.group, pin, height ?? 0);
    } else {
      // Research meshes are already in their baked ECEF tangent frame.
      tiles.group.quaternion.setFromRotationMatrix(
        basis(this.geo).transpose().multiply(basis(origin))
      );
      const frame = createSceneFrame(this.geo);
      tiles.group.position.fromArray(
        frame.toScene(
          origin.longitude,
          origin.latitude,
          origin.ellipsoidalHeight
        )
      );
      tiles.group.updateMatrixWorld(true);
    }
    const r = extentKm * 500;
    const root = {
      boundingVolume: volume([-r, -r, r, r]),
      geometricError: Infinity,
      refine: 'ADD',
      children: tileHierarchy(entries, native)
    };
    const set = { asset: { version: '1.1' }, geometricError: Infinity, root };
    await tiles.preprocessTileset(set, tiles.rootURL);
    return set;
  }
  // Wait for the detailed sample, or keep the parent on a missing child.
  // Either tile can finish first. Never re-anchor a visible layer.
  samplePin(uri, scene, sections) {
    const { pin } = this;
    if (!pin || (uri !== pin.coarse && uri !== pin.detail)) return;
    if (scene) {
      pin.height = terrainHeight(
        sections,
        pin.east - scene.position.z,
        scene.position.x - pin.north
      );
    }
    if (uri === pin.detail) pin.detail = null;
    if (!pin.detail && pin.height !== undefined) {
      anchorCity(this.tiles.group, pin, pin.height);
      this.pin = null;
    }
  }
  parseToMesh(buffer, tile, extension, url, signal) {
    if (this.city && extension === 'bin') {
      const kind = tile.content.uri[0];
      const groundSize = kind === 'f' ? 4000 : kind === 'g' ? 1000 : 0;
      return this.workerJob(buffer, signal, { groundSize }).then(({ s }) => {
        const scene = this.city.build(tile.content.uri, s);
        this.samplePin(tile.content.uri, scene, s);
        return scene;
      });
    }
    if (extension !== 'lbt2') return null;
    return this.decode(buffer, signal);
  }
  async workerJob(buffer, signal, native) {
    if (this.failed) throw new Error('Living worker failed');
    this.controller.signal.throwIfAborted();
    signal.throwIfAborted();
    if (!this.worker) this.startWorker();
    const id = ++this.sequence;
    const abort = () => {
      this.pending.get(id)?.reject(signal.reason);
      this.pending.delete(id);
    };
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      signal.addEventListener('abort', abort, { once: true });
      this.worker.postMessage({ id, buffer, native }, buffer ? [buffer] : []);
    }).finally(() => {
      this.pending.delete(id);
      signal.removeEventListener('abort', abort);
    });
  }
  async decode(buffer, signal) {
    const data = await this.workerJob(buffer, signal);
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

export function buildLiving(
  source,
  geo,
  options,
  { getEnvironment, getFlatteners, onDraw, onStreaming, renderOnDemand }
) {
  if (!sourceCovers(source, geo.longitude, geo.latitude)) {
    return { object: null, info: { status: 'outside' } };
  }
  const tiles = new TilesRenderer(
    new URL(source.baseUrl + 'meta.json', document.baseURI).href
  );
  const cache = new LRUCache();
  cache.unloadPriorityCallback = tiles.lruCache.unloadPriorityCallback;
  cache.maxBytesSize = 192 * 1024 * 1024;
  cache.minBytesSize = 128 * 1024 * 1024;
  tiles.lruCache = cache;
  const plugin = new LivingPlugin(geo);
  tiles.registerPlugin(plugin);
  tiles.group.raycast = (raycaster, hits) =>
    castGround(tiles, raycaster, hits, plugin.city?.streets.patches);
  tiles.loadSiblings = false;
  let camera;
  let webgl;
  const prepared = new Set();
  // Three links on compile(), but discovers uniforms on first use. Warm
  // one completed program per loading frame rather than stalling the reveal
  // on every material. This is optional on renderers without a program cache.
  const programs = new Set();
  function queuePrograms(materials) {
    for (const material of materials ?? []) {
      const program = webgl.properties?.get(material)?.currentProgram;
      if (program?.isReady && program.getUniforms) programs.add(program);
    }
  }
  const reflected = new Set();
  const unsubscribe = citySettings.subscribe(onDraw);
  let opacity = options.opacity / 100;
  let streaming = false;
  let shading = false;
  let labelRequest;
  let reported = false;
  function report(active) {
    streaming = active;
    const loading = streaming || shading || Boolean(labelRequest);
    if (reported !== loading && !plugin.controller.signal.aborted) {
      reported = loading;
      onStreaming(loading);
    }
  }
  tiles.addEventListener('tiles-load-start', () => report(true));
  tiles.addEventListener('tiles-load-end', () => report(false));
  async function loadShading() {
    const { signal } = plugin.controller;
    shading = true;
    report(streaming);
    try {
      await plugin.city.loadShading(signal, (buffer, signal, options) =>
        plugin.workerJob(buffer, signal, options)
      );
      onDraw();
    } catch (error) {
      if (!signal.aborted) {
        console.warn('Living Cities shading unavailable', error);
      }
    } finally {
      shading = false;
      report(streaming);
    }
  }
  async function loadLabels(city) {
    const { view } = city;
    labelRequest = new AbortController();
    const { signal } = labelRequest;
    report(streaming);
    try {
      const fonts = loadLabelFonts();
      let buffer;
      if (!city.hasGazetteer) {
        const response = await fetch(new URL('places.json', tiles.rootURL), {
          signal,
          priority: 'low'
        });
        if (!response.ok) throw Error('Missing place labels');
        buffer = await response.arrayBuffer();
      }
      const { places } = await plugin.workerJob(buffer, signal, {
        hoods: city.hoods,
        view,
        city: { name: source.city.name, squares: source.city.squares }
      });
      city.hasGazetteer = true;
      await fonts;
      signal.throwIfAborted();
      city.labelView = view;
      city.setPlaces(places);
      onDraw();
    } catch (error) {
      if (!signal.aborted) {
        city.labelView = view;
        city.setPlaces([]);
        console.warn('Living Cities labels unavailable', error);
      }
    } finally {
      labelRequest = null;
      report(streaming);
    }
  }
  function style(scene) {
    applyReferenceLayerOpacity(scene, opacity);
    if (plugin.city) {
      // Draw the opaque map first. Paths test against terrain and don't
      // write depth, so their bias can't cover an authored street or object.
      scene.renderOrder = opacity === 1 ? -1 : 0;
      scene.traverse((child) => {
        if (child.isPoints) {
          child.material.transparent = true;
          child.renderOrder = 30;
        } else if (opacity === 1 && child.isMesh) {
          child.renderOrder = child.material.userData.cityOrder;
        }
      });
    }
  }
  tiles.addEventListener('load-model', ({ scene, tile }) => {
    for (const mesh of scene.children) {
      const index = mesh.geometry?.userData.groundIndex;
      if (index) {
        tiles.resourceTracker.track(tile, index, {
          label: 'groundIndex',
          bytes: index.byteLength
        });
      }
    }
    if (opacity > 0) style(scene);
    // Start linking the real preview shaders as their first meshes arrive.
    // Waiting for all parents to be ready puts every link on the reveal frame.
    if (plugin.city && !tiles.group.visible && webgl) {
      const kind = tile.content.uri[0];
      if (!prepared.has(kind)) {
        let root = object;
        while (root.parent) root = root.parent;
        if (!prepared.size) {
          queuePrograms(webgl.compile(plugin.city.sea, camera, root));
          if (plugin.settings.display.occlusion && opacity === 1) {
            plugin.city.prepareOcclusion(webgl, queuePrograms);
          }
        }
        queuePrograms(webgl.compile(scene, camera, root));
        prepared.add(kind);
      }
    }
    if (plugin.city && plugin.settings.display.reflections && webgl) {
      for (const mesh of scene.children) {
        if (mesh.userData.cityCaster !== 'mesh') continue;
        const order = mesh.material.userData.cityOrder;
        if (reflected.has(order)) continue;
        plugin.city.prepareReflection(webgl, camera, mesh);
        reflected.add(order);
      }
    }
    onDraw();
  });
  tiles.addEventListener('dispose-model', ({ tile, scene }) => {
    plugin.city?.reflections?.forget(scene);
    if (tile.children.length) tile.geometricError = 0;
  });
  tiles.addEventListener('tile-visibility-change', onDraw);
  let reveal;
  let giveUp;
  let failure = null;
  let lastError = null;
  const failedTiles = new Set();
  let retry = null;
  let retries = 0;
  const ready = new Promise((resolve, reject) => {
    reveal = resolve;
    giveUp = (error) => {
      failure = error;
      reject(error);
    };
    tiles.addEventListener('load-root-tileset', () => onDraw());
    tiles.addEventListener('load-error', ({ tile, error }) => {
      if (plugin.controller.signal.aborted) return;
      if (!tile) return giveUp(error);
      plugin.samplePin(tile.content.uri);
      console.warn('Living tile unavailable', error);
      lastError = error;
      failedTiles.add(tile);
      if (retry === null && retries < RETRY_MS.length) {
        retry = setTimeout(() => {
          retry = null;
          // The library's own resetFailedTiles stops at tiles it has not
          // visited yet. Out of the cache, a failed tile is asked for again.
          for (const failed of failedTiles) {
            if (!hasFailed(failed)) continue;
            tiles.lruCache.remove(failed);
            tiles.stats.failed--;
          }
          failedTiles.clear();
          onDraw();
        }, RETRY_MS[retries++]);
      }
      onDraw();
    });
  });
  // The city's own panels and place labels follow what is on screen.
  let shown = true;
  function publish() {
    const active = shown && tiles.group.visible;
    citySettings.setState({
      active,
      city: active ? source.city : null,
      built: active ? plugin.city.built : null,
      origin: active
        ? { latitude: geo.latitude, longitude: geo.longitude }
        : null
    });
  }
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
    // Capture can start before the picker commits, or between geometry
    // becoming idle and the last material/label request settling.
    get preparing() {
      if (failure) return false;
      const city = plugin.city;
      return Boolean(
        !tiles.group.visible ||
        retry !== null ||
        reported ||
        city?.lens?.pending ||
        (city?.lens &&
          plugin.settings.display.sharpen &&
          !city.lens.sharpReady) ||
        (city && plugin.settings.display.labels && city.labelView !== city.view)
      );
    },
    // Hidden by the user: the layer no longer ticks, so its labels, which are
    // page elements, have to go now.
    setShown(value) {
      if (shown === value) return;
      shown = value;
      if (!plugin.city || !tiles.group.visible) return;
      if (!shown) {
        labelRequest?.abort();
        plugin.city.labels.clear();
      }
      publish();
      onDraw();
    },
    get fittedStreets() {
      return plugin.city?.streets.footprints;
    },
    tick(active, renderer) {
      webgl = renderer;
      if (camera !== active) {
        if (camera) tiles.deleteCamera(camera);
        camera = active;
        tiles.setCamera(camera);
      }
      tiles.setResolutionFromRenderer(camera, renderer);
      const env = getEnvironment?.();
      plugin.settings = citySettings.getState();
      plugin.night = env?.data.preset === 'night';
      plugin.updateView(camera);
      tiles.update();
      if (!tiles.root) return;
      const visible = (t) =>
        t.traversal?.lastFrameVisited === tiles.frameCount &&
        t.traversal.inFrustum;
      const needed = plugin.city
        ? tiles.root.children
            .filter((t) => visible(t) && !t.extras.distant)
            .flatMap((region) => region.children.filter(visible))
        : tiles.root.children.filter(visible);
      // One tile that never arrives must not hide the rest of the city.
      const gaveUp = retry === null && retries === RETRY_MS.length;
      const arrived = (t) => tiles.visibleTiles.has(t);
      const settled =
        needed.length > 0 &&
        needed.every((t) => arrived(t) || (gaveUp && hasFailed(t)));
      if (
        gaveUp &&
        !failure &&
        !tiles.group.visible &&
        (plugin.pin
          ? needed.some(
              (t) => t.content.uri === plugin.pin.coarse && hasFailed(t)
            )
          : settled && !needed.some(arrived))
      ) {
        giveUp(lastError);
      }
      if (!failure && !plugin.pin && settled) {
        if (!tiles.group.visible) {
          programs.clear();
          tiles.group.visible = true;
          if (plugin.city) {
            renderOnDemand?.activate();
            renderOnDemand?.retain();
            publish();
            loadShading();
          }
          reveal();
          onDraw();
        }
        for (const parent of needed) {
          if (!parent.geometricError) {
            // Approximate coarse building error in metres for screen-space selection.
            parent.geometricError = plugin.city ? 32 : 18;
            onDraw();
          }
        }
      }
      if (programs.size) {
        for (const program of programs) {
          if (!program.program) programs.delete(program);
          else if (program.isReady()) {
            programs.delete(program);
            program.getUniforms();
            break;
          }
        }
        if (programs.size) onDraw();
      }
      for (const parent of tiles.visibleTiles) {
        if (parent.children.length) {
          refine(parent, tiles.visibleTiles, tiles.frameCount);
        }
      }
      if (tiles.group.visible && plugin.city) {
        const mirror = plugin.city.reflections;
        if (!reported && mirror?.pending.length && !renderer.xr.isPresenting) {
          mirror.prime(renderer, camera, plugin.city.u);
          onDraw();
        }
        if (!plugin.settings.display.labels) labelRequest?.abort();
        else if (
          !reported &&
          !mirror?.pending.length &&
          plugin.city.labelView !== plugin.city.view
        ) {
          loadLabels(plugin.city);
        }
        plugin.city.update(
          camera,
          renderer,
          opacity,
          env,
          plugin.settings,
          getFlatteners(),
          onDraw
        );
      }
    },
    applyOpacity(value) {
      opacity = value;
      tiles.forEachLoadedModel(style);
    },
    dispose() {
      unsubscribe();
      clearTimeout(retry);
      labelRequest?.abort();
      tiles.removeEventListener('tile-visibility-change', onDraw);
      if (plugin.city && tiles.group.visible) {
        renderOnDemand?.release();
        tiles.group.visible = false;
        publish();
      }
      if (!tiles.root || tiles.loadingTiles.size) {
        // Let the renderer abort outstanding tile requests immediately.
        tiles.dispose();
      } else {
        // Detach now, including the worker, labels and shared render targets.
        // Freeing hundreds of cached meshes can wait until after this click.
        tiles.group.removeFromParent();
        tiles.unregisterPlugin(plugin);
        setTimeout(() => tiles.dispose(), 0);
      }
    }
  };
}
