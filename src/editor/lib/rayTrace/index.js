/**
 * Entry point of the ray traced render (docs/ray-traced-render.md): what the UI
 * needs without loading the path tracer, which is its own lazy chunk.
 */
export const RAY_TRACED_MODEL_ID = 'ray-traced';

/** The picker entry: not in REPLICATE_MODELS, as no server knows about it. */
export const RAY_TRACED_MODEL = Object.freeze({
  id: RAY_TRACED_MODEL_ID,
  name: 'Ray Traced',
  tokenCost: 0
});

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
  return renderRayTraced({
    scene: sceneEl.object3D,
    camera: sceneEl.camera,
    width: sceneEl.canvas.width,
    height: sceneEl.canvas.height,
    ...options
  });
}

// Console handle for tuning the look (look.js) on a real scene:
//   (await STREET.rayTrace({ samples: 60, look: { sunStrength: 3 } })).promise
if (typeof window !== 'undefined') {
  window.STREET = window.STREET || {};
  window.STREET.rayTrace = startRayTrace;
}
