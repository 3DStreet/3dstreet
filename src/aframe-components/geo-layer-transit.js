/* global AFRAME */
/**
 * `transit` layer kind for `geo-layer`: an agency's routes as strips on the
 * streets and its vehicles where they were reported, moving. The model is in
 * src/tested/transit.js, the relay in public/functions/transit.js, the doc is
 * docs/transit-layers.md. Vehicles are never entities and never saved.
 */
import { createSceneFrame } from '../tested/geo-reference.js';
import {
  buildPaths,
  createTracker,
  cutPath,
  decodeVehicles,
  pathSlice,
  vehicleGrowth,
  vehicleStyle
} from '../tested/transit.js';
import {
  createTier,
  densify,
  packTier,
  pushStrip
} from '../tested/street-strips.js';
import { applyReferenceLayerOpacity } from '../tested/transparent-layering.js';
import { transitBaseURL } from '../shared/utils/emulators.js';
import { buildStripMeshes, createDrape } from './street-strip-meshes.js';

const THREE = AFRAME.THREE;

const STRIP_WIDTH_M = 5;
const LIFT_M = { flat: 0.2, draped: 0.5 };
// Nearer than this the strips fade out: up close, the street they are on is
// what people look at, and it may be one they are redesigning.
const FADE_M = { gone: 120, full: 300 };
// Vehicles near enough to be models stand on the street: a managed street's
// surface is this far above its origin.
const STREET_LIFT_M = 0.15;
// Points of a route that are put on the ground, and the longest piece of it
// that is: pieces far from the camera are left alone (street-strip-meshes.js).
const GROUND_STEP_M = 15;
const PIECE_M = 1000;
// Far enough for a view over a whole city; vehicles need the ground there too.
const GROUND_RANGE_M = 8000;
// Enlarged more than this, a vehicle is a block in its route's colour; nearer,
// its model.
const MODEL_GROWTH = 1.8;
// Seconds in which a vehicle glides to where a late report puts it.
const GLIDE_S = 1.5;
// How long after a failed request to try again, at least.
const RETRY_S = 30;

const _matrix = new THREE.Matrix4();
const _position = new THREE.Vector3();
const _quaternion = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _camera = new THREE.Vector3();
const _color = new THREE.Color();
const _partMatrix = new THREE.Matrix4();
const _copiedMatrix = new THREE.Matrix4();
const _copiedColor = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

const sourceURL = (source, file) => transitBaseURL() + source.baseUrl + file;

// One fetch per agency, shared by every layer instance and rebuild.
const routeFiles = new Map();

export function loadTransit(source) {
  if (!routeFiles.has(source.id)) {
    const promise = fetch(sourceURL(source, 'routes.json'))
      .then((response) => {
        if (!response.ok) throw new Error(`routes: HTTP ${response.status}`);
        return response.json();
      })
      .catch((err) => {
        // Let a later rebuild retry instead of caching the failure.
        routeFiles.delete(source.id);
        throw err;
      });
    routeFiles.set(source.id, promise);
  }
  return routeFiles.get(source.id).then((routes) => ({ source, routes }));
}

