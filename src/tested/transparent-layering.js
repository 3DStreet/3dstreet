/**
 * Transparent-pass layering around Gaussian splats (#1732, #1754).
 *
 * three.js draws every opaque object first, then the transparent queue, which
 * A-Frame sorts by `renderOrder` alone (its renderer's `sortTransparentObjects`
 * is off by default), so within one renderOrder surfaces draw in scene-graph
 * order. Spark draws every splat in the scene as ONE transparent mesh (the
 * SparkRenderer, added at the scene root) that tests depth but never writes
 * it. Left at the default renderOrder 0, where the splats land among the
 * scene's other transparent surfaces depends on where each sits in the scene
 * graph, and each outcome fails differently:
 *
 * - A surface drawn AFTER the splats composites over them, whatever its depth.
 * - A surface drawn BEFORE the splats occludes them only where it wrote depth.
 *   Where it didn't (glTF BLEND materials: GLTFLoader turns depth writes off)
 *   the splats paint straight over it (#1732).
 * - A translucent surface that writes depth and draws before the splats hides
 *   them outright, its opacity notwithstanding (30% 3D Tiles, #1754).
 *
 * The layering used instead:
 *
 * 1. Ordinary transparent scene content stays at renderOrder 0 and draws first
 *    in the transparent pass, so anything that writes depth (lane markings
 *    with an alpha test, the ocean, an entity with `material.opacity`, glTF
 *    cutouts once `applyBlendedSurfaceDepth` has run) occludes the splats per
 *    pixel exactly like opaque geometry does.
 * 2. Splats draw next (SPLAT_RENDER_ORDER): after every ordinary surface, but
 *    before the annotation-style overlays that already sit at 1 and above
 *    (model placeholders, editor gizmos), which keep compositing over the
 *    splats.
 * 3. Reference map layers at partial opacity (Google 3D Tiles, the 2D
 *    basemap, OSM buildings) are overlays too: at REFERENCE_OVERLAY_RENDER_ORDER
 *    they blend over the splats at their opacity and can never hide them. At
 *    opacity 1 they are opaque and leave the transparent queue altogether.
 *
 * 4. Shape fills never write depth in their colour pass (shapeFillRender.js
 *    says why), so their slot decides what they mix with:
 *    - A SOLID fill (material layer at 100%) paints before the splats, then a
 *      depth-only pass (SOLID_FILL_DEPTH_RENDER_ORDER) makes it a surface to
 *      everything after it: splats and translucent map layers in front show,
 *      those behind are hidden.
 *    - A TRANSLUCENT fill paints after the splats, tinting them. Splats have
 *      no depth, so it also tints the ones in front of it.
 *    - Both paint before the translucent map layers, which therefore blend
 *      over a fill beneath them at their own opacity (#2219). A translucent
 *      fill ABOVE such a layer is painted once more after it, only where the
 *      layer was actually drawn (REFERENCE_STENCIL) and at a compensated
 *      opacity (`fillOverReferenceOpacity`), so it still reads at its own.
 *
 * The values are fractions so they slot between ordinary content (0) and the
 * overlay band that starts at 1 without moving anything already there.
 */
export const SOLID_FILL_ORDER = { base: 0.05, scale: 0.05 };
export const SOLID_FILL_DEPTH_RENDER_ORDER = 0.2;
export const SPLAT_RENDER_ORDER = 0.25;
export const TRANSLUCENT_FILL_ORDER = { base: 0.3, scale: 0.07 };
export const REFERENCE_OVERLAY_RENDER_ORDER = 0.5;

/**
 * Stencil values (`stencil: true` on the scene's renderer). The low bits hold
 * the rank of the solid fill covering a pixel; a translucent map layer
 * overwrites them with REFERENCE_STENCIL where it is drawn. A render target
 * without a stencil buffer passes every test, which costs only some tint.
 */
export const REFERENCE_STENCIL = 0x80;
export const FILL_RANK_MAX = 0x7f;
// three.js constants, spelled out because this module is THREE-free.
const REPLACE_STENCIL_OP = 7681;
const ALWAYS_STENCIL_FUNC = 519;

