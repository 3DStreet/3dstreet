/**
 * Diagnostic captures for AI tools (#2226): render one explicit pose in one
 * or more layer modes without moving the editor viewport.
 *
 *   composite  the scene as it is shown (design + map)
 *   design     the design only: the map layers (#reference-layers) hidden
 *   map        the map only: the design (#street-container, which also holds
 *              the batched meshes) hidden
 *
 * Every pass of one call uses the same capture camera, resolved once and
 * never re-fitted, so a fixed point lands on the same pixel in every image.
 *
 * How it stays out of the user's way:
 *   - The capture camera is a separate THREE camera; the editor camera, its
 *     controls and the viewport framing are never touched.
 *   - It is drawn into the bottom-left of the editor canvas with the
 *     renderer's own pipeline (tone mapping and colour space identical to
 *     the viewport), copied out, and the editor view is redrawn in the same
 *     task, so the canvas never shows the capture.
 *   - Layer modes hide a root's object3D for the length of one synchronous
 *     render and restore it before returning: no entity attribute, command,
 *     history entry or autosave ever sees it (this is why the
 *     setAttribute('visible') rule does not apply here).
 *   - For the map, the capture camera is registered with every tile layer
 *     (3d-tiles-renderer refines for all registered cameras) and the call
 *     waits, bounded, until the tiles for THAT camera are idle, then
 *     unregisters it. Everything is restored in `finally`, on errors and
 *     timeouts too.
 */
import * as THREE from 'three';
import {
  cameraMatrixHash,
  projectToImage,
  resolvePose,
  resolvePoseTarget
} from './cameraPose.js';
import { isGeospatialActive } from './geoFrame.js';
import { readMapReadiness, waitForMapReady } from './mapReadiness.js';

export const CAPTURE_LAYERS = Object.freeze(['composite', 'design', 'map']);
export const MIN_OUTPUT_PX = 16;
export const DEFAULT_OUTPUT_WIDTH = 1280;
export const DEFAULT_READY_TIMEOUT_MS = 10000;
export const MAX_CONTROL_POINTS = 50;

function layerRoots(doc) {
  return {
    design: doc.getElementById('street-container'),
    map: doc.getElementById('reference-layers')
  };
}

/** The TilesRenderer of every mounted map layer, with its name. */
export function tileLayers(doc = document) {
  const geoEl = doc.getElementById('reference-layers');
  if (!geoEl) return [];
  const out = [];
  geoEl.querySelectorAll('[google-maps-aerial]').forEach((el) => {
    const tiles = el.components?.['google-maps-aerial']?.tiles;
    if (tiles) out.push({ name: 'google3d', tiles });
  });
  geoEl.querySelectorAll('[tiled-basemap]').forEach((el) => {
    const tiles = el.components?.['tiled-basemap']?.tiles;
    if (tiles) out.push({ name: el.id || 'basemap', tiles });
  });
  return out;
}

/**
 * Register `camera` with each tile layer at the output resolution, so the
 * tiles refine for the capture view. Returns the function that undoes it
 * (and only what it did: a camera a layer already had stays).
 */
export function registerCaptureCamera(layers, camera, width, height) {
  const added = [];
  try {
    for (const { tiles } of layers) {
      const had =
        typeof tiles.hasCamera === 'function' && tiles.hasCamera(camera);
      if (!had) {
        tiles.setCamera(camera);
        added.push(tiles);
      }
      tiles.setResolution?.(camera, width, height);
    }
  } catch (error) {
    for (const tiles of added) tiles.deleteCamera(camera);
    throw error;
  }
  return () => {
    for (const tiles of added) {
      try {
        tiles.deleteCamera(camera);
      } catch (error) {
        console.error('capture: could not unregister the camera:', error);
      }
    }
  };
}

function intIn(value, name, min, max) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(
      `${name} must be a whole number of pixels from ${min} to ${max} (got ${value}).`
    );
  }
  return n;
}

/**
 * Output size in pixels. Defaults: width min(1280, canvas width), height
 * from the canvas aspect. An output larger than the editor's drawing buffer
 * is refused (not scaled), so the same request always gives the same image.
 */
export function resolveOutputSize(args, bufferWidth, bufferHeight) {
  const width =
    args.width === undefined
      ? Math.min(DEFAULT_OUTPUT_WIDTH, bufferWidth)
      : intIn(args.width, 'width', MIN_OUTPUT_PX, bufferWidth);
  const height =
    args.height === undefined
      ? Math.max(
          MIN_OUTPUT_PX,
          Math.min(
            bufferHeight,
            Math.round((width * bufferHeight) / bufferWidth)
          )
        )
      : intIn(args.height, 'height', MIN_OUTPUT_PX, bufferHeight);
  return { width, height, maxWidth: bufferWidth, maxHeight: bufferHeight };
}

