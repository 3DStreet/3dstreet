import { MARKING_SURFACE_OFFSET } from '../tested/street-segment-utils';
import {
  SOLID_FILL_ORDER,
  TRANSLUCENT_FILL_ORDER
} from '../tested/transparent-layering.js';
import {
  FILL_MATERIALS,
  effectivePatternSize,
  patternKey,
  resolveFillMaterial,
  resolveFillPattern
} from '../tested/shape-fill.js';

// Where a closed shape's fill is painted in the draw order, and how far it sits
// above the shape's own plane, and which of its layers are painted. THREE-free
// so the rules can be tested directly.
//
// TWO OVERLAPPING FILLS ARE ORDERED BY PAINT ORDER, NOT BY DEPTH. The material
// is transparent and non-depth-writing at every opacity (see shape.js), so the
// depth buffer never arbitrates between two fills - which is deliberate, and is
// what fillPaintOrder carries. Height still DECIDES the order - see below - but
// paint order is what carries the decision. Letting the DEPTH BUFFER carry it
// was tried and does not work: a height difference the buffer can resolve at
// the distance you are viewing from is a height difference that reads as
// floating, and at street scale those two demands do not both fit.
//
// WHAT THAT COSTS, so it is a priced trade and not an oversight:
//
//  - Paint order is a renderer setting and glTF cannot record it. All fills sit
//    at one height, so two OVERLAPPING fills are exactly coplanar in an
//    exported file and will z-fight in an external viewer. Accepted. The
//    fill-versus-ROAD clearance below is real geometry and does travel into the
//    file, so an exported fill still does not shimmer against the surface it
//    was drawn on - only against another fill.
//  - Paint order cannot depend on the viewpoint, so the stack does not invert
//    when you look at two fills from underneath: the one that is physically
//    higher still paints over the lower one. Getting that right needs the depth
//    buffer, which means depth-writing fills, which costs either the z-fighting
//    above or - for two translucent fills, which depth-REJECT each other's
//    fragments rather than blending - the overlap blending at all. Both are
//    worse than being wrong from below, which is the rarer view.
//  - A fill's colour pass occludes nothing in the depth buffer. A solid fill
//    (100%) gets its depth from a separate depth-only pass drawn after every
//    solid fill has painted (SOLID_DEPTH_DROP_M below).
export const FILL_ORDER_BASE = 1;

// HEIGHT IS THE PRIMARY KEY, AREA THE TIE-BREAK. Two fills on the same surface
// are ordered smaller-on-top, so a small marking drawn inside a large zone
// lands where you can see it; a fill on a raised plane is ordered above one
// below it, whatever their sizes, because that is what "above" means to anyone
// looking at it.
//
// HEIGHT_TIE_M is the WORST-CASE crossover: a height difference above it beats
// even the largest area gap there is (an infinitesimal shape against an
// infinite one). For any real pair the crossover is far smaller, because the
// area term SPANS this budget rather than each pair using all of it - 16 m2
// against 17 m2 is separated by only about 33 micrometres of equivalent height,
// and 1000 against 1001 by ten nanometres. So in practice: two shapes at
// measurably different heights order by height; area decides only between
// shapes at the SAME height.
//
// That is the right behaviour and it is safe, but not for the reason a
// centimetre of slack suggests. It is safe because two shapes drawn on one flat
// surface get BIT-IDENTICAL plane heights - the draw tool derives each vertex
// from the same surface and commitShape's centroid arithmetic cancels, leaving
// a residue around 1e-16 m - so "the same height" is exact rather than
// approximate, and the tolerance is never called upon. A shape on a surface
// 0.1 mm higher genuinely is higher, and ordering it above is not a bug.
const HEIGHT_TIE_M = 0.01;

// The height key is linear over this range and pins outside it, which is the
// one case where two fills at genuinely different heights can tie. Deliberately
// generous: the whole band still costs less than 2, and a scene whose shapes
// span more than this vertically does not exist.
const HEIGHT_MIN_M = -1000;
const HEIGHT_MAX_M = 9000;
const HEIGHT_SPAN = 2;
const HEIGHT_PER_M = HEIGHT_SPAN / (HEIGHT_MAX_M - HEIGHT_MIN_M);