/** Make a map layer's material mark the pixels it draws while translucent. */
export function applyReferenceStencil(material, translucent) {
  material.stencilWrite = translucent;
  material.stencilRef = REFERENCE_STENCIL;
  material.stencilFunc = ALWAYS_STENCIL_FUNC;
  material.stencilZPass = REPLACE_STENCIL_OP;
}

// Opacity of each live map layer, so shape fills know whether one is
// translucent and how much of a fill it covers.
const referenceOpacities = new Map();

/** Report a map layer's opacity; pass null when the layer is removed. */
export function setReferenceOpacity(layer, opacity) {
  if (opacity === null) referenceOpacities.delete(layer);
  else referenceOpacities.set(layer, opacity);
}

/** The lowest opacity among visible translucent map layers, 1 if none. */
export function translucentReferenceOpacity() {
  let lowest = 1;
  for (const opacity of referenceOpacities.values()) {
    if (opacity > 0 && opacity < lowest) lowest = opacity;
  }
  return lowest;
}

/**
 * renderOrder for a reference map layer mesh drawn at `opacity`: the overlay
 * slot while translucent, the default while opaque.
 */
export function referenceLayerRenderOrder(opacity) {
  return opacity < 1 ? REFERENCE_OVERLAY_RENDER_ORDER : 0;
}

/**
 * Set a reference map layer's opacity on every material under `object` and
 * slot each mesh as an overlay while translucent. Tiles keep their stock
 * materials: no extra draw cost at opacity 1 and standard alpha blending
 * below it. Depth writes stay on so a translucent layer still occludes
 * itself (only the nearest tile surface shows through, not every layer
 * behind it).
 */
export function applyReferenceLayerOpacity(object, opacity) {
  const transparent = opacity < 1;
  const renderOrder = referenceLayerRenderOrder(opacity);
  object.traverse((obj) => {
    if (!obj.material) return;
    obj.renderOrder = renderOrder;
    const materials = Array.isArray(obj.material)
      ? obj.material
      : [obj.material];
    for (const material of materials) {
      if (material.transparent !== transparent) {
        material.transparent = transparent;
        material.needsUpdate = true;
      }
      material.opacity = opacity;
      applyReferenceStencil(material, transparent);
    }
  });
}

/**
 * A blended glTF material at least this opaque is treated as a surface that
 * writes depth. Below it (tinted glass, ghosted parts) the loader's
 * no-depth-write default stands, since a depth write from a mostly clear
 * pane would punch a hole through everything transparent behind it.
 */
export const SURFACE_OPACITY_MIN = 0.5;
/**
 * Alpha test applied alongside the depth write so a cutout's clear texels
 * (the empty area of a foliage card) are discarded instead of writing depth
 * over whatever lies behind the card. Low enough to keep soft edges blending.
 */
export const CUTOUT_ALPHA_TEST = 0.1;

/**
 * glTF BLEND materials arrive with depth writes off (three's GLTFLoader,
 * mrdoob/three.js#17706), which is right for glass but wrong for the cutouts
 * (foliage, fences, signage) that many assets export as BLEND instead of MASK:
 * with nothing in the depth buffer, splats drawn after them paint straight
 * over them (#1732). Returns true when the material was changed.
 */
export function applyBlendedSurfaceDepth(material) {
  if (!material || !material.transparent || material.depthWrite) return false;
  if (!(material.opacity >= SURFACE_OPACITY_MIN)) return false;
  material.depthWrite = true;
  if (!(material.alphaTest > 0)) material.alphaTest = CUTOUT_ALPHA_TEST;
  material.needsUpdate = true;
  return true;
}

/** Run `applyBlendedSurfaceDepth` over every material under `object`. */
export function applyBlendedSurfaceDepthToObject(object) {
  object.traverse((node) => {
    if (!node.material) return;
    const materials = Array.isArray(node.material)
      ? node.material
      : [node.material];
    for (const material of materials) applyBlendedSurfaceDepth(material);
  });
}
