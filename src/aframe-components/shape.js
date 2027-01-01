/* global AFRAME, THREE */

// `shape` renders a polyline through its `shape-vertex` child entities. The
// ordered child positions are the sole source of truth; the line/vertex meshes
// are derived and set via setObject3D (never serialized). See DESIGN-NOTES for
// the data model.
//
// A shape can be `closed` (a polygon): the derive adds one wrap segment back to
// the first vertex, and the component computes and shows the enclosed x/z area
// on an always-on DOM label. Area machinery is selection-independent, so it is
// owned here (not by the editor's on-select readout layer).
//
// Re-derivation has three triggers:
//   - structural (a vertex attaches/detaches) — the child calls requestRederive
//   - position change — observed by the `shape` SYSTEM tick below (a system
//     tick runs while the scene is playing, independent of entity pause, so it
//     works in the paused editor where an entity tick would not)
//   - an explicit `updateEvent`, if the shape opts into event-driven updates
//     instead of the per-frame dirty-check
//
// The shape is NOT kept playing while the inspector is open. Re-derivation does
// not need it (the system tick above is what observes positions), and an
// entity whose vertices are being animated cannot also be edited by hand — the
// animation would fight the drag. So a vertex `animation` runs in the published
// scene and is inert in the editor, which is the behaviour direct editing wants.

import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import useStore from '../store.js';
import { polygonCentroidXZ, ringSelfIntersects } from './polygonMath.js';
import {
  FILL_LIFT_M,
  SOLID_DEPTH_DROP_M,
  fillAnyPainted,
  fillCapOrder,
  fillIsSolid,
  fillLayerState,
  fillMaterialPainted,
  fillOverReferenceOpacity,
  fillPaintOrder,
  fillPatternPainted
} from './shapeFillRender.js';
import { createFillTextures } from './shape-fill-textures.js';
import {
  FILL_MATERIALS,
  FILL_MATERIAL_IDS,
  FILL_PATTERNS,
  resolveFillMaterial,
  writeFillUVs
} from '../tested/shape-fill.js';
import {
  FILL_RANK_MAX,
  REFERENCE_STENCIL,
  SOLID_FILL_DEPTH_RENDER_ORDER,
  translucentReferenceOpacity
} from '../tested/transparent-layering.js';
import {
  LINE_DASH_DEFAULT,
  LINE_DASH_MIN,
  LINE_GAP_DEFAULT,
  LINE_PATTERNS,
  LINE_SPACING_DEFAULT,
  LINE_TYPES,
  buildPaintLine,
  paintLineWidth
} from '../tested/paint-line.js';
import { getAssetPlaceholderColor } from '../lazy-textures.js';
import { buildCenterlinePoints } from '../tested/street-path-utils.js';

const UP = new THREE.Vector3(0, 1, 0);
const MIN_SEGMENT_LENGTH = 1e-6;

// 1 m² in ft² (3.28084²). Inlined here rather than importing the editor's
// formatArea (aframe-components must not depend on editor/lib) — the same
// pattern measure-line uses for its own length formatting.
const FT2_PER_M2 = 10.7639;

// X-ray overlay: a second copy of the line drawn semi-transparent and always
// on top (depthTest off), so the line stays visible where scene geometry — a
// building wall — occludes the solid line behind it.
const OVERLAY_OPACITY = 0.3;
const OVERLAY_RENDER_ORDER = 999;

// How high a painted line sits above the shape's plane: above every fill, so
// stripes drawn on a filled lot show on it, and clear of a street's own
// markings. Real height, not a depth bias, for the reasons given at FILL_LIFT_M.
const PAINT_LIFT_M = FILL_LIFT_M + 0.005;
// Painted lines all lie at that one height, so where two cross the depth buffer
// cannot tell them apart and they would flicker. Each shape's paint is drawn a
// hair nearer than the paint before it in the scene graph: by a few steps of
// the depth buffer, plus a fraction of the depth one pixel spans, which covers
// the GPU rounding vertices to its pixel grid. That holds at every distance,
// which a height does not. Done in the shader because the logarithmic depth
// buffer ignores polygonOffset. Ranks repeat after PAINT_RANKS, so paint never
// shows more than about two pixels past the edge of something standing on it.
const PAINT_RANKS = 32;

