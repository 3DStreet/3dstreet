/**
 * Ray traced render of the open scene, on the user's own GPU (docs/ray-traced-render.md).
 *
 * Runs in a WebGL context of its own on a snapshot of the scene, so the
 * viewport keeps its state and a failure here cannot take it down. Loaded on
 * demand: import this file dynamically.
 */
import * as THREE from 'three';
import { WebGLPathTracer } from 'three-gpu-pathtracer';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { bakeScene } from './bakeScene.js';
import { createFinishMaterial } from './finishMaterial.js';
import { debugLog } from '@shared/utils/debug.js';
import { resolveLook } from './look.js';
import {
  buildSkyLight,
  exposureFor,
  findSun,
  readSkyPixels,
  SKY_LIGHT_HEIGHT,
  SKY_LIGHT_WIDTH
} from './skyLight.js';

// Noise halves only with every four times the samples, and the finish shader
// filters what is left: past this, waiting only removes faint grain in the shade.
export const DEFAULT_SAMPLES = 64;
export const MAX_LONG_EDGE = 2048;
const BOUNCES = 5;
// Memory for the texture array: every texture is resized to one size.
const TEXTURE_BUDGET_BYTES = 512 * 1024 * 1024;
// GPU time to aim for per step: longer makes the page stutter and Stop feel
// dead, shorter spends the time on waiting between steps.
const STEP_MS = 120;
const MAX_TILES = 8;
const MAX_BATCH = 8;

/** Output size: the capture's shape, its long edge at most `maxLongEdge`. */
export function renderSize(width, height, maxLongEdge = MAX_LONG_EDGE) {
  const scale = Math.min(1, maxLongEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale))
  };
}

/** Largest texture size whose array of `count` layers fits the budget. */
export function textureSizeFor(count, budget = TEXTURE_BUDGET_BYTES) {
  for (const size of [2048, 1024, 512]) {
    // RGBA8 plus a third for mipmaps.
    if ((count * size * size * 4 * 4) / 3 <= budget) return size;
  }
  return 256;
}

/**
 * How much to draw per step, from the time one whole sample takes: slow cards
 * draw a sample in `tiles` x `tiles` steps, fast ones `batch` samples at once.
 */
export function nextWork(sampleMs) {
  const tiles = Math.ceil(Math.sqrt(sampleMs / STEP_MS));
  if (tiles > 1) return { tiles: Math.min(MAX_TILES, tiles), batch: 1 };
  const batch = Math.floor(STEP_MS / Math.max(1, sampleMs));
  return { tiles: 1, batch: Math.min(MAX_BATCH, Math.max(1, batch)) };
}

const nextFrame = () =>
  new Promise((resolve) => requestAnimationFrame(resolve));

const nextTask = () => new Promise((resolve) => setTimeout(resolve));

/**
 * Wait until the GPU has finished what it was given. Without this, steps
 * queue up faster than a slow card draws them, and Stop waits for them all.
 * Never waits for a frame: at many steps per sample that is most of the time,
 * and it would count as GPU time and cause even smaller steps.
 */
async function gpuIdle(gl) {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) return; // context lost: the caller checks
  gl.flush();
  do {
    await nextTask();
  } while (
    !gl.isContextLost() &&
    gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED
  );
  gl.deleteSync(fence);
}

/**
 * The path tracer aims sun rays at the centres of sky pixels, a handful for
 * the sun's disk, so a soft shadow comes out as a few overlapping sharp ones.
 * Spread them over the whole pixel. (Random numbers 7.zw are otherwise unused.)
 */
export function smoothSunSampling(shader) {
  const from = 'vec2 uv = vec2( u, v );';
  if (!shader.includes(from)) {
    throw new Error('three-gpu-pathtracer changed: see smoothSunSampling');
  }
  return shader.replace(
    from,
    `${from}
    uv += ( rand4( 7 ).zw - 0.5 ) / vec2( textureSize( envMapInfo.map, 0 ) );`
  );
}

/**
 * three polls a compiling shader every 10 ms and throws if its renderer is
 * disposed meanwhile: let the compile end, then the last poll.
 */