// Area gets a sub-slot exactly one centimetre of height wide, which is what
// makes HEIGHT_TIE_M true by construction rather than by a second constant that
// could drift away from it.
const AREA_SPAN = HEIGHT_PER_M * HEIGHT_TIE_M;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// Ordering by area within one height. Monotone decreasing over every positive
// area, and EXACT rather than banded into steps - which matters, because the
// areas that overlap in practice are often close (16 m2 against 17 m2) and any
// banding ties exactly those pairs.
//
// Its resolution is finite and worth stating honestly, because the term is
// small: two areas 1 m2 apart stop being distinguishable above about 105,000 m2
// at street level (a 325 m square), falling to about 71,000 m2 at the top of
// the height range, since the larger sum has the larger ULP. Above roughly
// 1.8e10 m2 the term vanishes into the sum entirely. Both are far beyond a
// street shape, and a pair that ties this way is still separated by the height
// key if it sits at any other height.
//
// A degenerate or unknown area contributes NOTHING, so it sorts below every
// real fill at the same height and can never hide one.
function areaTerm(area) {
  if (!Number.isFinite(area) || area <= 0) return 0;
  return AREA_SPAN / (1 + area);
}

// Where a fill is painted, given the height of its plane and its enclosed area.
//
// The floor of the band is FILL_ORDER_BASE, and its one non-negotiable job is
// to be POSITIVE. Three's renderOrder defaults to 0, so all ordinary scene
// content - including the satellite map layer's ground plane - is implicitly at
// 0, and A-Frame sorts the transparent queue by renderOrder alone, so at 0 a
// fill's place among them would be left to scene-graph order. Any positive
// value settles it.
// The whole band tops out just above 3, which stays clear of every editor
// overlay in the WebGL queue (the lowest is 100).
//
// This is the fill's place among FILLS. The pass over a translucent map layer
// draws at it directly; the cap itself draws at fillCapOrder, the same order
// scaled into the fill's slot around the splats (transparent-layering.js).
//
// `planeY` is the fill plane's WORLD height. Shapes can sit in different groups
// as well as at the top level, so only a height in one frame orders them
// against each other, and a group that moves reorders the fills inside it.
// The draw tool's live preview is parented to the scene, so its world height
// is also what it reports.
export function fillPaintOrder(planeY, area) {
  const y = Number.isFinite(planeY) ? planeY : 0;
  const heightTerm =
    HEIGHT_PER_M * (clamp(y, HEIGHT_MIN_M, HEIGHT_MAX_M) - HEIGHT_MIN_M);
  return FILL_ORDER_BASE + heightTerm + areaTerm(area);
}

// The cap's renderOrder: `paintOrder` scaled into the solid or translucent slot.
export function fillCapOrder(paintOrder, solid) {
  const slot = solid ? SOLID_FILL_ORDER : TRANSLUCENT_FILL_ORDER;
  return slot.base + (paintOrder - FILL_ORDER_BASE) * slot.scale;
}

// How far a solid fill's depth-only pass sits below the fill itself, so that a
// coplanar translucent fill reliably passes the depth test against it. Which
// of the two is on top is then decided by the stencil rank (the shape system's
// _rankFills), exactly as paint order decides it between two alike fills.
export const SOLID_DEPTH_DROP_M = 0.01;

// How high the fill sits above the shape's own plane. EVERY fill gets the same
// lift; it separates the fill from the ROAD, and takes no part in ordering one
// fill against another.
//
// A fill exactly coplanar with the road it was drawn on shimmers: two surfaces
// at the same depth fight over which is in front. The fix is a PHYSICAL lift,
// not a render-time depth bias, because a glTF file can carry a height
// difference and cannot carry a polygonOffset - so a biased fill would look
// right here and shimmer in whatever viewer opened the exported scene.
//
// On depth-precision grounds alone ~1 mm would do. The lift is far higher
// for a reason that is now half gone: the street's lane markings and stencils
// USED to be transparent quads with no alpha cut-off, each writing depth across
// its whole quad including the empty margin, so a 1 mm fill was punched full of
// rectangular holes wherever a marking crossed it. Since #2031 they carry
// MARKING_ALPHA_TEST (street-segment-utils.js) and only their paint writes
// depth, so a fill below a marking is hidden only under the paint itself. The
// lift is KEPT above the marking layer on purpose all the same: a translucent
// fill is expected to read OVER a stencil (tinting the T and the road beneath
// it), and a fill under the paint would be covered by it instead. Lowering the
// lift toward 1 mm is a product decision, not a rendering one, now.
//
// Expressed in terms of the markings' own offset rather than as a bare number,
// so if that offset is lowered - the note beside it says it should be - the
// fill follows it down rather than floating at a figure nobody can justify.
export const FILL_LIFT_M = MARKING_SURFACE_OFFSET + 0.01;