// One function for every shape's line material, so they share a program; the
// rank itself is a uniform.
function biasPaintDepth(shader) {
  shader.uniforms.paintRank = this.userData.paintRank;
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', 'uniform float paintRank;\nvoid main() {')
    .replace(
      '#include <logdepthbuf_fragment>',
      `#include <logdepthbuf_fragment>
      #if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
        float paintDepth = gl_FragDepth;
        gl_FragDepth = paintDepth -
          paintRank * ( 2.5e-7 + 0.0625 * fwidth( paintDepth ) );
      #endif`
    );
}

// Narrowest strip that takes a click on a painted line. It also covers the
// gaps between dashes.
const PAINT_PICK_WIDTH_M = 0.3;

// The line properties that change its geometry.
const LINE_GEOMETRY_PROPS = [
  'lineType',
  'lineWidth',
  'linePattern',
  'lineDash',
  'lineGap',
  'lineSpacing',
  'lineOffset',
  'lineDashStart'
];

// The colour a shape takes while an editing tool is signalling that what the
// user is doing would produce an invalid shape. Applied straight to the
// materials, never through setAttribute, so it cannot be saved into a scene —
// see setInvalidSignal below.
const INVALID_COLOR = '#ff3b30';

// One lighting response for every surface a shape owns - the outline tube and
// the fill - so a filled shape reads as one object under one light. Named
// constants rather than three copies of the literals, because the fill's
// appearance is the seam an extruded volume's top cap reuses and a drift
// between the copies is exactly how that seam breaks.
const SHAPE_ROUGHNESS = 0.8;
const SHAPE_METALNESS = 0.0;

// Assigned onto a fill mesh that must not be picked. Module-level so a
// re-derive - which can run every frame under a vertex drag - does not
// allocate a closure per fill.
function noFillRaycast() {}

// The fill properties whose change re-syncs the fill (textures, appearance,
// draw groups). Angle and Offset are not here: they move the UVs only, see
// update().
const FILL_LAYER_PROPS = [
  'fillColor',
  'fillOpacity',
  'fillMaterial',
  'fillTint',
  'fillPattern',
  'fillPatternOpacity',
  'fillPatternColor',
  'fillPatternSpacing',
  'fillPatternWidth'
];

// The properties that can turn a fill layer on or off, and so build or tear
// down the cap.
const FILL_PAINTED_PROPS = ['fillOpacity', 'fillPattern', 'fillPatternOpacity'];

function anyChanged(oldData, data, props) {
  for (let i = 0; i < props.length; i++) {
    if (oldData[props[i]] !== data[props[i]]) return true;
  }
  return false;
}

// The system owns the per-frame position observation for every shape, so it
// keeps running even when the shapes' entities are paused (as they are in the
// editor). Shapes that set `updateEvent` opt out and re-derive on their event.
AFRAME.registerSystem('shape', {
  init: function () {
    this.shapes = new Set();
    // Set by a shape whose fill's order or solidity may have changed.
    this.fillRanksDirty = false;
    // Set when a shape comes or goes.
    this.paintRanksDirty = false;
    this.referenceOpacity = 1;
  },

  register: function (shape) {
    this.shapes.add(shape);
    this.paintRanksDirty = true;
  },

  unregister: function (shape) {
    this.shapes.delete(shape);
    this.paintRanksDirty = true;
    this.fillRanksDirty = true;
  },

  // Later in the scene graph paints on top, which a reload keeps.
  _rankPaint: function () {
    [...this.shapes]
      .sort((a, b) =>
        a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING
          ? -1
          : 1
      )
      .forEach((shape, i) => shape.setPaintRank(i % PAINT_RANKS));
  },

  // Number the solid fills in paint order. Each one's depth pass stencils its
  // rank, and a translucent fill draws only where the rank is no higher than
  // the solid fills it paints over, so a small solid marking stays clear of a
  // large translucent zone at the same height although the zone draws later.
  _rankFills: function () {
    const solids = [];
    this.shapes.forEach((shape) => {
      if (shape.fillSolid && shape.fillGroup.children[0]) solids.push(shape);
    });
    solids.sort((a, b) => a.fillOrder - b.fillOrder);
    solids.forEach((shape, i) => {
      shape.setFillRank(Math.min(i + 1, FILL_RANK_MAX));
    });
    this.shapes.forEach((shape) => {
      if (shape.fillSolid) return;
      let rank = 0;
      while (
        rank < solids.length &&
        solids[rank].fillOrder <= shape.fillOrder
      ) {
        rank++;
      }
      shape.setFillRank(Math.min(rank, FILL_RANK_MAX));
    });
  },

  tick: function () {
    const referenceOpacity = translucentReferenceOpacity();
    if (referenceOpacity !== this.referenceOpacity) {
      this.referenceOpacity = referenceOpacity;
      this.shapes.forEach((shape) => shape.syncFillPasses());
    }
    this.shapes.forEach((shape) => {
      // Unconditional, and NOT gated on updateEvent: the fill's draw order is
      // the one derived property that depends on the entity's own transform
      // rather than on its vertices, so neither the dirty-check below nor an
      // opted-in update event can observe it changing. Dragging a whole shape
      // upward with the transform gizmo moves no vertex and fires no shape
      // event. Two reads and a compare on the unchanged path - see
      // syncFillOrder, which deliberately allocates nothing.
      //
      // The order matters: the fill's height is read off the world matrix, and
      // syncWorldMeasure is what brings that matrix up to date this frame.
      // Swapped, a group moved this frame would reorder the fills a frame late.
      shape.syncWorldMeasure();
      shape.syncFillOrder();
      if (shape.data.updateEvent) return;
      if (shape.positionsChanged()) {
        shape.rederive();
      }
    });
    if (this.fillRanksDirty) {
      this.fillRanksDirty = false;
      this._rankFills();
    }
    if (this.paintRanksDirty) {
      this.paintRanksDirty = false;
      this._rankPaint();
    }
  }
});

AFRAME.registerComponent('shape', {
  schema: {
    // The sticky appearance defaults below - the line's colour and width and
    // every fill key except Angle and Offset - deliberately DUPLICATE
    // `DEFAULT_SHAPE_STYLE` (src/editor/lib/shapeStyle.js) rather than importing
    // it, so this schema still carries literals where a reader expects them. Do
    // not DRY them into an import: a test compares the two and would become a
    // tautology that passes whatever either side does.
    lineColor: { type: 'color', default: '#ffe600' },
    // How the line is drawn: `tube` is a 3D pipe, `paint` is flat road paint.
    // The default stays `tube`, because a saved shape omits default values and
    // every shape saved before paint existed is a tube. New shapes are painted:
    // DEFAULT_SHAPE_STYLE sets it.
    lineType: { type: 'string', default: 'tube', oneOf: LINE_TYPES },
    // Paint only: one or two strips, each solid or in dashes of `lineDash`
    // metres `lineGap` metres apart.
    linePattern: { type: 'string', default: 'solid', oneOf: LINE_PATTERNS },
    lineDash: {
      type: 'number',
      default: LINE_DASH_DEFAULT,
      min: LINE_DASH_MIN
    },
    lineGap: { type: 'number', default: LINE_GAP_DEFAULT, min: LINE_DASH_MIN },
    // Clear distance between the two strips of a double line.
    lineSpacing: { type: 'number', default: LINE_SPACING_DEFAULT, min: 0 },
    // Per shape, never sticky: how far the paint sits to the right of the
    // vertices, seen along the direction drawn, and where along the line a dash
    // begins (so it can carry on another line's rhythm).
    lineOffset: { type: 'number', default: 0 },
    lineDashStart: { type: 'number', default: 0 },
    // The full width of a painted strip, but the RADIUS of a tube (kept so that
    // saved tubes look the same).
    // min: 0 — the properties panel clamps to it, and a negative radius would
    // build inside-out spheres with no cylinders between them.
    lineWidth: { type: 'number', default: 0.15, min: 0 },
    // A closed shape is a polygon: the derive adds a wrap segment (last→first)
    // and the area label shows. Default false so every existing/open shape
    // stays open; a non-default `true` serializes and round-trips (default is
    // stripped on save, so an open shape carries no `closed` key).
    closed: { type: 'boolean', default: false },
    // Whether clicking inside a closed shape selects it. On by default, since
    // the outline alone is impractically thin to hit. Turning it off is the
    // escape valve for a shape big enough that its interior would swallow
    // clicks meant for whatever it covers — the outline still selects it.
    // Only meaningful when `closed`; an open polyline has no interior.
    selectInside: { type: 'boolean', default: true },
    // Fill appearance for a closed shape, in two layers - the material layer
    // and the pattern layer drawn over it (docs/shapes.md "Fill appearance").
    // Each layer's opacity is its on/off control: 0% is off (no separate
    // boolean, so there is no state that looks off but still exports a
    // surface). `fillOpacity` is the material layer's. Clickability is
    // `selectInside`, deliberately separate — the biggest, most visible fills
    // are the ones most likely to need to stop swallowing clicks.
    //
    // Stored as INTEGER PERCENT (0-100) rather than a 0..1 fraction, matching
    // the map layer's opacity: percent is the unit the panel labels and shows,
    // so nothing between here and the slider needs a display transform, and
    // `type: 'int'` gives the field precision 0 — it reads "40", not "40.000".
    // min/max clamp the panel field; the component clamps again because the
    // schema bounds do not bind setAttribute.
    //
    // The default colour is the SAME LITERAL as lineColor's, so an unconfigured
    // shape - including one from an older saved scene or from Add Layer - reads
    // as one object rather than two unrelated colours. They are independent
    // thereafter: changing one never changes the other.
    fillColor: { type: 'color', default: '#ffe600' },
    fillOpacity: { type: 'int', default: 40, min: 0, max: 100 },
    // The material layer: `solid` paints fillColor; any other entry is a
    // street-surface image at a fixed real-world size, multiplied by fillTint
    // (one tint for every texture, separate from fillColor so the yellow
    // default colour never tints a surface). An unknown stored value renders
    // as `solid` and is left as stored.
    fillMaterial: {
      type: 'string',
      default: 'solid',
      oneOf: FILL_MATERIAL_IDS
    },
    fillTint: { type: 'color', default: '#ffffff' },
    // The pattern layer, drawn over the material layer in its own colour.
    // `none` is off, as is 0% - and the pattern defaults to 100% because it is
    // chosen to be seen. Spacing is the pitch between stripe or dot centres
    // (and a checkerboard's square size); width is a stripe's width (and a
    // dot's diameter); both are metres. The minimums keep a tile drawable; the
    // component applies them again (and width <= spacing) when it draws.
    fillPattern: { type: 'string', default: 'none', oneOf: FILL_PATTERNS },
    fillPatternOpacity: { type: 'int', default: 100, min: 0, max: 100 },
    fillPatternColor: { type: 'color', default: '#ffffff' },
    fillPatternSpacing: { type: 'number', default: 1, min: 0.05 },
    fillPatternWidth: { type: 'number', default: 0.15, min: 0.01 },
    // Where both layers sit, in the shape's own frame from its origin: Angle
    // (degrees, set by the draw tool from the shape's first side) and the two
    // Offsets (metres) along and across it. Per shape, never sticky; the frame
    // is in src/tested/shape-fill.js.
    fillAngle: { type: 'number', default: 0 },
    fillOffsetAlong: { type: 'number', default: 0 },
    fillOffsetAcross: { type: 'number', default: 0 },
    // How the polyline's corners render — and, when a managed street follows
    // this shape as its path, how its centerline bends (one setting, both
    // consumers; the street-path role component reads it from here):
    //   linear — hard corners at the vertices (the default: drawn shapes
    //            start straight; assigning one to a street bumps it to
    //            smooth once, see ManagedStreetSidebar)
    //   smooth — centripetal Catmull-Rom through every vertex
    //   arc    — straight legs joined by circular fillets (road-engineering
    //            style); radius set by filletRadius
    curveType: {
      type: 'string',
      default: 'linear',
      oneOf: ['linear', 'smooth', 'arc']
    },
    // corner radius in meters for curveType: arc (clamped per-corner so
    // adjacent fillets never overlap). 20m is a visible, road-scale rounding
    // — at 6m the cut is ~2.5m on a right angle, invisible under a street's
    // own width; short legs auto-clamp the radius down, so big is safe.
    filletRadius: { type: 'number', default: 20, min: 0 },
    // Event-driven opt-out of the system dirty-check: set to an event name and
    // the shape re-derives on that event instead of being polled every frame
    // (the hooks below honour it). Empty by default → the system tick polls,
    // which covers the editor at this stage. It's an internal wiring prop, not
    // a user setting, so `hidden` keeps it out of the properties panel while
    // still being settable programmatically via setAttribute.
    updateEvent: { type: 'string', default: '', hidden: true }
  },

  init: function () {
    this.destroyed = false;
    this.rafId = null;
    // Both belong to the editor-facing API at the bottom of this file.
    this._editGesture = false;
    this._invalidSignal = false;
    this.positionCache = new Map();
    this.ringPtsScratch = [];
    this.direction = new THREE.Vector3();
    this.tmpQuaternion = new THREE.Quaternion();
    this.worldAreaScratchA = new THREE.Vector3();
    this.worldAreaScratchB = new THREE.Vector3();
    this.worldMatrixCache = null;
    this._areaPts = null;
    // The closed ring terrain flattening follows (geo-flatten, #1476), and a
    // counter bumped whenever it changes. See getFlattenRing.
    this._flattenRing = null;
    this.flattenRingVersion = 0;

    this.requestRederive = this.requestRederive.bind(this);

    this.lineGroup = new THREE.Group();
    this.vertexGroup = new THREE.Group();
    this.overlayGroup = new THREE.Group();
    // Name the line group the conventional `mesh` slot: the editor's selection
    // box helper (OrientedBoxHelper) expands the box to include the entity's
    // ORIGIN for any entity that has no `mesh` object3D — which, for a shape
    // whose vertices sit far from its local origin, blows the box out to (0,0,0)
    // (spuriously spanning y=0 and stretching in x/z). Having a `mesh` slot
    // makes the helper bound the actual geometry instead.
    this.el.setObject3D('mesh', this.lineGroup);
    this.el.setObject3D('shapeVertices', this.vertexGroup);
    this.el.setObject3D('shapeLineOverlay', this.overlayGroup);
    // The interior surface of a closed shape. It does two jobs: it is the click
    // target that makes a polygon selectable by more than its thin outline
    // tubes, and it is the paintable fill. Kept in its own slot rather than
    // folded into `mesh` because the two jobs are independently switchable and
    // the slot is cleared and rebuilt on its own schedule.
    this.fillGroup = new THREE.Group();
    this.el.setObject3D('shapeFill', this.fillGroup);
    // The overlay is always an editor affordance — the see-through-walls twin
    // — so it is permanently marked, and the GLB exporter hides objects marked
    // this way rather than shipping dead weight. The fill's marker is
    // conditional and owned by _applyFillState: a fill with a painted layer is
    // content the user drew and belongs in the file, one with neither would be
    // an invisible occluder. Seeded here as "not painted"; _applyFillState
    // then confirms or clears it.
    // The fill's extra passes (syncFillPasses): its depth, and its repaint over
    // a translucent map layer. Render plumbing, so never exported.
    this.fillPassGroup = new THREE.Group();
    this.fillPassGroup.userData.source = 'INSPECTOR';
    this.el.setObject3D('shapeFillPasses', this.fillPassGroup);
    this.fillDepthMesh = null;
    this.fillOverMesh = null;
    this.fillSolid = false;
    this.fillOrder = 0;

    this.fillGroup.userData.source = 'INSPECTOR';
    this.overlayGroup.userData.source = 'INSPECTOR';

    this.material = new THREE.MeshStandardMaterial({
      color: this.data.lineColor,
      roughness: SHAPE_ROUGHNESS,
      metalness: SHAPE_METALNESS
    });
    this.material.userData.paintRank = { value: 0 };
    this.material.onBeforeCompile = biasPaintDepth;

    // The fill is one mesh with two materials, [material layer, pattern
    // layer], drawn as two geometry groups, so nothing can sort between a
    // shape's two layers (docs/shapes.md "Fill appearance").
    //
    // Separate instances from the line's material - the fill needs
    // transparency and depth behaviour the line must not have - but the same
    // roughness and metalness, so a filled shape reads as one object under one
    // light rather than a lit tube around an unlit panel.
    //
    // DoubleSide is load-bearing twice over: it makes the pick work from either
    // side, and it makes ring winding invisible, since three flips the shading
    // normal for back faces so both sides light by their own outward normal.
    //
    // depthTest stays on. The fill sits a few centimetres above the shape's
    // plane, so it is behind most of the outline tube and depth-rejected there
    // rather than tinting it; it tints roughly the innermost centimetre of a
    // default-width outline, and covers the tube outright below a line width
    // narrower than the lift.
    //
    // transparent and depthWrite are set here and never change, on both
    // materials - the fill is a translucent, non-depth-writing surface at every
    // opacity, including 100%. That is what stops two overlapping fills
    // depth-fighting, and what lets one draw order rule them at every opacity
    // rather than only at the top of the range. It also keeps both layers in
    // the transparent list together. A solid fill's depth comes from a
    // separate pass instead (syncFillPasses). See shapeFillRender.js.
    //
    // The state-dependent fields (color, opacity, colorWrite) are owned by
    // _applyFillState, and each material's map by fillTextures below.
    this.fillLayerMaterials = [
      this._createFillLayerMaterial(),
      this._createFillLayerMaterial()
    ];
    this._fillColorScratch = new THREE.Color();
    // The fill's textures. A load landing or a deferred tile swap reports back
    // through onChange.
    this.fillTextures = createFillTextures({
      sceneEl: this.el.sceneEl,
      materials: this.fillLayerMaterials,
      onChange: () => {
        if (!this.destroyed) this._applyFillState();
      }
    });
    this._syncFill();

    // Unlit, translucent, always-on-top material for the x-ray overlay copy.
    this.overlayMaterial = new THREE.MeshBasicMaterial({
      color: this.data.lineColor,
      transparent: true,
      opacity: OVERLAY_OPACITY,
      depthTest: false,
      depthWrite: false // always-on-top overlay must not occlude the gizmo etc.
    });
    this._lineOverlayWanted = false;
    this._syncOverlay();
    // The click target of a painted line: invisible, like an unpainted fill.
    this.linePickMaterial = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false
    });

    // --- area label (closed shapes only) --------------------------------
    // The enclosed-area readout is built here, beside the geometry it
    // measures, so it tracks every re-derive (a vertex moving, a curve
    // re-sampling) with no editor round trip. It is SHOWN only while the
    // editor asks for it (setAreaLabelVisible, called by the shape properties
    // panel for exactly as long as the shape is selected): an unselected
    // shape, the viewer and play mode show no label (#2031). Created once,
    // mutated in place: it lives in its OWN object3D slot, never the
    // per-frame-cleared line/vertex/overlay groups (a CSS2DObject has no
    // geometry and would be orphaned by clearGroup).
    this.area = 0; // enclosed x/z area in m² (0 when open / < 3 vertices)
    this._areaLabelWanted = false;
    // Last plane height the fill's draw order was computed for. Undefined until
    // a cap exists, which is what makes the first syncFillOrder after a build a
    // no-op rather than a redundant recompute.
    this._fillPlaneY = undefined;
    this.units = useStore.getState().unitsPreference;
    this.areaLabelDiv = document.createElement('div');
    this.areaLabelDiv.className = 'label shape-area-label';
    this.areaLabelDiv.style.color = '#fff';
    this.areaLabelDiv.style.fontFamily = 'sans-serif';
    this.areaLabelDiv.style.fontSize = '12px';
    this.areaLabelDiv.style.padding = '2px 4px';
    this.areaLabelDiv.style.backgroundColor = 'rgba(0, 0, 0, 0.6)';
    this.areaLabelDiv.style.borderRadius = '3px';
    this.areaLabelDiv.style.pointerEvents = 'none';
    this.areaLabelObject = new CSS2DObject(this.areaLabelDiv);
    this.areaLabelObject.visible = false;
    this.areaLabelGroup = new THREE.Group();
    this.areaLabelGroup.add(this.areaLabelObject);
    this.el.setObject3D('shapeAreaLabel', this.areaLabelGroup);
    // Selector-subscribe (the store is wrapped in subscribeWithSelector): fires
    // only when unitsPreference changes, and just re-formats the existing area.
    this._unsubUnits = useStore.subscribe(
      (s) => s.unitsPreference,
      (units) => {
        this.units = units;
        this._updateAreaLabelText();
      }
    );

    this.el.sceneEl.systems.shape.register(this);

    // Whole-shape transform: the standard gizmo is enabled and behaves like any
    // other scene element, because the draw tool places the shape entity at its
    // vertices' centroid (vertices stored relative), so the gizmo attaches on
    // the shape and translates/rotates about its centre. (Vertices are hidden +
    // non-selectable, so there is no per-point gizmo — intended.)
    //
    // SCALE is disabled (`data-transform-no-scale`) by decision: resizing a
    // drawing is the vertex handles' job, and a scale gizmo on a measuring
    // tool is an affordance nobody needs. Note the measurement surfaces
    // (readout chips, sidebar rows, this component's area label) measure in
    // the WORLD frame regardless, so a shape nested inside a scaled GROUP
    // still reports the size it renders at — the marker withholds the direct
    // affordance, it is not what keeps the numbers honest.
    this.el.setAttribute('data-transform-no-scale', '');
    // Tilting out of the horizontal would make the plan-view area a projection
    // of the shape rather than its footprint, and editing a vertex assumes a
    // horizontal plane to drag on. The marker is what the stock rotate gizmo
    // reads to offer its Y ring alone (viewport.js), and what makes the rule
    // hold for the properties panel and the AI chat too. A reparent keeps the
    // shape's world pose, so moving it between the top level and a group
    // does not need blocking.
    this.el.setAttribute('data-transform-yaw-only', '');

    if (this.data.updateEvent) {
      this.el.addEventListener(this.data.updateEvent, this.requestRederive);
    }

    this.requestRederive();
  },

  update: function (oldData) {
    if (
      oldData.lineColor !== undefined &&
      oldData.lineColor !== this.data.lineColor
    ) {
      this.material.color.set(this.data.lineColor);
      this.overlayMaterial.color.set(this.data.lineColor);
    }

    if (oldData.updateEvent !== this.data.updateEvent) {
      if (oldData.updateEvent) {
        this.el.removeEventListener(oldData.updateEvent, this.requestRederive);
      }
      if (this.data.updateEvent) {
        this.el.addEventListener(this.data.updateEvent, this.requestRederive);
      }
    }

    if (
      oldData.lineWidth !== undefined &&
      anyChanged(oldData, this.data, LINE_GEOMETRY_PROPS)
    ) {
      this._syncOverlay();
      this.requestRederive();
    }

    if (oldData.closed !== undefined && oldData.closed !== this.data.closed) {
      // Closedness decides whether the fill's textures are wanted.
      this._syncFill();
      this.requestRederive();
    }

    // A curve-setting change redraws the outline; the derive's
    // shape-geometry-changed emit then reaches any following street through
    // street-path, so the street rebends without extra wiring here.
    if (
      oldData.curveType !== undefined &&
      (oldData.curveType !== this.data.curveType ||
        oldData.filletRadius !== this.data.filletRadius)
    ) {
      this.requestRederive();
    }

    if (
      oldData.selectInside !== undefined &&
      oldData.selectInside !== this.data.selectInside
    ) {
      this.requestRederive();
    }

    if (
      oldData.fillColor !== undefined &&
      anyChanged(oldData, this.data, FILL_LAYER_PROPS)
    ) {
      this._syncFill();
      // A layer turning on or off can build or tear down the cap itself,
      // because a shape can be painted without being clickable and vice versa.
      // Within the painted range the material and group update is the whole
      // change - no rebuild, so an opacity scrub costs no geometry.
      if (
        anyChanged(oldData, this.data, FILL_PAINTED_PROPS) &&
        fillAnyPainted(oldData) !== fillAnyPainted(this.data)
      ) {
        this.requestRederive();
      }
    }

    // Angle and Offset rewrite the cap's UVs in place - not a re-derive, which
    // would rebuild every outline mesh and re-lay any street following this
    // shape on every step of a scrub. With no cap, the next build reads the
    // stored values.
    if (
      oldData.fillAngle !== undefined &&
      (oldData.fillAngle !== this.data.fillAngle ||
        oldData.fillOffsetAlong !== this.data.fillOffsetAlong ||
        oldData.fillOffsetAcross !== this.data.fillOffsetAcross)
    ) {
      const mesh = this.fillGroup.children[0];
      if (mesh) this._writeFillUVs(mesh);
    }
  },

  remove: function () {
    this.destroyed = true;
    if (this.el.sceneEl && this.el.sceneEl.systems.shape) {
      this.el.sceneEl.systems.shape.unregister(this);
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.data.updateEvent) {
      this.el.removeEventListener(this.data.updateEvent, this.requestRederive);
    }
    // Tear down the area label + its store subscription (measure-line leaks
    // exactly this subscription — do not repeat that here).
    if (this._unsubUnits) {
      this._unsubUnits();
      this._unsubUnits = null;
    }
    if (this.areaLabelObject) {
      this.areaLabelGroup.remove(this.areaLabelObject);
      if (this.areaLabelDiv && this.areaLabelDiv.parentNode) {
        this.areaLabelDiv.parentNode.removeChild(this.areaLabelDiv);
      }
      this.areaLabelObject = null;
    }
    this.clearGroup(this.lineGroup);
    this.clearGroup(this.vertexGroup);
    this.clearGroup(this.overlayGroup);
    this.clearGroup(this.fillGroup);
    this.fillPassGroup.clear();
    if (this.fillDepthMesh) this.fillDepthMesh.material.dispose();
    if (this.fillOverMesh) {
      this.fillOverMesh.material.forEach((m) => m.dispose());
    }
    this.material.dispose();
    this.overlayMaterial.dispose();
    this.linePickMaterial.dispose();
    this.fillTextures.dispose();
    this.fillLayerMaterials[0].dispose();
    this.fillLayerMaterials[1].dispose();
    if (this.el.getObject3D('mesh')) this.el.removeObject3D('mesh');
    if (this.el.getObject3D('shapeVertices')) {
      this.el.removeObject3D('shapeVertices');
    }
    if (this.el.getObject3D('shapeLineOverlay')) {
      this.el.removeObject3D('shapeLineOverlay');
    }
    if (this.el.getObject3D('shapeFill')) {
      this.el.removeObject3D('shapeFill');
    }
    if (this.el.getObject3D('shapeFillPasses')) {
      this.el.removeObject3D('shapeFillPasses');
    }
    if (this.el.getObject3D('shapeAreaLabel')) {
      this.el.removeObject3D('shapeAreaLabel');
    }
  },

  // Child entities in DOM order that carry the shape-vertex marker. Guarded
  // against text/non-entity nodes.
  getVertexEls: function () {
    const result = [];
    const children = this.el.children;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (child.components && child.components['shape-vertex']) {
        result.push(child);
      }
    }
    return result;
  },

  // True when any vertex has moved, been added, or been removed since the last
  // check. Seeds the cache for new vertices (a missing entry counts as changed
  // rather than dereferencing undefined) and prunes removed ones.
  // The WORLD height of the cap's plane: the cap's local plane (its height less
  // the lift it carries above it) carried through the entity's world matrix, so
  // a committed shape, which holds its centroid on the entity and its vertices
  // relative to it, is placed by every ancestor as well. Fills of shapes in
  // different groups are ordered against each other by this number, so it has
  // to be a height in one frame, whatever each shape's parent is.
  //
  // Read off the CAP rather than off vertex 0 so that the build and the
  // per-frame refresh compute the identical expression - two routes to the same
  // quantity differ in their last bits, and the refresh would then rewrite the
  // draw order on the first tick after every rebuild. It is also what keeps a
  // held cap's order describing where that cap actually is.
  //
  // The world matrix must be current: the system tick refreshes it
  // (syncWorldMeasure) before syncFillOrder, and _addFill refreshes it before
  // building the cap. Only the y row is needed: the
  // local point is (0, py, 0), so the height is e[5] * py + e[13].
  _planeYOf: function (mesh) {
    const e = this.el.object3D.matrixWorld.elements;
    const raw = e[5] * (mesh.position.y - FILL_LIFT_M) + e[13];
    // Normalised so a NaN entity position settles instead of defeating the
    // cache below forever (NaN !== NaN).
    return Number.isFinite(raw) ? raw : 0;
  },

  // Refresh the fill's draw order if the shape's plane has moved in y. Called
  // every frame by the system, because moving the whole entity is invisible to
  // the vertex dirty-check.
  //
  // Deliberately NOT a re-derive: the cap's geometry is entity-local, so a
  // translation does not change a single vertex of it, and rebuilding it every
  // frame of a gizmo drag would be pure waste. The draw order is the only thing
  // that moves.
  //
  // The plane is read back off the CAP, not off the live vertices, for three
  // reasons. It allocates nothing and touches no DOM, which matters because
  // this runs for every shape every frame. It stays correct during an edit
  // gesture that holds a stale cap: the held mesh keeps its own plane, so its
  // order keeps describing where it actually is rather than where its vertices
  // have since gone. And it cannot see a half-built vertex list, which the DOM
  // can briefly present on an insert or at scene load.
  syncFillOrder: function () {
    const mesh = this.fillGroup.children[0];
    if (!mesh) return;
    const planeY = this._planeYOf(mesh);
    if (planeY === this._fillPlaneY) return;
    this._fillPlaneY = planeY;
    this._setFillOrder(fillPaintOrder(planeY, this.area));
  },

  // Put every pass of the fill at its place for `order` (fillPaintOrder).
  _setFillOrder: function (order) {
    this.fillOrder = order;
    const mesh = this.fillGroup.children[0];
    if (mesh) mesh.renderOrder = fillCapOrder(order, this.fillSolid);
    if (this.fillOverMesh) this.fillOverMesh.renderOrder = order;
    this.el.sceneEl.systems.shape.fillRanksDirty = true;
  },

  // Where this shape's paint goes among crossing lines, 0 at the bottom.
  setPaintRank: function (rank) {
    this.material.userData.paintRank.value = rank;
  },

  // The solid fill this one paints over last, or a solid fill's own rank. See
  // the system's _rankFills.
  setFillRank: function (rank) {
    this.fillLayerMaterials[0].stencilRef = rank;
    this.fillLayerMaterials[1].stencilRef = rank;
    if (this.fillDepthMesh) this.fillDepthMesh.material.stencilRef = rank;
  },

  // Bring the fill's extra passes in line with the cap, its appearance and the
  // map layers' opacity (src/tested/transparent-layering.js, rule 4). Both
  // passes share the cap's geometry, which clearGroup disposes.
  syncFillPasses: function () {
    const cap = this.fillGroup.children[0];
    this.fillSolid = fillIsSolid(this.data);
    this.fillPassGroup.clear();

    if (cap && this.fillSolid) {
      if (!this.fillDepthMesh) this.fillDepthMesh = this._createDepthMesh();
      const mesh = this.fillDepthMesh;
      mesh.geometry = cap.geometry;
      mesh.position.y = cap.position.y - SOLID_DEPTH_DROP_M;
      this.fillPassGroup.add(mesh);
    }

    const referenceOpacity = translucentReferenceOpacity();
    if (
      cap &&
      !this.fillSolid &&
      referenceOpacity < 1 &&
      fillAnyPainted(this.data)
    ) {
      if (!this.fillOverMesh) this.fillOverMesh = this._createOverMesh();
      const mesh = this.fillOverMesh;
      mesh.geometry = cap.geometry;
      mesh.position.y = cap.position.y;
      const [material, pattern] = this.fillLayerMaterials;
      const over = fillOverReferenceOpacity(
        material.opacity,
        pattern.opacity,
        referenceOpacity
      );
      this._copyLayerLook(mesh.material[0], material, over.material);
      this._copyLayerLook(mesh.material[1], pattern, over.pattern);
      this.fillPassGroup.add(mesh);
    }
    this._setFillOrder(this.fillOrder);
  },

  _createDepthMesh: function () {
    const material = new THREE.MeshBasicMaterial({
      side: THREE.DoubleSide,
      colorWrite: false,
      // Nothing is blended; this puts it in the transparent queue, where its
      // renderOrder is compared with the fills' and the splats'.
      transparent: true,
      stencilWrite: true,
      stencilZPass: THREE.ReplaceStencilOp
    });
    const mesh = new THREE.Mesh(undefined, material);
    mesh.renderOrder = SOLID_FILL_DEPTH_RENDER_ORDER;
    mesh.raycast = noFillRaycast;
    return mesh;
  },

  _createOverMesh: function () {
    const materials = this.fillLayerMaterials.map((source) => {
      const material = source.clone();
      material.stencilFunc = THREE.EqualStencilFunc;
      material.stencilRef = REFERENCE_STENCIL;
      material.stencilFuncMask = 0xff;
      return material;
    });
    const mesh = new THREE.Mesh(undefined, materials);
    mesh.receiveShadow = true;
    mesh.raycast = noFillRaycast;
    return mesh;
  },

  _copyLayerLook: function (target, source, opacity) {
    target.color.copy(source.color);
    target.colorWrite = source.colorWrite;
    target.opacity = opacity;
    if (!target.map !== !source.map) target.needsUpdate = true;
    target.map = source.map;
  },

  positionsChanged: function () {
    const verts = this.getVertexEls();
    let changed = false;
    const seen = new Set();

    for (let i = 0; i < verts.length; i++) {
      const el = verts[i];
      seen.add(el);
      const pos = el.object3D.position;
      const cached = this.positionCache.get(el);
      if (!cached) {
        this.positionCache.set(el, pos.clone());
        changed = true;
      } else if (!cached.equals(pos)) {
        cached.copy(pos);
        changed = true;
      }
    }

    if (this.positionCache.size !== seen.size) {
      this.positionCache.forEach((_value, el) => {
        if (!seen.has(el)) {
          this.positionCache.delete(el);
          changed = true;
        }
      });
    }

    return changed;
  },

  requestRederive: function () {
    if (this.destroyed || this.rafId !== null) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      if (this.destroyed) return;
      this.rederive();
    });
  },

  rederive: function () {
    if (this.destroyed) return;

    const verts = this.getVertexEls();
    // The schema's min only binds the properties panel; a negative width can
    // still arrive by setAttribute or from a hand-edited scene.
    const radius = Math.max(0, this.data.lineWidth);

    // Closedness and ring simplicity are decided BEFORE the groups are cleared,
    // because holding the fill means not clearing it: clearGroup disposes the
    // geometry, so deciding later and merely skipping the rebuild would leave
    // the fill gone rather than held.
    //
    // A self-crossing ring has no well-defined interior: the triangulated cap
    // comes out arbitrary and the shoelace area is meaningless. So a crossing
    // ring gets no fill and reports zero area, with the label hidden. That is
    // core behaviour, not an editor affordance — it must hold for a shape
    // loaded from a saved scene, or one whose `closed` checkbox is ticked on a
    // polyline that already crosses, exactly as it does for a live edit.
    const closed = this.data.closed && verts.length >= 3;
    // Filled into a reused array rather than mapped: this runs on every
    // re-derive, which for a shape under a drag is every frame.
    // Self-intersection stays a test of the CONTROL ring even when the drawn
    // line is curved: it's the cheap O(n²) guard, and a curve through a
    // simple control ring is simple in all but pathological cases.
    const selfIntersecting = closed && ringSelfIntersects(this._ringPts(verts));
    // Curve styling (this shape's own curveType — the SAME
    // buildCenterlinePoints call a following street uses, so the drawn line
    // IS the centerline the street bends along): when not linear, the
    // outline (and a closed shape's fill ring) renders through the sampled
    // curve instead of straight vertex-to-vertex segments. The vertices stay
    // the editable control points.
    const curvedPts = this._curvedRenderPoints(verts, closed);
    // The enclosed area is needed twice per derive - by the fill, whose paint
    // order is derived from it, and by the area label. Compute it once so the
    // two are guaranteed to be reading the SAME figure. Zero when there is no
    // well-defined interior, matching what the label reports. A curved ring
    // measures the curved region, not the control polygon. Measured in the
    // WORLD frame: a shape nested inside a scaled group must report (and
    // paint-order by) the footprint it renders at, not its local coordinates.
    const ringArea =
      closed && !selfIntersecting
        ? this._worldAreaXZ(curvedPts || this._ringPts(verts))
        : 0;
    // While an edit gesture is in flight, a crossing ring HOLDS its last valid
    // fill and area instead of dropping them: the interior stays clickable and
    // the area label freezes at its last meaningful value rather than flicking
    // to zero for the few frames a drag spends across an edge. The outline
    // still tracks the drag — only these two are frozen.
    const holdFill = this._editGesture && selfIntersecting;

    this.clearGroup(this.lineGroup);
    this.clearGroup(this.vertexGroup);
    this.clearGroup(this.overlayGroup);
    if (!holdFill) {
      this.fillPassGroup.clear();
      this.clearGroup(this.fillGroup);
    }

    // A curve-styled shape draws through the sampled centerline — the samples
    // are dense enough (≤1m, curvature-adaptive) that the joints need no
    // smoothing.
    const linePts = curvedPts || null;
    if (this.data.lineType === 'paint') {
      this._addPaint(linePts || this._ringPts(verts), radius, closed);
    } else {
      this._addTube(verts, linePts, radius, closed);
    }

    if (closed) {
      // The cap is built when it is needed for EITHER job - painting (either
      // layer) or clicking. The two are independent properties, so all four
      // combinations are reachable: a visible fill whose clicks pass through (a
      // backdrop polygon that must not swallow clicks meant for the street it
      // covers), and an invisible one that is still an easy click target.
      //
      // Asks the boolean predicate rather than the layer-state helper: this
      // line runs on every re-derive, which is every frame while a vertex is
      // being dragged, and the helper returns fresh objects.
      if (
        !selfIntersecting &&
        (this.data.selectInside || fillAnyPainted(this.data))
      ) {
        this._addFill(linePts || this._ringPts(verts), ringArea);
      }
    }

    if (!holdFill) {
      this._updateArea(
        linePts || this._ringPts(verts),
        closed && !selfIntersecting,
        ringArea
      );
      // Same interior as the fill and the area, held the same way.
      this._setFlattenRing(
        closed && !selfIntersecting ? linePts || this._ringPts(verts) : null
      );
    }

    // The geometry only exists from here — init installs empty groups and the
    // first derive lands a frame later. Anything sizing itself to this shape
    // (the editor's selection box) needs to know when that happened, and on
    // every later re-derive too. Non-bubbling: a shape's vertex children must
    // not look like their parent re-deriving.
    this.el.emit('shape-geometry-changed', null, false);
  },

  // Shoelace area of `pts` (positions in the entity's local frame) after
  // transforming them into the WORLD frame, projected onto the world ground
  // plane. Scratch vectors, no allocation: this runs on every re-derive.
  _worldAreaXZ: function (pts) {
    const n = pts.length;
    if (n < 3) return 0;
    this.el.object3D.updateWorldMatrix(true, false);
    const m = this.el.object3D.matrixWorld;
    const a = this.worldAreaScratchA;
    const b = this.worldAreaScratchB;
    let sum = 0;
    b.copy(pts[n - 1]).applyMatrix4(m);
    for (let i = 0; i < n; i++) {
      a.copy(pts[i]).applyMatrix4(m);
      sum += b.x * a.z - a.x * b.z;
      b.copy(a);
    }
    return Math.abs(sum) * 0.5;
  },

  // Runs from the system tick, beside syncFillOrder, and for the same reason:
  // the area figure depends on the entity's WORLD transform (scaling a parent
  // group changes the footprint the shape renders at) while the vertices — the
  // only thing the dirty-check watches — never move. Compare-and-bail keeps
  // the unchanged path allocation-free; the recompute reads the same ring the
  // last derive measured, whose entries are live vertex positions.
  // It also refreshes the world matrix syncFillOrder reads, for any shape
  // with a fill.
  syncWorldMeasure: function () {
    if (!this._areaPts && !this.fillGroup.children[0]) return;
    this.el.object3D.updateWorldMatrix(true, false);
    if (!this._areaPts) return;
    const m = this.el.object3D.matrixWorld;
    if (this.worldMatrixCache && this.worldMatrixCache.equals(m)) return;
    if (!this.worldMatrixCache) this.worldMatrixCache = new THREE.Matrix4();
    this.worldMatrixCache.copy(m);
    this.area = this._worldAreaXZ(this._areaPts);
    this._updateAreaLabelText();
  },

  // The ring a terrain-flattening volume (geo-flatten) on this shape follows,
  // and street-generated-grass grows inside:
  // the closed outline as drawn (the sampled curve when curve-styled), as
  // positions in the entity's local frame, or null when the shape has no
  // well-defined interior (open, fewer than 3 vertices, self-crossing). The
  // same interior the fill and the area label use. Read-only to the caller;
  // `flattenRingVersion` changes whenever it does, so a consumer can cache
  // what it builds from it.
  getFlattenRing: function () {
    return this._flattenRing;
  },

  _setFlattenRing: function (pts) {
    const prev = this._flattenRing;
    if (!pts) {
      if (prev) {
        this._flattenRing = null;
        this.flattenRingVersion++;
      }
      return;
    }
    // A re-derive with an unchanged ring (a line width or colour edit) keeps
    // the version, so terrain is not re-flattened for nothing.
    if (prev && prev.length === pts.length) {
      let same = true;
      for (let i = 0; i < pts.length; i++) {
        if (!prev[i].equals(pts[i])) {
          same = false;
          break;
        }
      }
      if (same) return;
    }
    this._flattenRing = pts.map((p) => new THREE.Vector3(p.x, p.y, p.z));
    this.flattenRingVersion++;
  },

  // The vertex positions as a plain array, in a buffer reused across
  // re-derives. Read-only to the caller and valid only until the next call.
  _ringPts: function (verts) {
    const pts = this.ringPtsScratch;
    pts.length = verts.length;
    for (let i = 0; i < verts.length; i++) pts[i] = verts[i].object3D.position;
    return pts;
  },

  // The sampled curve the outline should render through, or null for classic
  // straight vertex-to-vertex rendering. Driven by this component's own
  // curveType/filletRadius props. The build call and its defaults are
  // IDENTICAL to the one managed-street runs on this shape's vertices, so a
  // selected path and its street visibly trace the same curve.
  _curvedRenderPoints: function (verts, closed) {
    if (verts.length < 3) return null;
    if (this.data.curveType === 'linear') return null;
    return buildCenterlinePoints(
      verts.map((v) => v.object3D.position),
      {
        curveType: this.data.curveType,
        filletRadius: this.data.filletRadius,
        closed
      }
    );
  },

  // The line as flat road paint, strips `width` wide, plus its click target.
  _addPaint: function (points, width, closed) {
    const data = this.data;
    const line = {
      width,
      pattern: data.linePattern,
      dash: data.lineDash,
      gap: data.lineGap,
      dashStart: data.lineDashStart,
      spacing: data.lineSpacing,
      offset: data.lineOffset,
      closed
    };
    const paint = this._paintMesh(buildPaintLine(points, line), this.material);
    if (!paint) return;
    // Under shadows like the road it is on, and casting none of its own.
    paint.receiveShadow = true;
    this.lineGroup.add(paint);
    this._addOverlayMesh(paint);

    const pick = this._paintMesh(
      buildPaintLine(points, {
        width: Math.max(paintLineWidth(line), PAINT_PICK_WIDTH_M),
        offset: data.lineOffset,
        closed
      }),
      this.linePickMaterial
    );
    this.overlayGroup.add(pick);
  },

  _paintMesh: function ({ positions, indices }, material) {
    if (!indices.length) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(positions, 3)
    );
    const normals = new Float32Array(positions.length);
    for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setIndex(indices);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = PAINT_LIFT_M;
    mesh.el = this.el;
    // Paint on a surface, not a surface: see the fill's cap in _addFill.
    mesh.userData.selectionOnly = true;
    return mesh;
  },

  // The line as a 3D pipe of radius `radius`.
  _addTube: function (verts, linePts, radius, closed) {
    // Sphere caps at each vertex — also smooth the joints between segments.
    for (let i = 0; i < verts.length; i++) {
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 12, 12),
        this.material
      );
      sphere.position.copy(verts[i].object3D.position);
      // The inspector raycaster maps a hit to an entity via the hit object's
      // own `.el` (it does not walk up parents), so each leaf mesh needs the
      // back-pointer or clicking the line would not select the shape.
      sphere.el = this.el;
      this.vertexGroup.add(sphere);
      this._addOverlayMesh(sphere);
    }

    // One cylinder per segment, oriented from the default +Y to the segment
    // direction. Zero-length segments are skipped to avoid a NaN quaternion.
    const pts = linePts || verts.map((v) => v.object3D.position);
    for (let i = 0; i < pts.length - 1; i++) {
      this._addSegment(pts[i], pts[i + 1], radius);
    }
    // Closed polygon: one wrap segment back to the first vertex (same style,
    // same joints). Only meaningful with ≥ 3 vertices — a 2-vertex "closed"
    // shape renders as an open line (the wrap would coincide with the segment).
    if (closed) this._addSegment(pts[pts.length - 1], pts[0], radius);
  },

  // Build one segment cylinder (start→end) plus its x-ray overlay twin, oriented
  // from +Y to the segment direction. Skips a zero-length segment (NaN guard).
  _addSegment: function (start, end, radius) {
    this.direction.subVectors(end, start);
    const length = this.direction.length();
    if (length < MIN_SEGMENT_LENGTH) return;

    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, length, 8),
      this.material
    );
    mesh.position.set(
      (start.x + end.x) / 2,
      (start.y + end.y) / 2,
      (start.z + end.z) / 2
    );
    this.tmpQuaternion.setFromUnitVectors(UP, this.direction.normalize());
    mesh.setRotationFromQuaternion(this.tmpQuaternion);
    mesh.el = this.el;
    this.lineGroup.add(mesh);
    this._addOverlayMesh(mesh);
  },

  _createFillLayerMaterial: function () {
    return new THREE.MeshStandardMaterial({
      side: THREE.DoubleSide,
      roughness: SHAPE_ROUGHNESS,
      metalness: SHAPE_METALNESS,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
      // Draw only where no solid fill that belongs on top has been drawn (the
      // system's _rankFills). Tests the stencil, never changes it.
      stencilWrite: true,
      stencilFunc: THREE.GreaterEqualStencilFunc,
      stencilFuncMask: FILL_RANK_MAX
    });
  },

  // The fill's appearance - each layer's colour, opacity and lighting response
  // only, not its render state (side / depthWrite / colorWrite / lift / draw
  // order) and not its map, which fillTextures owns. A texture shows its tint
  // once bound; until then, and for good if the download fails, the image's
  // placeholder colour multiplied by the tint, as a street segment does.
  _applyFillAppearance: function (
    materialLayerMat,
    patternLayerMat,
    layerState
  ) {
    const data = this.data;
    const textureId =
      FILL_MATERIALS[resolveFillMaterial(data.fillMaterial)].textureId;
    if (!textureId) {
      materialLayerMat.color.set(data.fillColor);
    } else {
      const surface = this.fillTextures.state.surface;
      const placeholder =
        surface.bound && surface.id === textureId
          ? null
          : getAssetPlaceholderColor(document.getElementById(textureId));
      if (placeholder) {
        materialLayerMat.color
          .set(placeholder)
          .multiply(this._fillColorScratch.set(data.fillTint));
      } else {
        materialLayerMat.color.set(data.fillTint);
      }
    }
    materialLayerMat.opacity = layerState.material.opacity;
    patternLayerMat.color.set(data.fillPatternColor);
    patternLayerMat.opacity = layerState.pattern.opacity;
    materialLayerMat.roughness = SHAPE_ROUGHNESS;
    materialLayerMat.metalness = SHAPE_METALNESS;
    patternLayerMat.roughness = SHAPE_ROUGHNESS;
    patternLayerMat.metalness = SHAPE_METALNESS;
  },

  // Re-sync the fill after a fill property, `closed` or init changed: its
  // textures first (what is wanted may have changed), then everything that
  // reads them.
  _syncFill: function () {
    this.fillTextures.update(this.data);
    this._applyFillState();
  },

  // Push appearance and paintedness onto both materials and the cap's draw
  // groups, and set whether the fill is exported - the one owner of the
  // opacity-dependent state. The opacity-independent render state
  // (transparent, depthWrite, side) is constructor state - see there.
  //
  // Not painted is colorWrite: false, never visible: false. Two systems key
  // off `visible` and both break: the editor raycaster drops any object with
  // an invisible ancestor from its pick list, which would kill the interior
  // click target that survives at 0% opacity by design; and the exporter's
  // hide-and-restore pass sets visible back to true unconditionally, so an
  // unpainted fill would come back painted after any export.
  //
  // The exporter hides objects marked INSPECTOR, re-reading the marker at
  // export time, so a fill with no painted layer is left out of the file.
  _applyFillState: function () {
    const layerState = fillLayerState(this.data);
    const [materialLayerMat, patternLayerMat] = this.fillLayerMaterials;
    this._applyFillAppearance(materialLayerMat, patternLayerMat, layerState);
    materialLayerMat.colorWrite = layerState.material.painted;
    patternLayerMat.colorWrite = layerState.pattern.painted;
    // An opacity change is a uniform update - no needsUpdate, so no program
    // rebuild on any step of an opacity scrub.
    if (layerState.anyPainted) {
      delete this.fillGroup.userData.source;
    } else {
      this.fillGroup.userData.source = 'INSPECTOR';
    }
    const mesh = this.fillGroup.children[0];
    if (mesh) this._writeFillGroups(mesh.geometry);
    this.syncFillPasses();
  },

  // One draw group per painted layer, [material, pattern], each over every
  // triangle; with neither painted the material group stays as the click
  // target (docs/shapes.md "Fill appearance"). The pattern counts only once
  // its tile is bound. Runs on every re-derive, so it uses the
  // non-allocating predicates.
  _writeFillGroups: function (geometry) {
    const count = geometry.index
      ? geometry.index.count
      : geometry.attributes.position.count;
    const patternDrawn =
      fillPatternPainted(this.data) && this.fillTextures.state.pattern.bound;
    geometry.clearGroups();
    if (fillMaterialPainted(this.data) || !patternDrawn) {
      geometry.addGroup(0, count, 0);
    }
    if (patternDrawn) geometry.addGroup(0, count, 1);
  },

  // Write the cap's UVs - metres, in the shape's own frame from its origin,
  // turned by Angle and slid by the two Offsets - over the ShapeGeometry's
  // own. In place, allocation-free. See src/tested/shape-fill.js.
  _writeFillUVs: function (mesh) {
    const attributes = mesh.geometry.attributes;
    writeFillUVs(
      attributes.position.array,
      attributes.uv.array,
      this.data.fillAngle,
      this.data.fillOffsetAlong,
      this.data.fillOffsetAcross
    );
    attributes.uv.needsUpdate = true;
  },

  // Build the interior surface for a closed ring: a triangulated cap in the x/z
  // plane, matching the area the shape reports. It is painted when either fill
  // layer is painted and picked when `selectInside` is set, and the caller
  // builds it when either is true — so a click anywhere inside the
  // polygon can select it rather than requiring a hit on the outline, and a
  // filled region reads as a region.
  //
  // Callers gate on `closed`: an open polyline has no defined interior, and
  // filling one would let a click in empty space between its endpoints select it
  // while the sidebar reports zero area.
  //
  // Assumes a simple (non-self-intersecting), planar ring. Simplicity is
  // guaranteed by the caller, which tests the ring and skips the fill entirely
  // when it crosses — including for a `closed` checkbox ticked on a polyline
  // that already crosses. Planarity is not guaranteed: a shape whose vertices
  // sit at different heights gets its cap at the first vertex's height, which
  // leaves the cap out of the plane of the ring it belongs to.
  // `ringPts` is the ring as plain positions (the control vertices, or the
  // sampled curve when the shape is curve-styled — the fill follows the same
  // ring the outline draws).
  _addFill: function (ringPts, area) {
    // THREE.Shape is a 2D (x, y) construct. Map the ring's x/z plan-view onto it
    // with z negated so the shape's winding survives the rotation below, then
    // lay the resulting geometry flat by rotating +Z up to +Y.
    const points = [];
    for (let i = 0; i < ringPts.length; i++) {
      points.push(new THREE.Vector2(ringPts[i].x, -ringPts[i].z));
    }

    const geometry = new THREE.ShapeGeometry(new THREE.Shape(points));
    geometry.rotateX(-Math.PI / 2);

    const mesh = new THREE.Mesh(geometry, this.fillLayerMaterials);
    // Textures and colours live on the materials, which outlive the mesh, and
    // every path to a build has already synced them; the new geometry needs
    // only its UVs and its draw groups.
    this._writeFillUVs(mesh);
    this._writeFillGroups(geometry);
    // The fill receives shadows - a 100% grass or concrete fill that ignored
    // them would wipe out every tree and building shadow over its area, and a
    // translucent one would wash out the shade on the road showing through -
    // but does not cast them: a marking a few centimetres thick casting a
    // shadow is wrong.
    mesh.receiveShadow = true;
    // Cap height is the first vertex's y plus a physical lift - the same lift
    // for every fill. See shapeFillRender.js for why a real height difference
    // rather than a depth bias, and why it is measured from the street's
    // marking layer.
    mesh.position.y = ringPts[0].y + FILL_LIFT_M;
    // Above the map layer's ground plane; then above any fill on a LOWER
    // plane, and among fills on the same plane above any LARGER one, so a small
    // marking inside a big zone lands on top. See shapeFillRender.js.
    //
    // The plane's height is a world height (see _planeYOf).
    this.el.object3D.updateWorldMatrix(true, false);
    this._fillPlaneY = this._planeYOf(mesh);
    this.fillOrder = fillPaintOrder(this._fillPlaneY, area);
    // Same reason as the sphere/cylinder leaves: the inspector raycaster reads
    // the hit object's own `.el` and does not walk up parents.
    mesh.el = this.el;
    // This cap marks the shape's interior; it is not a surface in the scene,
    // even when painted — it sits a few centimetres above the surface it was
    // drawn on. Consumers that resolve "what is physically under the cursor" —
    // double-click-to-navigate especially — must see through it to the ground
    // beneath, or a polygon drawn over a road would swallow the whole footprint.
    mesh.userData.selectionOnly = true;
    // Visible but not clickable: take the mesh out of EVERY raycast rather than
    // clearing its `.el`. A hit with no entity would resolve to "nothing" and,
    // because the raycaster only ever considers the CLOSEST intersection, would
    // block selection of whatever is behind instead of passing through it.
    if (!this.data.selectInside) mesh.raycast = noFillRaycast;
    this.fillGroup.add(mesh);
    this.syncFillPasses();
    // Deliberately no x-ray overlay twin — an always-on-top interior surface
    // would wash out everything drawn inside the shape's footprint.
  },

  // Store the enclosed area (computed once per derive, shared with the fill)
  // and reposition the area label. Runs on every
  // re-derive so area tracks a vertex moving/added/removed (and an animation).
  // `pts` is the ring as plain positions in the entity's local frame — the
  // same frame the meshes and the label object live in — so the centroid
  // position is consistent with the geometry with no world/local offset.
  // The `area` VALUE arrives world-measured (see the derive), since the
  // label reports the rendered footprint. For a curve-styled shape this
  // is the sampled ring, so the label sits at the curved region's centroid.
  _updateArea: function (pts, closed, area) {
    if (!closed) {
      this.area = 0;
      this._areaPts = null;
      if (this.areaLabelObject) this.areaLabelObject.visible = false;
      return;
    }
    this.area = area;
    // Kept for syncWorldMeasure, which re-measures this same ring when the
    // world transform changes between derives.
    this._areaPts = pts;
    if (this.areaLabelObject) {
      const c = polygonCentroidXZ(pts);
      this.areaLabelObject.position.set(c.x, pts[0].y, c.z);
      this.areaLabelObject.visible = this._areaLabelWanted;
      this._updateAreaLabelText();
    }
  },

  // Format `this.area` into the label per the units preference. Uses a literal
  // ² (renders natively in the DOM label). Inlined rather than importing the
  // editor's formatArea (core must not depend on editor/lib).
  _updateAreaLabelText: function () {
    if (!this.areaLabelObject) return;
    const text =
      this.units === 'imperial'
        ? `${(this.area * FT2_PER_M2).toFixed(2)}ft²`
        : `${this.area.toFixed(2)}m²`;
    this.areaLabelDiv.textContent = text;
  },

  // Add a translucent, always-on-top twin of `mesh` to the overlay group, so
  // the line reads through occluding geometry (a building wall). Own geometry
  // (not shared) so the group's clearGroup can dispose it uniformly.
  _addOverlayMesh: function (mesh) {
    const twin = new THREE.Mesh(mesh.geometry.clone(), this.overlayMaterial);
    twin.position.copy(mesh.position);
    twin.quaternion.copy(mesh.quaternion);
    twin.renderOrder = OVERLAY_RENDER_ORDER;
    twin.el = this.el; // coincident with the solid mesh — keep it selectable
    this.overlayGroup.add(twin);
  },

  // --- Editor-facing API — not model state -----------------------------
  //
  // The methods below exist for the editor's drawing and vertex-editing tools;
  // nothing in the component or in a published scene drives them, and
  // none of them touches the schema, so none of their effects can be saved.
  // They live here rather than in the editor because the alternative is the
  // editor reaching into `el.components.shape.material` from outside, and
  // because keeping the writes on this side is what lets ONE method
  // (setInvalidSignal(false)) own restoring every channel they touch.
  //
  // A maintainer reading these cold should not mistake them for part of the
  // data model: they are transient presentation, and the shape is fully
  // described without them.

  // Enter/leave an editing gesture (one pointer drag). While one is in flight,
  // a ring that has gone self-crossing holds its last valid fill and area
  // rather than dropping them every frame — see rederive(). Leaving asks for a
  // re-derive so committed state settles immediately rather than on the next
  // vertex move.
  beginEditGesture: function () {
    this._editGesture = true;
  },

  // True while a pointer drag is moving a vertex. Leaving the gesture always
  // re-derives, so work put off until then gets a shape-geometry-changed.
  inEditGesture: function () {
    return this._editGesture;
  },

  // Show or hide the area label. The editor's shape panel turns it on while
  // the shape is selected and off when it is not; nothing else calls this, so
  // an unselected shape, the viewer and play mode never show one. The label
  // only ever appears on a closed ring (`_areaPts` is null otherwise), and
  // every re-derive re-reads the flag, so a vertex drag keeps it in step.
  setAreaLabelVisible: function (wanted) {
    this._areaLabelWanted = !!wanted;
    if (this.areaLabelObject) {
      this.areaLabelObject.visible = this._areaLabelWanted && !!this._areaPts;
    }
  },

  // Show or hide a painted line's x-ray overlay. The editor turns it on while
  // the shape is drawn or selected, so it can be found and its invalid signal
  // seen behind other things; otherwise paint must not show through the
  // vehicles standing on it. A tube always has its overlay.
  setLineOverlayVisible: function (wanted) {
    this._lineOverlayWanted = !!wanted;
    this._syncOverlay();
  },

  // By colorWrite, not `visible`, which the exporter's restore pass sets back
  // to true.
  _syncOverlay: function () {
    this.overlayMaterial.colorWrite =
      this.data.lineType !== 'paint' || this._lineOverlayWanted;
  },

  endEditGesture: function () {
    this._editGesture = false;
    this.requestRederive();
  },

  // Turn the shape's outline the invalid colour, or restore it. Clearing is the
  // SINGLE restore owner for both channels the signal touches — the line colour
  // and the x-ray overlay's opacity, which setInvalidPulse drives while the
  // signal is on. Restores from `this.data.lineColor`, read at clear time, so
  // the user's own colour comes back however it changed meanwhile and no
  // snapshot can go stale or leak across an abandoned gesture.
  //
  // The fill is deliberately excluded: flooding a whole region with the invalid
  // colour on cursor movement is a far bigger visual event than one bad segment
  // warrants.
  setInvalidSignal: function (invalid) {
    this._invalidSignal = !!invalid;
    if (invalid) {
      this.material.color.set(INVALID_COLOR);
      this.overlayMaterial.color.set(INVALID_COLOR);
    } else {
      this.material.color.set(this.data.lineColor);
      this.overlayMaterial.color.set(this.data.lineColor);
      this.overlayMaterial.opacity = OVERLAY_OPACITY;
    }
  },

  // Second channel of the invalid signal: the overlay's opacity, so the state
  // reads by MOTION and stays unmistakable on a shape whose own colour is
  // already the invalid red. `phase` is the opacity to show, in 0..1 — the
  // caller owns the frequency, the easing and the band it oscillates between,
  // and this is only the write. A no-op unless the signal is set, so a stale
  // call can never strand the overlay at an arbitrary opacity.
  setInvalidPulse: function (phase) {
    if (!this._invalidSignal) return;
    this.overlayMaterial.opacity = phase;
  },

  // --- end editor-facing API -------------------------------------------

  // Dispose and detach every mesh in a group (the shared material is not
  // disposed here — remove() owns it).
  clearGroup: function (group) {
    for (let i = group.children.length - 1; i >= 0; i--) {
      const child = group.children[i];
      if (child.geometry) child.geometry.dispose();
      group.remove(child);
    }
  }
});