function normalizeLayers(layers) {
  const list = layers === undefined ? ['composite'] : layers;
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error(
      `layers must be a non-empty array of ${CAPTURE_LAYERS.join(', ')}.`
    );
  }
  const seen = new Set();
  for (const mode of list) {
    if (!CAPTURE_LAYERS.includes(mode)) {
      throw new Error(
        `Unknown layer mode "${mode}". Use ${CAPTURE_LAYERS.join(', ')}.`
      );
    }
    if (seen.has(mode)) {
      throw new Error(`Layer mode "${mode}" is listed twice.`);
    }
    seen.add(mode);
  }
  return list;
}

function resolveControlPoints(points, doc) {
  if (points === undefined) return [];
  if (!Array.isArray(points)) {
    throw new Error('controlPoints must be an array.');
  }
  if (points.length > MAX_CONTROL_POINTS) {
    throw new Error(`At most ${MAX_CONTROL_POINTS} controlPoints per call.`);
  }
  return points.map((cp, index) => {
    const { point, source } = resolvePoseTarget(cp, { doc });
    return { id: cp.id ?? String(index), source, point };
  });
}

/** Which layers a pass hides. */
function hiddenRoots(mode) {
  if (mode === 'design') return ['map'];
  if (mode === 'map') return ['design'];
  return [];
}

export function summarizeReadiness(sample, waited) {
  if (!sample) return null;
  const out = {
    waited,
    ready: sample.visual.ready,
    incomplete: sample.visual.incomplete || [],
    ...(waited ? { timedOut: sample.timedOut, waitedMs: sample.waitedMs } : {}),
    layerOpacity: sample.layerOpacity,
    tiles: sample.tiles.map((t) => ({
      layer: t.layer,
      state: t.state,
      ...(t.loadProgress !== undefined ? { loadProgress: t.loadProgress } : {})
    })),
    flattening: sample.flattening
  };
  if (!sample.visual.ready && sample.geospatial) {
    out.warning = `Captured before the map finished loading for this view (${out.incomplete.join(', ')}): missing or blurry tiles are not real. Retry with a longer readyTimeoutMs.`;
  }
  return out;
}

function defaultCreateCanvas(doc) {
  return (width, height) => {
    const canvas = doc.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  };
}

/**
 * Draw one pass and copy it out. Synchronous: the hidden roots and the
 * renderer viewport are restored before it returns, whatever happens.
 */
export function renderPass({
  renderer,
  scene,
  camera,
  roots,
  hide,
  width,
  height,
  createCanvas,
  mimeType,
  quality
}) {
  const hidden = [];
  const prevViewport = renderer.getViewport(new THREE.Vector4());
  const prevScissor = renderer.getScissor(new THREE.Vector4());
  const prevScissorTest = renderer.getScissorTest();
  const pr = renderer.getPixelRatio();
  try {
    for (const key of hide) {
      const obj = roots[key]?.object3D;
      if (obj && obj.visible) {
        obj.visible = false;
        hidden.push(obj);
      }
    }
    // setViewport/setScissor take CSS pixels and scale by the pixel ratio.
    renderer.setViewport(0, 0, width / pr, height / pr);
    renderer.setScissor(0, 0, width / pr, height / pr);
    renderer.setScissorTest(true);
    renderer.render(scene, camera);
    const src = renderer.domElement;
    const out = createCanvas(width, height);
    // GL's origin is bottom-left; the 2D canvas's is top-left.
    out
      .getContext('2d')
      .drawImage(
        src,
        0,
        src.height - height,
        width,
        height,
        0,
        0,
        width,
        height
      );
    return out.toDataURL(mimeType, quality);
  } finally {
    for (const obj of hidden) obj.visible = true;
    renderer.setScissorTest(prevScissorTest);
    renderer.setScissor(prevScissor);
    renderer.setViewport(prevViewport);
  }
}

function sceneEnv(env = {}) {
  const doc = env.doc || document;
  const sceneEl = env.sceneEl || doc.querySelector('a-scene');
  const renderer = env.renderer || sceneEl?.renderer;
  if (!sceneEl || !renderer) throw new Error('The 3D scene is not ready.');
  return {
    doc,
    sceneEl,
    renderer,
    inspector: env.inspector ?? globalThis.AFRAME?.INSPECTOR,
    createCanvas: env.createCanvas || defaultCreateCanvas(doc),
    waitForReady: env.waitForMapReady || waitForMapReady,
    now: env.now || (() => Date.now())
  };
}

/**
 * Capture one pose in the requested layer modes.
 *
 * args: { pose, layers?, width?, height?, controlPoints?, waitForReady?,
 *         readyTimeoutMs?, requireReady?, format?: 'jpeg'|'png', quality? }
 * Returns { pose, resolved, output, passes: [{ layers, imageData, mimeType,
 *   cameraMatrixHash, controlPoints }], mapReadiness, viewport, warnings }.
 */