// One fill layer's opacity percent as a 0..1 fraction, plus whether that alone
// paints it. The schema's 0-100 min/max binds the properties panel only; a
// value out of range can still arrive by setAttribute or from a hand-edited
// scene, exactly as for lineWidth.
//
// There is deliberately no `opaque` flag: 100% is not a distinct state of the
// fill's materials. See their construction in shape.js for why that matters.
export function layerOpacityState(opacityPercent) {
  const opacity = opacityFraction(opacityPercent);
  return { opacity, painted: opacity > 0 };
}

function opacityFraction(percent) {
  const pct = Number(percent);
  const clamped = Number.isFinite(pct) ? Math.min(100, Math.max(0, pct)) : 0;
  return clamped / 100;
}

// The one definition of whether each fill layer is painted (docs/shapes.md
// "Fill appearance"). The three booleans allocate nothing: the build gate and
// the cap's groups read them on every re-derive, which under a vertex drag is
// every frame.
export function fillMaterialPainted(data) {
  return opacityFraction(data.fillOpacity) > 0;
}

// A solid fill hides what is behind it: its material layer is at 100%.
export function fillIsSolid(data) {
  return opacityFraction(data.fillOpacity) >= 1;
}

export function fillPatternPainted(data) {
  return (
    resolveFillPattern(data.fillPattern) !== 'none' &&
    opacityFraction(data.fillPatternOpacity) > 0
  );
}

export function fillAnyPainted(data) {
  return fillMaterialPainted(data) || fillPatternPainted(data);
}

// Both layers' opacity and paintedness, for the per-edit appearance sync.
export function fillLayerState(data) {
  const material = layerOpacityState(data.fillOpacity);
  const pattern = {
    opacity: opacityFraction(data.fillPatternOpacity),
    painted: fillPatternPainted(data)
  };
  return { material, pattern, anyPainted: material.painted || pattern.painted };
}

// Opacities for repainting a translucent fill over a map layer drawn on top of
// it at `referenceOpacity`. The layer left (1 - referenceOpacity) of the first
// painting visible; these top each layer's share back up to exactly what one
// painting over the map would have given it.
export function fillOverReferenceOpacity(material, pattern, referenceOpacity) {
  let left = 1 - referenceOpacity;
  const topUp = (opacity) =>
    opacity >= 1 ? 1 : 1 - (1 - opacity) / (1 - left * opacity);
  const materialTopUp = topUp(material);
  left *= 1 - materialTopUp;
  return { material: materialTopUp, pattern: topUp(pattern) };
}

// What each layer needs loaded or drawn right now: a layer's texture is wanted
// only while the shape is closed and that layer is painted (docs/shapes.md).

// The surface texture's asset id, or null.
export function wantedSurfaceId(data) {
  if (!data.closed || !fillMaterialPainted(data)) return null;
  return FILL_MATERIALS[resolveFillMaterial(data.fillMaterial)].textureId;
}

// The pattern tile's key (one per exact pattern, spacing and width as drawn),
// or null. Builds a string, so it is for the per-edit sync, never per frame.
export function wantedPatternKey(data) {
  if (!data.closed || !fillPatternPainted(data)) return null;
  const size = effectivePatternSize(
    data.fillPatternSpacing,
    data.fillPatternWidth
  );
  return patternKey(
    resolveFillPattern(data.fillPattern),
    size.spacing,
    size.width
  );
}