async function compileSettled(tracer) {
  const deadline = performance.now() + 60000;
  while (tracer.isCompiling && performance.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  await new Promise((resolve) => setTimeout(resolve, 50));
}

/**
 * @param {Object} options
 * @param {THREE.Scene} options.scene - the live scene
 * @param {THREE.Camera} options.camera
 * @param {number} options.width - capture size; see renderSize
 * @param {number} options.height
 * @param {number} [options.samples] - paths per pixel
 * @param {Object} [options.look] - overrides for look.js
 * @param {number} [options.maxLongEdge]
 * @param {(canvas: HTMLCanvasElement) => void} [options.onStart] - the
 *   canvas the picture develops on, once there is something to show
 * @param {(progress: {samples: number, total: number}) => void} [options.onProgress]
 * @returns {{promise: Promise<Object|null>, finish: () => void, cancel: () => void}}
 *   `finish` keeps the picture as it is; `cancel` resolves with null
 */
export function renderRayTraced(options) {
  const control = { finish: false, cancel: false };
  return {
    promise: run(options, control),
    finish: () => (control.finish = true),
    cancel: () => (control.cancel = true)
  };
}

async function run(options, control) {
  const {
    scene,
    camera,
    samples: total = DEFAULT_SAMPLES,
    maxLongEdge,
    onStart,
    onProgress
  } = options;
  const look = resolveLook(options.look);
  const { width, height } = renderSize(
    options.width,
    options.height,
    maxLongEdge
  );
  const startedAt = performance.now();
  const cleanup = [];

  try {
    const canvas = document.createElement('canvas');
    let lost = false;
    canvas.addEventListener('webglcontextlost', () => (lost = true));
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance'
    });
    cleanup.push(() => {
      renderer.dispose();
      renderer.forceContextLoss();
    });
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.toneMapping = THREE.NoToneMapping;

    const baked = bakeScene(scene, camera, look, options);
    cleanup.push(() => baked.dispose());
    if (!baked.triangles) throw new Error('Nothing in the scene to ray trace');

    const sky = buildSkyLight({
      pixels: readSkyPixels(
        scene.environment,
        SKY_LIGHT_WIDTH,
        SKY_LIGHT_HEIGHT
      ),
      rotationY: scene.environmentRotation.y,
      sun: findSun(scene),
      look
    });
    const environment = new THREE.DataTexture(
      sky.data,
      sky.width,
      sky.height,
      THREE.RGBAFormat,
      THREE.FloatType
    );
    environment.mapping = THREE.EquirectangularReflectionMapping;
    environment.wrapS = THREE.RepeatWrapping;
    environment.needsUpdate = true;
    cleanup.push(() => environment.dispose());

    const exposure = exposureFor(sky, look);
    baked.scene.environment = environment;
    if (scene.background?.isTexture) {
      const background = scene.background.clone();
      cleanup.push(() => background.dispose());
      baked.scene.background = background;
      baked.scene.backgroundRotation.copy(scene.backgroundRotation);
    } else if (scene.background?.isColor) {
      baked.scene.background = scene.background.clone();
    }

    const tracer = new WebGLPathTracer(renderer);
    cleanup.push(async () => {
      await compileSettled(tracer);
      tracer.dispose();
    });
    const { material } = tracer._pathTracer;
    material.fragmentShader = smoothSunSampling(material.fragmentShader);
    tracer.renderToCanvas = false;
    tracer.renderDelay = 0;
    tracer.bounces = BOUNCES;
    tracer.filterGlossyFactor = 0.5;
    tracer.tiles.set(4, 4);
    const size = textureSizeFor(baked.textures);
    tracer.textureSize.set(size, size);

    // Building the ray acceleration structure blocks the page; let the
    // "preparing" state paint first.
    await nextFrame();
    await nextFrame();
    if (control.cancel) return null;
    const view = camera.clone(false);
    camera.matrixWorld.decompose(view.position, view.quaternion, view.scale);
    view.projectionMatrix.copy(camera.projectionMatrix);
    view.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    tracer.setScene(baked.scene, view);

    const finishMaterial = createFinishMaterial();
    const quad = new FullScreenQuad(finishMaterial);
    cleanup.push(() => {
      finishMaterial.dispose();
      quad.dispose();
    });
    const { uniforms } = finishMaterial;
    uniforms.exposure.value = exposure;
    uniforms.contrast.value = look.contrast;
    uniforms.saturation.value = look.saturation;
    uniforms.vignette.value = look.vignette;
    const show = () => {
      uniforms.map.value = tracer.target.texture;
      uniforms.noise.value =
        look.denoise / Math.sqrt(Math.max(1, tracer.samples));
      renderer.setRenderTarget(null);
      quad.render(renderer);
    };

    const gl = renderer.getContext();
    let work = { tiles: tracer.tiles.x, batch: 1 };
    let shown = 0;
    let firstSeconds = 0;
    let timed = { at: performance.now(), samples: 0 };
    while (tracer.samples < total && !(control.finish && shown > 0)) {
      for (let i = 0; i < work.batch && tracer.samples < total; i++) {
        tracer.renderSample();
      }
      await gpuIdle(gl);
      if (control.cancel) return null;
      if (lost) throw new Error('The graphics card stopped the ray trace');
      const whole = Math.floor(tracer.samples + 1e-6);
      // Tiles may only change between samples.
      if (tracer.samples > 0 && Number.isInteger(tracer.samples)) {
        const now = performance.now();
        const drawn = tracer.samples - timed.samples;
        if (drawn > 0) work = nextWork((now - timed.at) / drawn);
        timed = { at: now, samples: tracer.samples };
        tracer.tiles.set(work.tiles, work.tiles);
      }
      // Redraw at every doubling and every eighth sample after that.
      if (whole > shown && (whole >= shown * 2 || whole - shown >= 8)) {
        const first = shown === 0;
        show();
        shown = whole;
        if (first) {
          firstSeconds = (performance.now() - startedAt) / 1000;
          onStart?.(canvas);
        }
      }
      onProgress?.({ samples: tracer.samples, total });
    }
    show();
    if (lost) throw new Error('The graphics card stopped the ray trace');

    const seconds = (performance.now() - startedAt) / 1000;
    debugLog(
      `[ray trace] ${Math.floor(tracer.samples)} samples at ${width}x${height}`,
      `in ${seconds.toFixed(1)} s; first picture after ${firstSeconds.toFixed(1)} s;`,
      `${work.tiles}x${work.tiles} tiles, batch ${work.batch};`,
      `${baked.triangles} triangles`
    );
    const output = document.createElement('canvas');
    output.width = width;
    output.height = height;
    output.getContext('2d').drawImage(canvas, 0, 0);
    return {
      canvas: output,
      width,
      height,
      samples: Math.floor(tracer.samples),
      triangles: baked.triangles,
      dropped: baked.dropped,
      seconds
    };
  } finally {
    for (const undo of cleanup.reverse()) await undo();
  }
}
