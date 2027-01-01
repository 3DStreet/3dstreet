# Editor (React)

[Back to the codebase guide](../../CLAUDE.md). Source paths start at the
repository root; bare filenames name modules within this subsystem.

**Architecture:** `AFRAME.INSPECTOR` global wraps A-Frame scene, uses Events.js + command pattern

**Key Components:** MainWrapper (auth/modals) → SceneGraph (left) + PropertiesPanel (right) + Viewport (3D canvas)

**Side panels:** each shows and hides on its own (`leftPanelVisible`,
`rightPanelVisible`; `SidePanelToggle` in each header; `[`, `]`, and `` ` `` for
both). Hidden, a panel keeps its header in the same place, menus and title
included: hiding is only layout. An action whose point is to
show something in the right panel calls `openRightPanelTab(tab)`, which opens
the panel; `setRightPanelTab` only picks the tab and may act on a hidden panel.
Clicking a layer or World row that is already selected turns the Console to
Properties (`scenegraph/clickAgain.js`); a double-click counts as one click.
**Narrow windows (#2338):** a phone (below 768px) starts with no panel open and
opens one at a time over the whole window (`startPanelLayout`,
`src/editor/lib/panelLayout.js`, a store subscription, so any way of opening a panel
is covered). From 768px to 1099px only the left panel is open at load, but the user
may open both; they then go over the docks (`--panel-z` in `Main.module.scss`). Below 1280px the docks sit between the open panels
(`--left-panel`, `--right-panel` in `Main.module.scss`); the compass moves above
the action bar when it has no room beside it (`place` in `Main.jsx`).

**State:** `src/store.js` (Zustand) - scene metadata, modal state, save state, preferences

**Commands:** `src/editor/lib/commands/` - undo/redo pattern (AddEntity, SetComponent, EntityReparent, etc.)

**Who gets the editor (#2196).** An open editor means the user can edit the scene;
anyone who can't is in the viewer. So editing controls don't check for it. The
one exception is the moment the editor waits for a team scene's edit lock:
`Inspector.execute`, undo and redo refuse then. Read
[view-only.md](../view-only.md).

**`Inspector.execute` can now refuse.** It returns the `TRANSFORM_REFUSED`
symbol (`src/editor/lib/transformGuard.js`) instead of running a command that
would violate a transform-capability marker on the target entity or the
hierarchy rules — test for the symbol, not for a falsy return, since the
success path returns `undefined`. The markers are `data-transform-no-scale`,
`data-transform-yaw-only` and `data-transform-no-reparent`; at the command
layer an entity opts in by carrying the attribute, or by being a kind that
declares them (`src/tested/transform-kinds.js`: a user group by its class;
managed streets, managed intersections and shapes by their component). The
stock gizmo reads the attributes only, which each kind's component sets in its
init. Removing a marker attribute from such an item changes nothing the guard
decides; removing the `user-group` class from a group with members is refused. A command that makes an item a
constrained kind (a class that makes a group, or adding or updating a kind's
component), and a mixin write or a scale or rotation removal that would let a
mixin take one outside its limits, rewrites itself to bring the item within
them (`routeKindLimits`); a direct scale or tilt write is refused instead.
The hierarchy rules refuse a move to another parent that `canReparent`
(`src/editor/lib/groups/groupModel.js`) rejects or
that could not keep the item's world pose, and a create or paste whose
`requireParent` parent can no longer take the item. The markers are **not**
the same thing as the far more common `data-no-transform`, which is a UI gate
only (it hides the properties-panel transform rows and the gizmo) and is
enforced nowhere at the command layer (a locked item or plan layer is:
`isTransformLocked`, [plan layers](../plan-layers.md)). Every command through
`Inspector.execute` is judged, but not a direct `setAttribute` from scene load
or component code (scene load, paste and create bring every item within its
kind's limits first; a load that changed anything logs one `[scene-load]`
warning).

`Inspector.execute` is `resolveCommand` (`src/editor/lib/resolveCommand.js`:
`routeCloneEdit`, then `routeKindLimits`, then the command lookup and the
guard) followed by the refusal notice or History. A test harness that stands
in for `execute` calls `resolveCommand`, so it runs the same routing and
guard. A tool call runs its command inside `withCommandOutcome`, which
records the first command's refusal reason or levelling for the tool result;
the command must run synchronously inside it.

The stock rotate gizmo ("Advanced rotate") shows all three
rings, since yaw-only rotation is the easy gizmo's job; on a
`data-transform-yaw-only` entity it offers its Y ring alone
(`applyStockGizmoAxes` in `src/editor/lib/viewport.js`), so it never starts a
drag the guard would refuse.

**Per-object detach (#2011):** a generated clone (clones/stencil/pedestrians)
carries no `data-no-transform`; it is an editable object whose first edit
detaches it. `Inspector.execute` runs `routeCloneEdit` before building a
command: `entityupdate` on a clone becomes `detachclone` carrying the edit
(pose, mixin or component), `entityremove` becomes a hole-only detach,
`entityclone` a plain copy, and a `multi` batch is unwrapped member by member
with every member aimed at one clone folded into a single `detachclone`
(`MultiCommand` builds its members directly, not through `Inspector.execute`,
so an un-unwrapped batch bypasses the rule: any new command-layer rule keyed
on `entityupdate` must unwrap `multi` too, as `refuseGuardedTransform` does).
`detachclone` appends the clone's `"x z"` placement key to the generator's
`skip` (a hole; forgotten if the layout stops landing there) and creates the
plain `Detached Model` entity, as one undo entry composed from `entityupdate`
and `entitycreate`. The easy gizmo commits its drag as one `multi` and is
routed like any door; the stock TransformControls gizmo defers its commit to
`mouseUp` and calls `detachclone` itself; the clone sidebar header
(`CloneSidebarHeader.jsx`) has a Detach pill; the AI chat has the
`detachClone` tool (addresses a clone by segment + generator + slot, since
clones have no id and are not in the scene state). Predicate, router and
payload builders live in `src/editor/lib/detachClone.js`; doc is
[docs/per-object-detach.md](../per-object-detach.md). **Detach all (#2036)**
is the per-generator rung: `detachallclones` (`DetachAllClonesCommand`,
payload `{ entity: segmentEl, component }`) creates one plain `Detached
Model` entity per live clone of a generator (`entitycreate` with the
`noSelectEntity` option) and removes the generator (`componentremove`) as one
undo entry, selection landing on the segment (or, from a clone's panel, on
that clone's plain replacement via the payload's `focus`); doors are the Detach all pill
in the generator header (`StreetSegmentComponent.jsx`), the clone header, and
the `detachAllClones` AI tool.

**Shapes:** editor-drawn 2D polylines with an optional filled interior. The code
spans several directories; [docs/shapes.md](../shapes.md) is the entry point and carries the
file map, the fill's layers, the vertex-editing commands and the sticky-style
rule.

**Custom shaders in the viewport:** the scene renders with a logarithmic
depth buffer (`index.html`), so any raw `ShaderMaterial` drawn into it (the
`InfiniteGridHelper` grid in `src/editor/lib/`, the ghost boxes in
`src/aframe-components/model-placeholder.js`) must include three's `<common>`
and `logdepthbuf` pars/vertex/fragment chunks. Without them its depth is on a
different scale from every built-in material and it occludes, or is occluded
by, real geometry at random (#1988, #2009).

**User groups:** entities with the `user-group` class, which users make, open
for editing (`inspector.groupScope`) and move items into. Which parent an item
may take is decided only by `canReparent` in `src/editor/lib/groups/groupModel.js`;
per-frame work that must see final transforms registers in the editor frame
window (`src/editor/lib/editorFrame.js`). Doc is [docs/groups.md](../groups.md).

**Touch navigation:** the A-Frame cursor cancels canvas touches, so no mouse
events follow a finger. `src/editor/lib/nav-experimental/touchGestureController.js`
drives the camera from pointer events (one finger = left drag, pinch = zoom, two
fingers = orbit). Canvas code that acts on a release must ignore it when
`inspector.controls.touchPress === 'gesture'`: a pan or pinch can end where it
began.

**Street gizmos:** always-on viewport handles for managed streets (endpoint
nodes that rewrite position/rotation/length, segment width bars), additive to
the standard TransformControls gizmo. Code in `src/editor/lib/gizmos/`; doc is
[docs/street-gizmos.md](../street-gizmos.md).

**AI tool surface (WebMCP primary, MCP relay fallback):** one registry (`src/editor/lib/commands/registry.js`) feeds three consumers: the in-editor Gemini chat (as an agent it uses the full WebMCP tool set and executor, see [docs/console-agent.md](../console-agent.md); one-shot, `?agent=off`, only the registry), WebMCP (`src/editor/lib/mcp/useWebMCP.js` registers the same tools with `document.modelContext` so a browser-embedded agent — Chrome 149+ origin trial / ChatGPT desktop browser — calls them in-process, no relay; this is the primary agent interface), and the MCP relay (fallback for clients without WebMCP such as Claude Desktop/Code: tab = MCP server, external `3dstreet-mcp` npm relay bridges stdio↔localhost WS; design in #1582; retire once those clients read WebMCP natively). Shared executor `callToolAsMCPContent` in `src/editor/lib/mcp/dispatch.js`; it returns the toasts a call raised (`editorNotices`, from the notify component's `street-notify` event) and, on mutations, the scene's cloud persistence state (`src/editor/lib/scenePersistence.js`, fed by History and `saveScene`: unsaved / pending / saving / confirmed / failed) (#2224). Map readiness for agents (coordinate frame, elevation, tiles, flattening, camera-invalidated visual readiness) is `src/editor/lib/geo/mapReadiness.js`. Deterministic camera poses and diagnostic captures (`getCameraPose` / `setCameraPose` / `captureView`: explicit target, bearing, pitch, distance, true orthographic width; composite / design / map passes from one frozen camera, never moving the viewport or persisting visibility) are `src/editor/lib/geo/cameraPose.js` and `diagnosticCapture.js` (#2226). AI renders (#2231): agents propose a render (`requestRender`, `src/editor/lib/mcp/renderTools.js`) and the user approves the exact image, model, resolution, prompt and cost in `AIRenderRequestModal`; the submit is the Screenshot modal's (`src/editor/lib/aiRender/submitImageRender.js`), with a request id per attempt so a retry is never charged twice. Batches (#2267): `requestRenderBatch`, or selecting shots in the Story tab and choosing Render…, makes one request per shot with one review (`AIRenderBatchModal`) and one approval; approved renders show in the non-blocking `AIRenderProgress` tray at the bottom of the left panel, never in a modal. Entity ids and batches (#2235): `entityCreate` / `entityUpdate` return structured results (id, parent, poses) via a command's `static llmResult`; `entityCreateBatch` / `entityUpdateBatch` / `getEntities` (`src/editor/lib/commands/entityBatchTools.js`, poses in `entityPose.js`) never read or change the selection, default to world coordinates, validate every item through `resolveCommand` and run as one `multi`. Entry point: [docs/webmcp.md](../webmcp.md).

**Console session (#2281):** opening the viewer (View, Play) unmounts the right
panel, so what the Console must keep (chat, tool-call feed, read-only toggle)
lives in `src/editor/lib/consoleSession.js`, not in component state. The command
pills are matched to the undo and redo stacks on every mount. A scene load clears the pills and chat, even with the panel unmounted.

**Panels loaded after the first render (#2314):** the Properties panel, the
Console and the Assets panel are `lazyPart`s
(`src/editor/components/lazyPart.jsx`); see
[docs/bundle-size.md](../bundle-size.md).

**Modals loaded on first open (#2293):** a click must show something at once.
Heavy modals (Open, Screenshot & Render) load through `LoadOnOpen`
(`src/editor/components/modals/LoadOnOpen/`) with a skeleton: the same window
with sheens for content, never a `null` fallback. Heavy main-thread work on
opening (the capture, a save) goes through `afterNextPaint`
(`src/editor/lib/afterNextPaint.js`), since React flushes a click's effects
before the paint. The Screenshot modal takes its own capture; openers only call
`setModal('screenshot')`. Anything else loaded
when it opens uses `lazyOrReload` (same folder), never bare `React.lazy`: chunk
names are the same in every build, so a tab left open across a deploy fails to
load them, and an uncaught failure replaces the whole editor with the
ErrorBoundary.

**Properties panel & scene graph UI (#1979–#1982):** every entity panel shares
one compact footer (`PanelFooter.jsx`: Add Component select + Advanced pill;
the raw component list in `AdvancedComponents.jsx` always opens with a
data-damage warning). Transform (position/rotation/scale) is a named
collapsible section like geometry/material; named sections persist their
collapsed state per device via `src/editor/lib/panelPrefs.js` (localStorage,
shared across entities; shift-click a header to apply to all sections in
view). The position label toggles to a read-only GeoLoc readout on geospatial
scenes (pref also in panelPrefs). Scene graph rows: expand arrow left of the
name, and a right-justified overlay bar carries passive role badges plus the
hover-revealed visibility eye (slashed eye stays visible when hidden).

**Real-world sizing (#2205):** lengths are metres in data and commands; the
panel converts to the `unitsPreference` (per device) through `LengthPropertyRow`
and `src/editor/lib/lengthUnits.js` (`parseLength` reads `13'6"`, `10m`). A new
length field goes through these, never a bare `NumberWidget`. The geometry
section shows lengths with the entity's scale applied (`lengthScale` in
`src/editor/lib/realSize.js`; add a new primitive to its table), while Advanced
shows raw values. `base-anchor` (`src/aframe-components/base-anchor.js`) puts a
primitive's origin at its base by offsetting the mesh inside the entity, so code
that places things on a primitive must read the mesh's position, not assume the
geometry is centered on the entity; toggle it with `setBaseAnchor`, which keeps
the object where it is drawn. Models are sized by `ModelSizeSection` (scale and
position as one undo step; a drag's repeats merge through the `mergeKey` that
`MultiCommand` reads).

**Layer Reordering:** Drag-and-drop reordering of layers in the SceneGraph, within a parent and between the top level and user groups; where groups end, the pointer's x picks the level (`docs/groups.md`). Uses `EntityReparentCommand` which serializes via `STREET.utils.getElementData()` and recreates via `STREET.utils.createEntityFromObj()` — the same proven save/load code path.
