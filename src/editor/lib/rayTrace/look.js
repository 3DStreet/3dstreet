/**
 * The "look" of a ray traced render: every number that is a matter of taste
 * rather than physics, in one flat object. Tuning the picture (by hand, or by
 * an optimizer scoring renders against reference images) means changing these
 * and nothing else; `renderRayTraced({ look })` takes a partial override.
 */
export const DEFAULT_LOOK = Object.freeze({
  // Light. Irradiances relative to the scene's own sun and sky, so presets
  // (night, cloudy, noon) keep their character.
  sunStrength: 5,
  skyStrength: 3.6,
  // How much of the sky image's colour reaches the ground as light. Below 1:
  // the photographs are bluer than the light a camera's white balance leaves.
  skySaturation: 0.55,
  // Angular radius of the sun disk, degrees. The real sun is 0.27; larger
  // softens shadow edges with distance and converges faster.
  sunRadius: 0.6,
  // Warmth of the sun: 0 white, 1 fully by elevation (orange near the horizon).
  sunWarmth: 0.8,

  // Surfaces. Catalog colours were picked for a rasterizer with flat ambient
  // light; pure white bounces unrealistically much.
  albedoScale: 0.88,
  // Share of a leaf's light that comes through from its other side.
  leafLight: 0.45,
  // Foliage textures are photographs with their shade in them.
  leafColor: 1.8,
  // Colour kept by light reflected off a surface onto others. At 1 the
  // catalog's bright lawns stain white walls green.
  bounceSaturation: 0.5,

  // Camera and grade.
  exposure: 1.15,
  // 0 keeps each preset's brightness, 1 exposes them all alike.
  autoExposure: 0.35,
  // Brightness of sunlit white, before the tone curve, from which photographic
  // surfaces show at full strength.
  photoWhite: 1.2,
  contrast: 0.2,
  saturation: 1.06,
  vignette: 0.1,
  // Noise filter: how different the light on two pixels may be and still
  // average, at 1 sample per pixel (falls with samples).
  denoise: 1.2
});

/** DEFAULT_LOOK with the known, finite numbers of `overrides` applied. */
export function resolveLook(overrides = {}) {
  const look = { ...DEFAULT_LOOK };
  for (const key of Object.keys(DEFAULT_LOOK)) {
    if (Number.isFinite(overrides?.[key])) look[key] = overrides[key];
  }
  return look;
}
