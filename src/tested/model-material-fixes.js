/**
 * Works around wrong materials in StreetPlan's catalog models (trees, benches,
 * tables, tents, ...), applied as a model loads so every view of it (viewport,
 * ray traced render, export) agrees. The mistakes are in the files we were
 * given; once those are replaced, delete this module.
 *
 * - SketchUp's wood browns are written as if they were linear colours. They
 *   are sRGB, so a brown (#663300) trunk shows as gold (#aa7c00).
 * - Textured cutouts (leaves, but also fabric and signs) get the exporter's
 *   stand-in 0.5 metalness, which mixes the sky into them: greyish leaves
 *   instead of green ones.
 *
 * Only for those files: a user's own model must look the way they made it, and
 * 0.5 metalness can be what they meant. Check isStreetPlanModel(src) first.
 */

const STREETPLAN_MODELS = /(^|\/)sets\/streetplan\/[^/?#]+\.glb([?#]|$)/i;

/** Whether a model URL is one of StreetPlan's catalog models. */
export function isStreetPlanModel(src) {
  return typeof src === 'string' && STREETPLAN_MODELS.test(src);
}

const DOUBLE_SIDE = 2; // THREE.DoubleSide; this module is THREE-free

// SketchUp's palette names, and the sRGB values that were written as linear.
const SKETCHUP_BROWNS = {
  '[Color C07]': [0.6, 0.298, 0],
  '[Color C08]': [0.4, 0.2, 0]
};

/**
 * Correct one material of a StreetPlan model in place. Safe to run twice on
 * the same one.
 */
export function fixModelMaterial(material) {
  if (!material?.color) return;
  const brown = SKETCHUP_BROWNS[material.name];
  const { r, g, b } = material.color;
  if (
    brown &&
    !material.map &&
    [r, g, b].every((c, i) => Math.abs(c - brown[i]) < 0.005)
  ) {
    material.color.convertSRGBToLinear();
  }
  if (
    material.map &&
    material.alphaTest > 0 &&
    material.side === DOUBLE_SIDE &&
    !material.metalnessMap &&
    material.metalness === 0.5 &&
    material.roughness === 0.5
  ) {
    material.metalness = 0;
    material.roughness = 0.8;
  }
}
