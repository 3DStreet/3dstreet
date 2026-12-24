/**
 * Entry point of the ray traced render (docs/ray-traced-render.md): what the UI
 * needs without loading the path tracer, which is its own lazy chunk.
 */
import { DEFAULT_UNLIT_SHADOW_STRENGTH } from '../../../tested/unlit-shadow.js';

export const RAY_TRACED_MODEL_ID = 'ray-traced';

/** The picker entry: not in REPLICATE_MODELS, as no server knows about it. */
export const RAY_TRACED_MODEL = Object.freeze({
  id: RAY_TRACED_MODEL_ID,
  name: 'Ray Traced',
  tokenCost: 0
});

/** The scene's shadow strength for photographic surfaces; 1 is the default. */
function photoShadowOf(sceneEl) {
  const strength =
    sceneEl.systems['street-environment']?.env?.data?.shadowStrength;
  return Number.isFinite(strength)
    ? Math.min(1, strength / DEFAULT_UNLIT_SHADOW_STRENGTH)
    : 1;
}

/**
 * Start a render of what the viewport's camera sees.
 * @param {Object} options - see renderRayTraced; scene and camera default to
 *   the open scene, width and height to its canvas
 * @returns {Promise<{promise: Promise<Object|null>, finish: () => void,
 *   cancel: () => void}>}
 */
export async function startRayTrace(options = {}) {
  const { renderRayTraced } = await import('./rayTraceRender.js');
  const sceneEl = AFRAME.scenes[0];
  const job = renderRayTraced({
    scene: sceneEl.object3D,
    camera: sceneEl.camera,
    width: sceneEl.canvas.width,
    height: sceneEl.canvas.height,
    photoShadow: photoShadowOf(sceneEl),
    ...options
  });
  // The viewport redraws the same picture behind the dialog, at the expense of
  // the ray tracer: stop its draws (its ticks go on) until the job ends or is
  // cancelled.
  const viewport = sceneEl.systems['render-on-demand'];
  viewport?.suspend();
  let isResumed = false;
  const resume = () => {
    if (isResumed) return;
    isResumed = true;
    viewport?.resume();
  };
  job.promise.then(resume, resume);
  return {
    ...job,
    // A cancelled job ends only when its shader has compiled, which can take a
    // minute: the viewport must not look frozen until then.
    cancel: () => {
      job.cancel();
      resume();
    }
  };
}

// Console handle for tuning the look (look.js) on a real scene:
//   (await STREET.rayTrace({ samples: 60, look: { sunStrength: 3 } })).promise
if (typeof window !== 'undefined') {
  window.STREET = window.STREET || {};
  window.STREET.rayTrace = startRayTrace;
}