// Leave out more of a strip's pixels the nearer it is, so that it needs no
// transparency and keeps its place in the drawing order.
function fadeNearCamera(material) {
  const compile = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    compile?.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>
      if (
        smoothstep(${FADE_M.gone}.0, ${FADE_M.full}.0, length(vViewPosition)) <=
        fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))
      ) discard;`
    );
  };
  const key = material.customProgramCacheKey?.() ?? '';
  material.customProgramCacheKey = () => `${key}-transit-fade`;
}

// The routes as strips, one tier per colour, and where the ground is along
// them: the strips' own vertices, once createDrape() has moved them.
function buildRoutes(routes, paths, radius) {
  const colorOf = ({ color, type }) => color || vehicleStyle(type).color;
  const colors = [...new Set(routes.map(colorOf))];
  const tiers = colors.map(createTier);
  const chains = [];
  const ground = new Map();
  for (const path of paths) {
    const tier = colors.indexOf(colorOf(routes[path.route]));
    const samples = [];
    for (const piece of cutPath(path, radius, PIECE_M)) {
      const pts = densify(pathSlice(path, piece), GROUND_STEP_M);
      const strip = pushStrip(tiers[tier], pts, STRIP_WIDTH_M);
      chains.push([{ tier, ...strip }]);
      let s = piece.from;
      pts.forEach((pt, k) => {
        if (k) s += Math.hypot(pt[0] - pts[k - 1][0], pt[1] - pts[k - 1][1]);
        samples.push({ s, tier, vertex: strip.first + k * strip.perPoint });
      });
    }
    ground.set(path, samples);
  }
  const packed = tiers.map(packTier);
  const { group, meshes } = buildStripMeshes(
    packed,
    colors.map((color) => ({ color, name: `route ${color}` })),
    LIFT_M.flat
  );
  for (const mesh of meshes) if (mesh) fadeNearCamera(mesh.material);
  const heightOf = ({ tier, vertex }) => packed[tier].positions[vertex * 3 + 1];
  return {
    group,
    chains: chains.length,
    drape: createDrape(packed, chains, meshes, LIFT_M, GROUND_RANGE_M),
    /** How far above the ground the strips are now. */
    lift: () => meshes.find(Boolean).position.y,
    /** Ground height `s` metres along a path; null where it is not drawn. */
    groundAt(path, s) {
      const samples = ground.get(path);
      if (!samples?.length) return null;
      let lo = 0;
      let hi = samples.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (samples[mid].s <= s) lo = mid;
        else hi = mid;
      }
      const a = samples[lo];
      const b = samples[hi];
      const t =
        b.s > a.s ? Math.min(1, Math.max(0, (s - a.s) / (b.s - a.s))) : 0;
      return heightOf(a) * (1 - t) + heightOf(b) * t;
    }
  };
}

/** Instances of the same geometry that grow in number as they are needed. */
function createInstances(parent, parts, onCreate) {
  let meshes = [];
  let capacity = 0;
  let count = 0;
  const drop = () => {
    for (const mesh of meshes) {
      parent.remove(mesh);
      mesh.dispose();
    }
    meshes = [];
  };
  return {
    begin() {
      count = 0;
    },
    add(matrix, color) {
      if (count === capacity) {
        const old = meshes;
        capacity = Math.max(32, capacity * 2);
        meshes = parts.map(({ geometry, material }, i) => {
          const mesh = new THREE.InstancedMesh(geometry, material, capacity);
          // They are all over the city; its own bounds are one vehicle's.
          mesh.frustumCulled = false;
          mesh.raycast = () => {};
          mesh.castShadow = false;
          mesh.count = 0;
          for (let k = 0; old[i] && k < count; k++) {
            old[i].getMatrixAt(k, _copiedMatrix);
            mesh.setMatrixAt(k, _copiedMatrix);
            if (old[i].instanceColor) {
              old[i].getColorAt(k, _copiedColor);
              mesh.setColorAt(k, _copiedColor);
            }
          }
          parent.add(mesh);
          return mesh;
        });
        for (const mesh of old) {
          parent.remove(mesh);
          mesh.dispose();
        }
        onCreate();
      }
      parts.forEach(({ matrix: local }, i) => {
        if (local) {
          meshes[i].setMatrixAt(
            count,
            _partMatrix.multiplyMatrices(matrix, local)
          );
        } else meshes[i].setMatrixAt(count, matrix);
        if (color) meshes[i].setColorAt(count, color);
      });
      count++;
    },
    end() {
      for (const mesh of meshes) {
        mesh.count = count;
        mesh.visible = count > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    },
    dispose: drop
  };
}
// A block a metre in each direction, standing on the ground, with darker sides.
function blockPart() {
  const geometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const normal = geometry.attributes.normal;
  const colors = new Float32Array(normal.count * 3);
  for (let i = 0; i < normal.count; i++) {
    const shade = normal.getY(i) > 0.5 ? 1 : normal.getX(i) ? 0.72 : 0.55;
    colors.fill(shade, i * 3, i * 3 + 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return {
    geometry,
    material: new THREE.MeshBasicMaterial({ vertexColors: true })
  };
}

/** The meshes of a catalog model, by mixin id. */
function loadModelParts(mixinId) {
  const value = document.getElementById(mixinId)?.getAttribute('gltf-model');
  const url = /^url\((.+)\)$/.exec(value)?.[1] ?? value;
  if (!url) return Promise.reject(new Error(`no model ${mixinId}`));
  // A-Frame's own loader: Draco is set up there.
  const gltf = AFRAME.scenes[0].systems['gltf-model'];
  const loader = new THREE.GLTFLoader();
  const draco = gltf.getDRACOLoader();
  if (draco) loader.setDRACOLoader(draco);
  return loader.loadAsync(url).then(({ scene }) => {
    scene.updateMatrixWorld(true);
    const parts = [];
    scene.traverse((node) => {
      if (!node.isMesh) return;
      parts.push({
        geometry: node.geometry,
        material: node.material,
        matrix: node.matrixWorld.clone()
      });
    });
    return parts;
  });
}

/**
 * Build the layer for one street-geo origin.
 *
 * `info` is live, and `onInfo` says when it changed:
 *   status    'ok', or 'empty' with no route within the radius
 *   feed      'loading' | 'live' | 'not-configured' | 'down'
 *   vehicles  how many are shown
 *   reported  Unix seconds of the latest report
 */
export function buildTransitLayer(
  { source, routes },
  geo,
  options,
  { onDraw, onInfo }
) {
  const frame = createSceneFrame(geo);
  const toScene = (lon, lat) => frame.toScene(lon, lat);
  const paths = buildPaths(routes, toScene);
  const { radius } = options;
  const lines = buildRoutes(routes.routes, paths, radius);
  if (!lines.chains) return { object: null, info: { status: 'empty' } };

  const info = { status: 'ok', feed: 'loading', vehicles: 0, reported: null };
  const tracker = createTracker(routes, paths, toScene);
  const styles = routes.routes.map((route) => ({
    ...vehicleStyle(route.type),
    ...(route.color && { color: route.color })
  }));
  const unknownStyle = vehicleStyle();

  const object = new THREE.Group();
  object.name = 'geo-layer transit';
  object.add(lines.group);
  let settings = options;
  let opacity = options.opacity / 100;
  const applyOpacity = (value = opacity) => {
    opacity = value;
    applyReferenceLayerOpacity(object, opacity);
  };
  const applySettings = () => {
    lines.group.visible = settings.routes;
  };
  applySettings();

  const blocks = createInstances(object, [blockPart()], () => applyOpacity());
  // By mixin id: undefined not asked for, null loading or failed.
  const models = {};
  const modelFor = (id) => {
    if (id && models[id] === undefined) {
      models[id] = null;
      loadModelParts(id)
        .then((parts) => {
          if (disposed) return;
          models[id] = createInstances(object, parts, () => applyOpacity());
        })
        .catch((err) => console.warn(`transit: could not load ${id}`, err));
    }
    return models[id];
  };

  // --- Reading the feed ---
  let disposed = false;
  let isFetching = false;
  let nextFetch = 0;
  // Seconds to add to this computer's clock to get the relay's.
  let clockOffset = 0;
  const abort = new AbortController();

  async function fetchVehicles() {
    isFetching = true;
    let retry = source.pollS;
    try {
      const response = await fetch(sourceURL(source, 'vehicles.pb'), {
        signal: abort.signal
      });
      if (!response.ok) {
        const { reason } = await response.json().catch(() => ({}));
        info.feed = reason === 'not-configured' ? reason : 'down';
        throw new Error(`vehicles: HTTP ${response.status}`);
      }
      const servedAt = Number(response.headers.get('X-Served-At'));
      const reports = decodeVehicles(
        new Uint8Array(await response.arrayBuffer())
      );
      if (disposed) return;
      if (servedAt) clockOffset = (servedAt - Date.now()) / 1000;
      tracker.observe(reports);
      info.feed = 'live';
      info.reported = reports.reduce(
        (latest, { time }) => Math.max(latest, time),
        info.reported ?? 0
      );
    } catch (err) {
      if (disposed) return;
      if (info.feed !== 'not-configured') info.feed = 'down';
      console.warn(`transit: ${source.id}`, err);
      retry = Math.max(RETRY_S, source.pollS);
    } finally {
      isFetching = false;
      nextFetch = performance.now() + retry * 1000;
      if (!disposed) {
        draw();
        onInfo?.();
      }
    }
  }

  // --- Drawing ---
  // What is on screen, to glide from when a late report moves a vehicle.
  let shown = new Map();
  let drawnAt = performance.now();

  function draw() {
    const now = performance.now();
    const ease = 1 - Math.exp(-(now - drawnAt) / 1000 / GLIDE_S);
    drawnAt = now;
    const time = Date.now() / 1000 + clockOffset - source.delayS;
    const next = new Map();
    const sets = [blocks, ...Object.values(models).filter(Boolean)];
    for (const set of sets) set.begin();
    for (const vehicle of tracker.at(time)) {
      let { x, z, yaw } = vehicle;
      if (Math.hypot(x, z) > radius) continue;
      const before = shown.get(vehicle.id);
      if (before) {
        const gap = Math.hypot(x - before.x, z - before.z);
        if (gap > 1 && gap < 400) {
          x = before.x + (x - before.x) * ease;
          z = before.z + (z - before.z) * ease;
        }
      }
      yaw ??= before?.yaw ?? 0;
      const y =
        (vehicle.path && lines.groundAt(vehicle.path, vehicle.s)) ??
        before?.y ??
        0;
      next.set(vehicle.id, { x, y, z, yaw });
      const style = styles[vehicle.route] ?? unknownStyle;
      const [width, height, length] = style.size;
      _position.set(x, y + STREET_LIFT_M, z);
      const growth = vehicleGrowth(_position.distanceTo(_camera), length);
      const size = growth * settings.vehicleSize;
      _quaternion.setFromAxisAngle(UP, yaw);
      const model = growth < MODEL_GROWTH ? modelFor(style.model) : null;
      if (model) {
        _scale.setScalar(size);
        model.add(_matrix.compose(_position, _quaternion, _scale));
      } else {
        if (settings.routes) _position.y = y + lines.lift();
        // Enlarged, a block as thin as a bus would still be a sliver.
        const wide = Math.min(2, 1 + (growth - 1) / 6);
        _scale.set(width * size * wide, height * size, length * size);
        _color.set(style.color);
        blocks.add(_matrix.compose(_position, _quaternion, _scale), _color);
      }
    }
    for (const set of sets) set.end();
    shown = next;
    info.vehicles = next.size;
    if (next.size) onDraw?.();
  }

  return {
    object,
    info,
    drape: lines.drape,
    applyOpacity,
    restyle(data) {
      settings = data;
      applySettings();
    },
    // Not called while the layer is hidden, so a hidden layer does not fetch.
    tick(camera) {
      if (!isFetching && performance.now() >= nextFetch) fetchVehicles();
      camera.getWorldPosition(_camera);
      draw();
    },
    dispose() {
      disposed = true;
      abort.abort();
      blocks.dispose();
      for (const model of Object.values(models)) model?.dispose();
    }
  };
}

export const transitKind = { load: loadTransit, build: buildTransitLayer };
