# Shapes

Editor-drawn 2D shapes: a closed or open polyline with an optional filled
interior, drawn with the shape tool in the Action Bar and edited from the
properties panel.

The code is spread across several directories, so this file is the entry point:

| Where                             | What                                                                                                                                                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/aframe-components/`          | `shape.js` (the component and its schema), `shape-vertex.js`, `shapeFillRender.js`, `shape-fill-textures.js` (a fill's textures)                                                                                         |
| `src/tested/`                     | `shape-fill.js` (fill catalogues, UV frame, pattern geometry and tile raster), `paint-line.js` (road paint geometry)                                                                                                     |
| `src/editor/components/elements/` | `ShapeSidebar.jsx` (properties panel), `ShapeStyleSectionControls.jsx` (the Style section), `SurfaceSwatchOption.jsx`, `ShapeToolSection.jsx` (the Shape Tool settings), `ActionBar/ShapeDrawAction.jsx` (the draw tool) |
| `src/editor/lib/`                 | `shapeStyle.js`, `shapeToolPrefs.js`, `shapeEditRules.js`, `shapeDrawRules.js`, `shapeDrawMessages.js`, `shapeSnap.js`, `shapeMeasure.js`, `ShapeReadouts.js`, `ShapeVertexControls.js`, `convertToShapes.js`            |
| `src/editor/lib/commands/`        | `ShapeVertex{Insert,Move,Remove}Command.js`, `StreetConvertToShapesCommand.js`                                                                                                                                           |
| `test/`                           | `editor/shape*.test.js`, `editor/shapeFill*.test.js`, `editor/components/ShapeStyle*.test.jsx`, `components/shape-*.test.js`                                                                                             |
| `docs/`                           | `shape-vertex-editing.md` — how the on-canvas vertex handles, the measurement chips and the two buttons divide the work between them, and why                                                                            |

## Line appearance

`lineType` picks how the line is drawn (#2243):

- **`paint`** is flat road paint, the default for new shapes. Its geometry comes
  from `buildPaintLine` (`src/tested/paint-line.js`): one or two
  strips, each `lineWidth` metres wide, with mitred corners. `linePattern` names
  the strips left to right along the direction drawn (`solid-dashed` has the
  solid one on the left, so Reverse swaps them); `lineSpacing` is the clear
  distance between two. A dashed strip is cut into real `lineDash` lengths with
  `lineGap` between, so lengthening the line adds dashes and never stretches
  them.
- **`tube`** is the 3D pipe, for paths and annotations. Its `lineWidth` is the
  **radius**, so a tube is twice as wide as paint of the same width.

`lineOffset` moves the paint right of the vertices (negative: left), and
`lineDashStart` is where along the line a dash begins, so a line can carry on
another's rhythm. Both belong to one shape and are never sticky. Dashes are
measured along the vertices' path and then moved sideways with it, so parallel
lines keep their dashes side by side round a bend, as street stripes do; on the
outside of a bend an offset dash is therefore a little longer than `lineDash`.

The panel's **Line** picker offers `LINE_PRESETS`. A preset is only a pattern and
its dash lengths: picking one keeps color, width and spacing. It is not stored:
`linePresetOf` finds it from the values, and dashes that match none show as
Custom.

The schema default is `tube` while `DEFAULT_SHAPE_STYLE` says `paint`. That is
deliberate, and the only key where the two differ: a saved shape omits default
values, so every scene saved before paint existed has shapes with no `lineType`,
and they must stay tubes.

Paint is opaque and writes depth. It sits just above the fills
(`PAINT_LIFT_M`), so stripes drawn on a filled lot show on it. Where two painted
shapes cross, the later one in the scene graph is on top: a tiny depth bias per
shape (`setPaintRank`) keeps them from flickering. glTF cannot carry it, so
crossing lines may still shimmer in an exported file. Two helpers exist
because it is thin and flat: an invisible strip at least 0.3 m wide, covering
the gaps, takes the clicks; and the x-ray copy of the line shows only while the
shape is being drawn or is selected (`setLineOverlayVisible`), so paint never
shows through the cars on it. Like the fill, a painted line is level across and
follows its vertices, not the ground between them.

### Street stripes

Lane lines (`street-generated-striping`) are the same paint. The component saves
a style name, `striping`, and `src/tested/street-striping.js` says which
`LINE_PRESETS` line and which color each name is, its strips left to right from
-x to +x. Names are in saved scenes, so never rename or drop one
(`solid`, from old Streetmix imports, is read as `solid-stripe`). `color`,
`dash` and `gap` override the style's own and are empty or 0 otherwise; the
panel (`StripingControls.jsx`) writes them only when no name already says it
(`stripingFor`). `facing: 180` swaps the sides of a mixed line.

The mesh is the `paint-line` geometry (`paint-line-geometry.js`). On a straight
street it is measured from the +z end and is complete in its attribute, which
is all Convert to Shapes needs. On a curved street it follows the ring stations
of the surface below and is measured from the start of the path. A dash cycle
starts half a gap in, which is where the textures it replaced had their dashes.
`hatched` is not a line: it stays a texture across the whole segment.

**Duplicate as Shape** (`src/editor/lib/stripeToShape.js`), in a segment's
Striping section and on a selected stripe, copies a line into a drawn one, next
to the street in the scene graph, with its dashes in the same places. On a
straight street the copy has a vertex at each end. On a street that follows a
path its vertices and curve are the path's own and `lineOffset` puts the paint
beside them, because dashes are measured along the path: vertices on the line
itself would let them drift through every bend. **Convert to Shapes** makes the
same drawn lines, as children of their baked segment, and calls them
_Shape • Lane Line_. Both take their style from `paintLineShape`.

The old stripe textures stay in `assets.js`: streets converted to shapes before
this, and classic streets, still use them.

Worn paint is a planned follow-up, not part of #2243: paint is one flat color
now, and wear would come from a shader, a texture or both on the same geometry.

## Fill appearance

A closed shape's fill has two layers: the **material layer** (Solid color, or
a street-surface texture at the size a segment paints it) and the **pattern
layer** drawn over it (stripes, crosshatch, checkerboard, dots), each on or off
by its own opacity (the pattern layer also by Pattern None). Each layer is drawn
by its own THREE material (`fillLayerMaterials`), and `fillTextures` holds the
textures they show.

- **One mesh, two materials.** The cap is one mesh whose geometry has a draw
  group per painted layer, `[material, pattern]`, over the same triangles. One
  mesh has one `renderOrder`, one depth and one id, so nothing in the scene can
  sort between a shape's two layers: where shapes overlap, each shape's pattern
  paints straight after its own material, whatever the sort. Both materials are
  transparent and non-depth-writing at every opacity, so both stay in the
  transparent list.
- **Solid and translucent fills sit on either side of the splats.** At 100%
  material opacity the fill paints before the splats and a depth-only pass
  (`fillPassGroup`) makes it a surface; below that it paints after them, as a
  tint, which also covers splats in front of it (splats have no depth). Both
  paint before translucent map layers; while one is showing, a translucent fill
  is painted again where it lies above the map, masked by the stencil buffer.
  The rules are in `src/tested/transparent-layering.js` (#2219).
- **Draw groups are the per-layer switch.** An unpainted layer has no group,
  so it is neither drawn nor exported; `visible` is never used (the editor's
  pick list and the exporter's restore pass both key off it). With neither
  layer painted the material group stays, colour-write off, as the click
  target under select-inside, and the fill is marked editor-only so it does not
  export.
- **One UV set, in metres, in the shape's own frame.** Measured from the entity
  origin (the gizmo point, which no vertex edit moves), turned by `fillAngle`
  and slid by `fillOffsetAlong` / `fillOffsetAcross` after the turn. At Angle 0
  "along" runs toward -z, the direction a segment runs its texture along its
  length; a positive Angle turns the way a positive rotation does. Each layer's
  real-world size is its texture's `repeat`, which glTF carries as a scale-only
  `KHR_texture_transform`. Angle and Offset edits rewrite the UVs in place,
  with no rebuild. The frame and the pattern geometry are in
  `src/tested/shape-fill.js`.
- **Angle is set once**, by the draw tool, from the first side of the shape as
  drawn; no vertex edit or Reverse writes it. Angle and Offset are per shape and
  never sticky.
- **Layer textures are wanted when the shape is closed and that layer is
  painted**, re-checked on every property sync — not when the cap is built — so
  a shape created with a texture already set (a loaded scene, a sticky style, a
  duplicate, an undone delete) loads it, and the draw tool's open preview loads
  nothing. One per-shape object (`shape-fill-textures.js`) owns them through
  one transition function.
- **Surface textures load through the material system** (`loadTexture`), so
  the lazy-texture hook downloads them on first use and they share a source with
  segments; until one lands the material layer shows the image's placeholder
  colour multiplied by the tint, and keeps it if the load fails; an edit to the
  same shape does not retry a failed load, choosing the surface again does. A
  per-scene
  cache hands a loaded texture to a later shape at once, and tells shapes
  waiting on a load inside its callback, so a bound texture always belongs to a
  loaded surface.
- **Pattern tiles are drawn in code**, white with the coverage in alpha, so the
  pattern layer's colour (`fillPatternColor`) tints them; shared per scene for
  each exact pattern, spacing and width, and disposed on the last release. A
  changed tile replaces the shown one a frame later; the first is drawn at once,
  so a pattern is never drawn without its tile.

## Terrain flattening

A closed shape can flatten the Google 3D Tiles terrain under it: Add Component
offers **Flatten Terrain** (`geo-flatten`) once the shape is closed. The shape
publishes its ring (`getFlattenRing`, with `flattenRingVersion` bumped only
when the ring actually changes) and `geo-flatten` builds an invisible polygon
from it at the first ring point's height — the same interior the fill and the
area use, curve-styled rings included. An open or self-crossing shape
flattens nothing until it has an interior again. See
`docs/agent-context/streets-and-geospatial.md`.

## Grass

Add Component offers **Grass** (`street-generated-grass`) once the shape is
closed. Blades grow inside the same ring terrain flattening uses, upright, at
the first ring point's height. The field regrows when `flattenRingVersion`
changes: never during a vertex drag, and only once the outline has held still
for a moment. The AI `componentAdd` tool refuses grass on an open or
self-crossing shape, or one that encloses no area. The blade cap is shared with
every other host, so a very large shape grows sparser than its density setting.

## Measurements

The side lengths are editor chips (`ShapeReadouts`) that exist only while the
shape is selected, and only while the **Side lengths** preference is on (the
default). With it off, a side that can take a new vertex keeps that control as
a "+"-only chip, and the other sides show nothing. Angles show at the corners
beside the sides shown when the **Angles** preference is on (off by default),
and only on a straight-sided shape: a smooth or arc shape does not turn at its
control vertices, so it shows no angles.
The enclosed area is a label the `shape` component itself builds and
positions, so it tracks every re-derive, but it is shown only while the shape
is selected and the **Area** preference is on (the default): `ShapeSidebar`
calls `setAreaLabelVisible` with the preference on mount, and `false` on
unmount. The properties panel's Area and side rows do not depend on any of
these preferences.
Nothing measures an unselected shape, in the viewer or during play.

## Shape Tool settings

While the shape tool is active, the right panel shows a **Shape Tool** section
(`ShapeToolSection.jsx`): the three display preferences, an angle snap step
(off by default), whether the first side aligns to the axes (the scene's, or
the open group's when drawing into one; off by default), and whether picking
the tool opens the panel. All six are per-device editor preferences
(`shapeToolPrefs.js`): never in the scene and never on the undo stack. The
three display preferences also appear in a selected shape's Shape section, and
both places change the same value.

With snap on, the draw tool quantises the direction from the last vertex and
places the pointer's foot on that ray. A close is still armed by the pointer
over the first vertex: a mouse or a hovering pen arms it by hovering, and a
touch tap, or a pen tap with no hover, arms it on release within 24 px of the
first vertex, so once three vertices are placed such a tap that close closes
rather than placing a point. The last vertex then slides along its own side so
that both closing corners are snapped, or the close is refused with a reason.
The mechanics are in the `shapeSnap.js` header, and the rules every way of
finishing shares are in `shapeDrawRules.js`.

Escape finishes the shape on its key-up, but only when its first key-down
reached the tool with no text field focused, no shared `Modal` open and no menu
open: Escape that cancels a rename or closes such a modal or menu leaves the
drawing alone. Overlays outside the shared `Modal` (the asset and paywall
modals) are not detected. The editor's own Escape handling is described in
`docs/groups.md`.

## Vertex editing commands

Vertex editing adds three commands to the undo/redo family:
`shapevertexinsert` / `shapevertexremove` / `shapevertexmove`.

They exist rather than reusing `EntityRemoveCommand` / `EntityUpdateCommand`
because those steal selection, clone the entity on the reverse leg, and coalesce
consecutive updates into one undo step — none of which is wanted when the thing
being edited is one vertex of a still-selected shape. See each file's docblock
for the specifics.

The layer above them — the on-canvas handles, the measurement chips that double
as controls, and which module owns which gesture — is
`docs/shape-vertex-editing.md`.

## Sticky style

The **sticky style** is the appearance a newly drawn shape inherits: every key
of `SHAPE_STYLE_SPEC` in `src/editor/lib/shapeStyle.js` — the line's colour,
width, type, pattern, dashes and spacing and the fill's material, pattern, opacities, colours and sizes. The line's
offset and dash start and the fill's Angle and Offsets are deliberately not in it: each shape takes its Angle from
its own first side, and an Offset lines a pattern up with one shape's edge.

### The rule

**The drawing default follows the appearance of the shape you have selected,
whenever that appearance changes.** Restyle a shape's line or fill in the
properties panel, and the next shape you draw comes out looking like that one.

Properties of the rule, each of which is load-bearing somewhere:

- **One write site, one read site.** The write happens in the shape properties
  panel's `entityupdate` effect; the draw tool only reads. **Drawing a shape
  never changes the sticky style** — a shape drawn from the default does not
  re-persist that default.
- **It over-triggers, deliberately.** The write site is a listener on the global
  `Events` bus, filtered by `detail.entity === entity` and
  `detail.component === 'shape'` — and then by a third filter in the seed
  function, which rejects a _named_ non-appearance property (`closed`,
  `selectInside`, `updateEvent`). So a single-property edit only ever reseats the
  default when the property named is one of the sticky keys. What gets through
  unconditionally is a **whole-component write**: one whose `property` is absent
  or empty (`EntityUpdateCommand` sets `this.property = payload.property ?? ''`,
  and its LLM tool schema lists only `entityId` and `component` as required).
  That is accepted whether or not any appearance key actually moved. So the
  writer is not really "the properties panel" — it is _any emitter_ that writes
  the selected shape's `shape` component as a whole, e.g. an AI chat edit
  dispatched with no `property` at all. Such a write reseats the default to the
  shape's current appearance. That
  is accepted rather than fixed: the reseat is to the values the selected shape
  already has and the user can see, so the worst case is a no-op or a default
  the user would have got by editing that shape anyway.
- **Read once per draw-tool activation.** The draw tool reads the style when it
  activates and holds that value for the whole drawing gesture, so the preview
  and the committed shape cannot disagree — even if the style changes mid-draw.
- **The snapshot is of the whole shape, not the edit.** Changing one property
  captures them all, read back off the entity after the update rather than from
  the event payload. So restyling a yellow-lined shape's fill makes the next
  shape yellow-lined too, even if the stored style was red. `shapeStyle.js`
  reads `entity.getAttribute('shape')` for exactly this reason; simplifying it
  to `detail.value` would silently change the rule.
- **It is a snapshot, not a live link, and it is scoped to selection.** The
  default is captured at the moment of the change and then frozen. Undo and redo
  therefore move it only while the changed shape is still selected — which also
  means the default can end up holding a value nothing on screen still has
  (restyle a shape, deselect it, then undo). That is deliberate: the wider rule,
  where any appearance change anywhere reseats the default, would let an undo of
  a six-steps-old edit change the drawing default with no visible cue at all.

There is no undo of the sticky style itself. It is a preference, not scene
state, and sits outside the undo history — the same class as the units
preference.

There is no swatch showing the current default. The way back to plain is the
Style section's **Reset to default** button: it writes every appearance
property that differs from `DEFAULT_SHAPE_STYLE` to the selected shape in one
undo step, and that write reseats the sticky style through the usual path, so
the next shape is drawn plain too. Angle and Offsets are not appearance and
are left alone. The same route works for any style, including an invisible one:
select a shape (a newly drawn one arrives selected) and reset it.

### Validation, in one rule

Both the stored value and every live write go through `normaliseShapeStyle`,
which applies the same rule to each key independently — never all-or-nothing,
which is what makes it the migration as well as the validator:

1. **Missing** → that key's default.
2. **Not a usable value of its type** → that key's default. Usable is judged
   _before_ coercion: a colour must be a non-empty string; a number must be an
   actual finite number, or a string that is non-empty after trimming and maps
   to a finite value.
3. **Coercion**, including `int` rounding.
4. **Out of the schema's range** → clamped to it.

Step 2's ordering matters: `Number(null)`, `Number('')`, `Number([])`,
`Number(false)` and `Number(' ')` are all `0`, so a coerce-then-check-finite
version would quietly turn wrong-type stored values into a zero line width and a
zero fill opacity — an invisible shape.

Colours accept any non-empty string rather than hex specifically. The colour
field commits whatever is typed into it verbatim and A-Frame stores it as given,
so `red` and `rgb(1,2,3)` are real live values; a hex test would reject a user's
own working colour and reset it on the next reload.

**Zero is a real value for the opacities and is remembered; a length is
floored instead.** A zero material or pattern opacity is that layer off and is
remembered as such. A zero line width is an outline-off, i.e. a fill-only shape,
and stays that way on the shape itself — but the remembered default is floored
at 0.05 m. Zero is a legal width and a useless default: a shape drawn with it
shows nothing at all until its third vertex closes the ring and the fill
appears, which reads as a broken tool rather than a style. Turning the fill off
as well is still reachable and still named by the tips block in the shape panel.
A pattern's spacing and width are floored the same way, at their schema
minimums.

Cold start — nothing persisted, nothing restyled — is the `shape` component's
own schema defaults, except that the line is road paint (see Line appearance). `DEFAULT_SHAPE_STYLE` mirrors those schema literals rather than reading
them, so that an A-Frame schema still carries a literal default; a test in the
components suite compares the two and fails if either moves.

### Scope: per browser, and it reaches the export

The value is persisted in `localStorage`, so it is **per browser profile, not
per scene**. A style set while editing one project applies to the first shape
drawn in another, and does not follow the user to a second machine. Note this is
the first `localStorage` preference here that changes content authored into a
document rather than app chrome — two collaborators on one scene will draw
differently-styled shapes.

A sticky fill also changes what gets **exported**, not just what is displayed:
an unpainted layer is absent from the file, and the shape component marks a
fill with neither layer painted as inspector-owned, which the exporter omits.
So a sticky 0% material with a sticky pattern exports the pattern alone, and
only both layers off makes subsequently drawn shapes export with outlines and no
interior faces. That follows a shape's _current_ opacities, so turning both
layers of an already-drawn shape off removes its interior from the file too.

### Why the value is not in the zustand store

`shapeStyle.js` owns the value outright — a module-level current value, a lazy
first read from `localStorage`, a best-effort write.

The read/write pair lives in a lib module for the same reason
`i18n/config.js`'s `resolveInitialLocale` / `persistLocale` do — storage I/O
belongs there — minus the store half, because nothing subscribes to this value.
Its only reader calls it imperatively when the draw tool activates. Putting it
in the store would re-render every selector-less `useStore()` component once per
animation frame during a fill-opacity drag, in exchange for reactivity no one
uses. `aframe-components/play/best-times.js` is the same shape.

The read is lazy and then **cached for the session**. That is not only a
startup-ordering convenience: it is why the feature keeps working for a whole
session when storage is unavailable or throwing. The first read fails safely
into defaults and later writes still update the in-memory value, so the
preference degrades to "does not survive a reload" rather than to "does
nothing". The cost is that an external edit to the stored value does not take
effect until a reload.

The Shape Tool settings are the inverse case, and do live in the store
(`shapeToolSettings`, persisted by `shapeToolPrefs.js`): several views subscribe
to them — the tool section, a selected shape's panel and the draw tool — and
they change only on a click.