export async function captureView(args = {}, env) {
  const { doc, sceneEl, renderer, inspector, createCanvas, waitForReady } =
    sceneEnv(env);
  if (!args.pose) {
    throw new Error(
      'pose is required: { target, bearingDeg, pitchDeg, distance, projection, fovDeg | orthoWidthMeters }. getCameraPose returns the current view as one.'
    );
  }
  const layers = normalizeLayers(args.layers);
  const format = args.format || 'jpeg';
  if (format !== 'jpeg' && format !== 'png') {
    throw new Error('format must be "jpeg" or "png".');
  }
  const mimeType = format === 'png' ? 'image/png' : 'image/jpeg';
  const quality = Number.isFinite(Number(args.quality))
    ? Math.min(1, Math.max(0.1, Number(args.quality)))
    : 0.9;
  const canvas = renderer.domElement;
  const output = resolveOutputSize(args, canvas.width, canvas.height);
  const { width, height } = output;
  const { camera, pose, resolved } = resolvePose(args.pose, {
    width,
    height,
    doc
  });
  const controlPoints = resolveControlPoints(args.controlPoints, doc);

  const roots = layerRoots(doc);
  const geospatial = isGeospatialActive(doc);
  const usesMap = layers.some((m) => m !== 'design');
  const warnings = [];
  if (usesMap && !geospatial) {
    warnings.push(
      'No Google 3D Tiles layer is shown in this scene: map and composite passes contain no map tiles.'
    );
  }
  const editorCamera = sceneEl.camera;
  const viewportHashBefore = editorCamera
    ? cameraMatrixHash(editorCamera)
    : null;

  let unregister = () => {};
  let readiness = null;
  let waited = false;
  const passes = [];
  const helpers = inspector?.opened ? inspector.sceneHelpers : null;
  const helpersVisible = helpers?.visible;
  try {
    const shouldWait = (args.waitForReady ?? geospatial) && usesMap;
    if (shouldWait) {
      unregister = registerCaptureCamera(
        tileLayers(doc),
        camera,
        width,
        height
      );
      const timeoutMs = Number.isFinite(Number(args.readyTimeoutMs))
        ? Number(args.readyTimeoutMs)
        : DEFAULT_READY_TIMEOUT_MS;
      readiness = await waitForReady({ timeoutMs, camera, doc });
      waited = true;
      if (readiness.timedOut && args.requireReady) {
        const err = new Error(
          `The map did not finish loading for this view within ${readiness.waitedMs} ms (${(readiness.visual.incomplete || []).join(', ')}). Nothing was captured; retry, or raise readyTimeoutMs.`
        );
        err.mapReadiness = summarizeReadiness(readiness, true);
        throw err;
      }
    } else if (usesMap && geospatial) {
      readiness = readMapReadiness({ doc, camera });
    }

    // All passes in one synchronous block: no tick, tile update or user
    // input can land between them.
    if (helpers) helpers.visible = false;
    for (const mode of layers) {
      const imageData = renderPass({
        renderer,
        scene: sceneEl.object3D,
        camera,
        roots,
        hide: hiddenRoots(mode),
        width,
        height,
        createCanvas,
        mimeType,
        quality
      });
      passes.push({
        layers: mode,
        imageData,
        mimeType,
        cameraMatrixHash: cameraMatrixHash(camera),
        controlPoints: controlPoints.map((cp) => ({
          id: cp.id,
          ...projectToImage(camera, cp.point, width, height)
        }))
      });
    }
  } finally {
    if (helpers) helpers.visible = helpersVisible;
    unregister();
    // Redraw the editor view now, so the canvas never shows the capture.
    if (editorCamera) {
      try {
        renderer.render(sceneEl.object3D, editorCamera);
      } catch (error) {
        console.error('capture: could not redraw the editor view:', error);
      }
    }
  }

  const viewportHashAfter = editorCamera
    ? cameraMatrixHash(editorCamera)
    : null;
  return {
    pose,
    resolved,
    output: {
      width,
      height,
      mimeType,
      maxWidth: output.maxWidth,
      maxHeight: output.maxHeight
    },
    passes,
    controlPoints: controlPoints.map((cp) => ({
      id: cp.id,
      source: cp.source,
      point: {
        x: Math.round(cp.point.x * 1e4) / 1e4,
        y: Math.round(cp.point.y * 1e4) / 1e4,
        z: Math.round(cp.point.z * 1e4) / 1e4
      }
    })),
    mapReadiness: summarizeReadiness(readiness, waited),
    viewport: {
      moved: viewportHashBefore !== viewportHashAfter,
      note:
        viewportHashBefore !== viewportHashAfter
          ? 'The editor camera moved during the capture (user input or another tool); the capture itself never moves it.'
          : 'The editor viewport was not moved.'
    },
    ...(warnings.length ? { warnings } : {})
  };
}
