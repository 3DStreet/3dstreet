# AI agent integration: WebMCP (primary) + MCP relay (fallback)

3DStreet's editor exposes its AI tool surface over two transports that share
one implementation. **WebMCP is the primary interface**; the WebSocket relay is
kept only for clients that cannot use WebMCP.

1. **WebMCP** (primary, this doc): the page registers its tools directly with
   the _browser_ via [`document.modelContext`](https://github.com/webmachinelearning/webmcp),
   and an agent driving that browser (ChatGPT's desktop browser, Chrome 149+
   with the origin trial or flag, Gemini in Chrome) calls them in-process.
   **ChatGPT's desktop browser is the reference host** we test against and
   recommend to users; other WebMCP hosts are supported best-effort. No
   relay, no pairing, no port, nothing to install — the agent operates the
   user's own signed-in tab. **If your agent runs inside a browser, just open
   3dstreet.app.**
2. **MCP relay** (fallback, [#1582](https://github.com/3DStreet/3dstreet/issues/1582)):
   for MCP clients that have no browser of their own or don't read
   `document.modelContext` — Claude Desktop, Claude Code, Cursor, headless
   scripts. The browser tab is the MCP server; the external
   [`3dstreet-mcp`](https://github.com/3DStreet/3dstreet-mcp) npm relay bridges
   a stdio MCP client to the tab over `ws://127.0.0.1:51735`. Same tools,
   same executor, same read-only gate; the only difference is the hop.

Retirement trigger for the relay: when Claude Desktop / Claude in Chrome (or
whichever out-of-browser clients we care about) read WebMCP tools natively,
delete `useMCPClient.js`, the `#mcp` pairing UI, and deprecate the npm package.
Until then it is a thin pipe over the shared registry and costs little.

## How it works

```
                         ┌── ws://127.0.0.1:51735 ── 3dstreet-mcp relay ── Claude (stdio MCP)
registry.js ─ dispatch.js┤
 (every tool)            └── document.modelContext ── browser-embedded agent (WebMCP)
```

- `src/editor/lib/commands/registry.js` — single source of truth for tool
  definitions (`{name, description, inputSchema}`) and execution
  (`dispatchToolCall` → `INSPECTOR.execute`, so every mutation lands in undo
  history).
- `src/editor/lib/mcp/dispatch.js` — `callToolAsMCPContent()` executes one
  tool and wraps the result as an MCP `content` array (including the
  `takeSnapshot` image content block). Shared verbatim by both transports,
  including the read-only gate.
- `src/editor/lib/mcp/useWebMCP.js` — the WebMCP hook. Feature-detects
  `document.modelContext` (with the deprecated `navigator.modelContext`
  alias), registers every tool from `listMCPTools()` (registry commands +
  MCP read tools), and funnels each `execute()` through
  `callToolAsMCPContent`. Tool calls append to the same transcript UI the
  relay uses, so the chat panel shows the agent working
  (`webmcp · managedStreetCreate`, …).
- `src/editor/components/scenegraph/AIChatPanel.jsx` — mounts the hook (the
  panel stays mounted across right-panel tab switches, so registration
  persists), renders the **WebMCP active (N tools)** status bar whenever the
  browser exposes the API, and shares the **Read-only** toggle between both
  transports.

Registration follows the
[WebMCP Community Group draft](https://webmachinelearning.github.io/webmcp/)
(read at its 2026-12-10 revision):

- Per-tool
  `document.modelContext.registerTool({ name, description, inputSchema, annotations, execute }, { signal })`.
  Aborting the signal is the spec's only way to unregister; `unregisterTool`
  was dropped from the spec and is called only where a host still has it.
  Each tool registers independently, so one rejected tool does not take the
  rest down; the status bar counts the ones that registered.
- **Annotations** (`getWebMCPAnnotations` in `dispatch.js`):
  `readOnlyHint` is true exactly when the read-only gate would allow the
  tool, so the two can never disagree. `consequentialHint` marks
  `saveScene` (writes to the user's cloud account) and `loadScene` (discards
  unsaved edits); tools opt in with `consequential: true`. Hosts can use
  these to skip confirmation for safe calls and confirm risky ones. They are
  WebMCP-only; the relay's MCP `tools/list` is unchanged.
- Tool names are checked against the spec's `[A-Za-z0-9_.-]{1,128}`; an
  invalid name is skipped with a console warning.
- `toolcancel` events (the host cancelled an in-flight call) mark the
  transcript entry "Cancelled by the browser agent".
- Legacy fallbacks, kept because hosts other than current Chrome may still
  implement the older surface: the `navigator.modelContext` getter (Chrome
  before 150) and bulk `provideContext({ tools })`. Neither is in the spec.

Tool handler failures return
`{ content: [{type:'text', text}], isError: true }` rather than throwing, so
the agent can read the error and self-correct.

## Trying it

WebMCP is **not in production browsers.** As of December 2026 it is a
Community Group draft and a Chrome origin trial (from Chrome 149) with no
announced ship date. No Edge, Safari or Firefox support has been announced,
and Chrome does not expose WebMCP tools to agents in a headless browser
(automated runs use the relay). ChatGPT's desktop browser implements it
itself, independent of our origin-trial tokens.

**Our tokens expire 2027-03-29** (renewed 2026-12-13; the first pair lapsed
silently on 2026-11-17 and WebMCP disappeared from stock Chrome until the
renewal). Renew in the origin-trials console before then.

- **`3dstreet.app` or `dev-3dstreet.web.app` (+ subdomains) in stock Chrome
  149+:** works with no flag — `index.html` script-injects our
  [origin-trial tokens](https://developer.chrome.com/origintrials/#/view_trial/4163014905550602241),
  one per origin (registered third-party + match-subdomains; tokens are public
  by design, and must be injected via script rather than a static meta tag per
  the
  [third-party token docs](https://developer.chrome.com/docs/web-platform/third-party-origin-trials)).
  When the trial expires or a token needs rotating, update the list in
  `index.html`. To check a token's expiry, base64-decode it: the JSON
  payload at the end has `expiry` in Unix seconds.
- **Any other origin (e.g. localhost dev) in Chrome 149+:** enable
  `chrome://flags/#enable-webmcp-testing` and restart — the tokens are
  origin-bound. The Console tab's status bar shows **WebMCP active
  (N tools)**. Use a WebMCP-capable agent or extension (e.g. Chrome's
  WebMCP DevTools tooling) to list and call tools.
- **ChatGPT desktop browser:** open the editor and ask the agent to, e.g.,
  "make a street with two drive lanes, bike lanes and sidewalks, then take a
  snapshot."
- Everyone else: no `modelContext` global → the hook is a no-op and no
  WebMCP UI appears.

`/mcp` in the chat console prints setup help for both transports.

## Geospatial alignment tools

An agent aligning a generated street with the real road under the Google 3D
Tiles layer needs a machine-readable link between scene units and the map,
and a camera view it can trust. Three additions cover that (all in the MCP
read-tool list, so they work under the read-only gate):

- **`getGeoContext`** (`src/editor/lib/geo/geoFrame.js`) — the scene origin's
  lat/lon, the compass bearing of the scene +X/+Z axes, the camera pose, and
  optionally one entity converted to lat/lon + heading (managed streets also
  get both centerline endpoints) and/or a lat/lon converted to a scene world
  position. Conversions go through the live `google-maps-aerial`
  `TilesRenderer` (WGS84 `ellipsoid` + `tiles.group.matrixWorld`), the same
  transform terrain flattening uses, so results match where tiles render.
  Throws a `GeoFrameError` with a `reason` (`no-location`, `not-google3d`,
  `not-activated`, `no-tiles`, `tiles-loading`) rather than guessing.
- **`orientPlanView`** (`src/editor/lib/geo/cameraState.js`) — drives the
  editor camera to top-down + north-up by calling the exact compass-body
  action a user clicks (`controls.handleCompassBodyClick`, staged, tweened)
  and judging "done" with the compass widget's own predicates
  (`cameraTiltDegrees`, `needleScreenAngle`, shared tolerances). Perspective
  camera, whole-scene framing; unavailable under an orthographic camera.
- **`takeSnapshot` `type: "plan"`** runs `orientPlanView` first, then pulls
  the camera straight up by `zoomOut` (default 2 in geo scenes, 1 otherwise;
  the compass fit alone frames the scene bounds with a 30% margin and crops
  the real roads the agent needs for alignment). The zoom goes through the
  controls' own `focusCameraState` glide so the navigation sensor treats the
  pose as legit. `metadata.groundExtent` reports the visible metres across
  the viewport. Every
  snapshot now also returns `metadata.camera` (tilt, `isTopDown`,
  `isNorthUp`, `screenUpBearingDeg`, lat/lon) as a text content block so a
  picture is never the only evidence. `focusCamera`'s description warns that
  it reframes and is not an orientation reference.

**Segment presets and the catalog.** `managedStreetCreate` /
`managedStreetUpdate` apply the same `STREET.types` preset the sidebar applies
when a user picks a segment type (surface, color, elevation, default
direction, stencils, clones, pedestrians) to every field the model omits
(`src/editor/lib/commands/segmentPresets.js`), and report `presetsApplied`.
`listSegmentPresets` shows the table. `listMixins` tags every id with the
generator that accepts it (`clones` for 3D models, `stencil` for painted
markings) and appends the stencil ids that are not catalog mixins, and the
`generated` schema copy says which system is for what — the agent no longer
guesses `bus` as a stencil. `managedStreetCreate` also waits for the street
to settle (segments mounted, generated children stable, bounded at ~4 s) and
returns a `readBack` with per-segment generators and placed-model counts.
`getGeoContext` reports `crossSection` edge bearings (segments[0] at the
local -X edge; boundary `side: left` = inbound side, `right` = outbound,
right-hand-drive convention).

`managedStreetCreate` / `managedStreetUpdate` validate segment `type`,
`surface`, `direction`, boundary `variant`/`side`, stencil names and clone
model ids against the live component schemas
(`src/editor/lib/commands/managedStreetValidation.js`) and throw listing the
valid values, so "created" means the content can actually render. Create
also passes boundary `variant`/`side` through (previously dropped) and
returns `{ entityId, segmentCount, width, warnings? }`.

## Geospatial guidance (round 3)

Third ChatGPT-desktop test: the agent inferred `sp-mixeduse` boundaries from
"street scene" and put them over the real Google 3D Tiles buildings, then
verified with street-level and "three angles" snapshots instead of the plan
view. Asked why, it pointed at the tool copy: it explained how to add
buildings and never said a lat/lon context makes them undesirable. Fixes are
guidance and defaults, not enforcement (a user simply doesn't add buildings
in a geo design; the agent should behave the same way):

- **Tool copy leads with the geo rule.** `managedStreetCreate`'s first
  sentences say that with geographic context the tiles supply the
  surroundings, do not add boundaries/buildings unless the user asks for
  synthetic surroundings, and the cross-section normally starts and ends
  with sidewalks. `type: "boundary"` and `variant` are labelled synthetic
  land use for non-geo scenes.
- **Plan view is the verification view.** `takeSnapshot` defaults to
  `type: "plan"` in geospatial scenes (`metadata.typeDefaulted: true` says
  so) and its description demotes `birdseye` / `straightOn` / `closeup` to
  presentation shots. Every mutating street tool result in a geo scene ends
  with a `nextStep` nudge to take a plan snapshot before reporting done.
- **No human help card in an agent-driven console.** The auto-seeded `/help`
  card (example prompts, model id) is skipped while WebMCP is present or the
  relay is paired, and removed if the relay pairs after it was seeded.
  Typing `/help` still shows it. The "3 snapshots from different angles"
  example is now a plan snapshot.

## Snapshot encoding

`takeSnapshot` returns a JPEG downscaled to at most 1280 px wide (quality
0.85, `SNAPSHOT_MAX_WIDTH` / `SNAPSHOT_JPEG_QUALITY` in
`nonCommandTools.js`) instead of the full-resolution PNG: a round-3 snapshot
was ~2.5 MB / 3.4 M base64 characters, heavy on tokens and past some hosts'
content-block limits. `metadata.image` reports the encoded size. Whether a
host lets downstream tools (e.g. an image editor) reuse an MCP image block
is the host's concern — ChatGPT's did not, and a URL or asset id from our
side would not change that; a fetchable link for the human is a possible
follow-up (upload via the snapshot gallery once the scene is saved).

## Persistence: saveScene / loadScene

Nothing on the tool surface could save, so agent-built scenes vanished on
reload. `src/editor/lib/mcp/sceneTools.js` adds two MCP-only tools (flagged
`mutating: true`, so the read-only gate blocks them; `undo`/`redo` now carry
the same flag):

- **`saveScene`** (optional `title`) runs the toolbar's save path
  (`saveSceneWithScreenshot`) and returns `sceneId` + `sceneUrl`
  (`…#/scenes/<id>`). After the first save the editor's own autosave persists
  every later edit by the author, so one call per new scene is enough.
  Signed out, it opens the sign-in modal and errors with instructions — the
  human signs in, the agent retries. On someone else's scene it saves a copy.
- **`loadScene`** (`sceneId` or a URL containing one) fetches
  `/scenes/<id>.json` like the hash loader and rebuilds the scene in-tab
  (no page reload, so the WebMCP registration survives). This is the v1
  "resume my scene" path: the agent remembers the id across its own
  sessions and reopens it on request.
- **Build version.** `getSessionInfo.build` is the bundle's
  `package.json` version + git sha (webpack `VERSION` define). Round 3 was
  run against a stale `3dstreet.app` deploy; the agent could not tell.
- **Nudge.** Every mutating tool result (except save/load/undo/redo and
  snapshots) gets a `persistence:` line and, while edits are not being
  persisted (no cloud scene, signed out, someone else's scene, a team scene
  without the lock), a trailing `nextStep:` line. `getSessionInfo` reports
  `saved`, `isAuthor` (can save in place, by `sceneSaveMode`), `sceneUrl`
  and `persistence`; see "Persistence, notices and map readiness" below.

Open question for a later round: reopening the last scene automatically on
a bare URL (localStorage last-scene toast). Hash vs path in the URL makes no
difference to a browser agent — the gap is whether its platform remembers
the URL between chats.

## Shapes from coordinates (#2212)

An agent translating GIS or CAD geometry (a KML, GeoJSON, survey points) into
a scene parses the file itself; these tools let it build the result out of
native shapes and groups. Code: `src/editor/lib/commands/shapeCreateTool.js`
(create, and the input format the others share), `shapeTools.js` (read,
update, presets), `groupTools.js`, `oneUndoStep.js`. Tests:
`test/editor/lib/shapeCreateTool.test.js`, `shapeGroupTools.test.js`.

| Tool                          | What it does                                                       |
| ----------------------------- | ------------------------------------------------------------------ |
| `shapeCreate`                 | One shape from coordinates.                                        |
| `shapeCreateBatch`            | Many shapes, shared defaults, one undo step.                       |
| `shapeUpdate`                 | Style, name, closed and/or the whole vertex array, in place.       |
| `getShape`                    | A shape's vertices, style, measurements, group; reusable as input. |
| `listShapePresets`            | Materials, patterns, style properties, ranges, defaults, limits.   |
| `groupCreate` / `groupUpdate` | A named user group; rename, show or hide.                          |
| `groupAddEntities`            | Move entities into a group, keeping their world pose.              |
| `listGroups`                  | The group tree with ids and entity counts.                         |

`getShape`, `listShapePresets` and `listGroups` are read tools (allowed
under the read-only gate); the rest change the scene, each call one undo step.

**What a created shape is.** The entity the Shape Tool commits
(`ShapeDrawAction`'s `commitShape`): a `shape` with one `shape-vertex` child
per vertex in input order, positioned relative to their centroid, re-posed
under the top level (or `parentId`'s group) by `placeDefinition`, created by
`entitycreate`. So it selects, styles, vertex-edits, saves and reloads like a
drawn one. A batch is one `multi` of `entitycreate`s: nothing is selected per
shape, the last is selected once.

**Coordinates.**

- `coordinateSystem: "local"` (default): `[x, y, z]` in scene metres.
- `"wgs84"`: `[lon, lat]` or `[lon, lat, alt]`, the GeoJSON/KML order. The
  whole array is converted inside the call through `getGeoFrame` /
  `latLonToWorld`, the frame `getGeoContext` and terrain flattening use. With
  no location or tiles still loading, the call fails with the reason and what
  to do. It never sets or changes the location.
- `altitudeMode: "ground"` (default for wgs84) ignores source heights and puts
  every vertex at y = 0; `"absolute"` uses them (local y, or wgs84 `alt` as
  ellipsoidal height). `verticalOffset` metres is added either way, to layer
  surfaces.
- Coordinates are always scene coordinates: a `parentId` group's own
  transform does not move them.

**Validation.** Vertices must be finite, wgs84 ones in range (a swapped
`[lat, lon]` is caught and the message says longitude comes first). A line
needs 2 vertices, a closed shape 3. A last vertex repeating the first is
removed, and closes the shape when `closed` is not given (with a warning).
Consecutive vertices under 1 cm apart are merged (a warning). A closed outline
that crosses itself is refused. Style keys are the `shape` component's own
names; an unknown key or value is refused naming the valid ones. Omitted style
keys take the Shape Tool defaults, not the user's sticky style, so a call
makes the same shapes for everyone.

**Batches.** `atomic` (default true) creates nothing unless every shape is
valid; `atomic: false` creates the valid ones. `dryRun` validates and
measures only. `results[]` is by input index, with `entityId`, `vertexCount`,
`lengthM`, `areaM2` (closed), `bounds` (scene metres), errors and warnings. If
creating fails part way, the batch is undone and removed from history,
including shapes still queued behind the failure.

**Limits** (also in `listShapePresets`): 200 shapes and 10 000 vertices per
call, 2 000 vertices per shape. Keep one call's arguments under about 1 MB,
about 5 000 wgs84 vertices at full precision, and chunk larger imports. The
issue's central island (four rings of 185 or 186 vertices) is one call.

**Updating.** `shapeUpdate` uses the editor's own commands as one undo step:
`entityupdate` for each changed style property, `closed` and the name, and
for a new vertex array the vertex commands (move each existing vertex, then
insert the extra ones or remove the surplus at the end). The entity, its id,
its group and its other components (Flatten Terrain, visibility) are kept, and
a style-only update never moves the geometry. `ShapeVertexInsertCommand` now
calls the next command of a batch, as the other vertex commands already did.

**Groups** are the layer panel's own user groups (`docs/groups.md`):
`groupCreate` writes the New group button's definition, `groupAddEntities`
moves with `entityreparent` (world pose kept) and is refused where the panel's
drag would be. Pass a group's id as `parentId` to create shapes straight into
it. Hiding a group (`groupUpdate { visible: false }`) hides everything in it,
e.g. reference CAD geometry beside the proposed design.

**Example: the central island from the KML, in its own group.**

```json
{ "name": "Central Island" }
```

`groupCreate` returns `{ "groupId": "group-…" }`, then:

```json
{
  "coordinateSystem": "wgs84",
  "parentId": "group-…",
  "style": { "lineColor": "#ffffff", "lineWidth": 0.15 },
  "shapes": [
    {
      "name": "Island edge",
      "closed": true,
      "vertices": [
        [-120.62527, 35.2238],
        [-120.62515, 35.22369],
        [-120.62527, 35.22358],
        [-120.62539, 35.22369]
      ],
      "style": { "fillMaterial": "grass", "fillOpacity": 100 }
    },
    {
      "name": "Curb line",
      "vertices": [
        [-120.62527, 35.2238],
        [-120.62515, 35.22369]
      ]
    }
  ]
}
```

to `shapeCreateBatch`; then `takeSnapshot { "type": "plan" }` to check it
against the map.

## Persistence, notices and map readiness (#2224)

In a field test the agent made 24 shapes before its first
cloud save (closing the tab would have lost them), and the user saw a blue
editor notice the agent never knew about.

**Early save.** `saveScene`, `setLatLon` and the unsaved nudge all say the
same workflow: set the location, then `saveScene` with a title, before
building; autosave keeps every later edit. Dry runs (`dryRun: true`) get no
nudge and write nothing.

**Persistence state** (`src/editor/lib/scenePersistence.js`). One tracker,
fed by History (`historychanged`: an edit; `history.clear()`: a fresh scene)
and by `saveScene` in `SceneUtils.js` (every save path: toolbar, autosave,
the tool), reports `unsaved` (no cloud scene this tab can save in place, by
`sceneSaveMode`), `pending` (edits autosave has not written yet), `saving`,
`confirmed` and `failed` (the last write threw), with `unsavedEdits`,
`lastSavedAt`, `lastError` and guidance. `getSessionInfo.persistence` and a
`persistence:` line on every mutating result carry it, plus the scene URL;
only `confirmed` means every edit is in the cloud. A save a team rule or a
cancelled prompt declines is `skipped` and changes nothing.

**Editor notices** (`src/editor/lib/mcp/editorNotices.js`). The notify
component announces every toast as a `street-notify` window event;
`callToolAsMCPContent` collects the ones shown during a call and returns them
as an `editorNotices` block, or appended to the error (a refusal's toast and
its thrown reason arrive together). The notice in that test was the group
placement one: selecting a shape inside a group opens that group
(`groupScopeController.followSelection`), so the agent's next top-level
`groupCreate` read as "added at the top level, not inside the open group".
`groupCreate` now always pins its parent (the top level when none), and
`shapeCreate` / `shapeCreateBatch` return a `placementNote` when the user has
a group open and shapes went outside it; `getSessionInfo.openGroup` names it.

**Map readiness** (`src/editor/lib/geo/mapReadiness.js`, tool
`getMapReadiness`). Separate layers, because they become true at different
times:

| Layer             | Ready when                                                                 |
| ----------------- | -------------------------------------------------------------------------- |
| `coordinateFrame` | `getGeoFrame` works (scene ↔ lat/lon); camera-independent                  |
| `elevation`       | `street-geo.ellipsoidalHeight` was looked up (geospatial activated)        |
| `tiles[]`         | per TilesRenderer layer: root loaded, nothing queued/downloading/parsing   |
| `flattening`      | every active `geo-flatten` volume is applied (or flattening is off)        |
| `visual`          | tiles + flattening ready **and** the camera unchanged for `settleMs` (400) |

A camera change (matrix or projection) resets `visual` until the new view
has loaded; a hidden layer (opacity 0) is ready, since it neither loads nor
draws. `waitForMapReady` polls (100 ms), bounded at 30 s, and returns the
last sample with `timedOut` / `waitedMs` instead of throwing.
`takeSnapshot` takes `waitForReady` (default true in geospatial scenes) and
`readyTimeoutMs` (default 10 s) and reports `metadata.mapReadiness` (waited,
ready, timedOut, incomplete layers, tile states, flattening); a timed-out
capture is returned with a warning that missing tiles are not real.

## Terrain flattening and map layer visibility (#2225)

Code: `src/editor/lib/commands/mapLayerTools.js`.

- **`setShapeFlattening { entityId, enabled, invisibleFootprint? }`** — the
  `geo-flatten` component Add Component → Flatten Terrain adds, on a closed
  shape: tiles inside the outline drop to its first vertex's height. On adds
  the component (or sets `enabled: true`); off sets `enabled: false` (the
  Geo panel's toggle), so the volume stays listed. Open paths and
  self-crossing outlines are refused with what to do. `invisibleFootprint`
  also sets `lineWidth 0`, `fillOpacity 0`, `fillPattern none` in the same
  undo step: the shape flattens and paints nothing.
- **`getShape.flattening`** — `configured`, `effective` and `reasons` (open,
  self-crossing, scene-wide `enableFlattening` off, map not Google 3D Tiles,
  map hidden, tiles not loaded, not applied yet), plus a `note` when the
  shape or a group above it is hidden. **Hiding does not stop flattening**:
  `geo-flatten`'s `isActive` ignores visibility, so a hidden shape or group
  keeps pressing the tiles down; disable it to stop.
- **`setMapLayerVisibility { visible?, opacity? }`** — `street-geo.mapVisible`
  (the Base map row's eye) and `street-geo.opacity` (the Geo panel's slider)
  through `entityupdate`: undoable and saved. Hiding
  keeps the location, `ellipsoidalHeight`, the geo frame (the tileset stays
  positioned once its root has loaded) and every coordinate, and the result
  checks it (`locationPreserved`). Hiding does not change the
  opacity; `visible: true` on a layer at opacity 0 sets 100. **`getMapLayers`** reads
  the state.

Verified in the editor (fake WebMCP host): flattening on with an invisible
footprint, one undo reverts both, redo reapplies, an open path is refused.
Not yet checked against live Google 3D Tiles here (no API key in CI): a
pavement/apron/island footprint, save/reload of a flattened
shape, capture during tile loading and a failed cloud write.

## Deterministic camera and diagnostic captures (#2226)

Agents comparing engineering exhibits with the scene need the same view every
time, with and without the map. `takeSnapshot` cannot give that: its plan view
is perspective and fits the scene bounds, and `focusCamera` picks its own
orientation. Code: `src/editor/lib/geo/cameraPose.js` (pose math and
resolution), `src/editor/lib/geo/diagnosticCapture.js` (the capture),
`src/editor/lib/mcp/cameraTools.js` (the tools). Tests:
`test/editor/lib/cameraPoseCapture.test.js`.

| Tool            | What it does                                                         |
| --------------- | -------------------------------------------------------------------- |
| `getCameraPose` | The viewport camera as a reusable pose. Moves nothing.               |
| `setCameraPose` | Glide the (perspective) viewport to a pose, via `focusCameraState`.  |
| `captureView`   | Render a pose in composite / design / map passes. Moves no viewport. |

All three are read tools (allowed under the read-only gate).

**Pose.** `{ target, bearingDeg, pitchDeg, distance, projection, fovDeg |
orthoWidthMeters, northReference }`:

- **Axes and units.** Scene metres, +Y up, north = +X, east = +Z (the compass
  widget's convention, and the geospatial frame by construction). Degrees.
- **target**: `{ point: { x, y, z } }` (y defaults to 0), `{ latitude,
longitude, height? }` (ellipsoidal height, default the scene ground) or
  `{ entityId, anchor }` (`bounds-center`, the default, or `origin`). The
  result always returns it frozen as a point, so the pose survives the entity
  moving.
- **bearingDeg**: compass bearing of the view direction, clockwise from
  north. For pitch 90 it is the bearing at the top of the image: 0 is
  north-up.
- **pitchDeg**: below the horizon. 90 is straight down, 0 level, -89 the
  limit looking up. Roll is always 0 (the image horizon is level).
- **distance**: camera to target along the view ray, 0.1 to 20 000 m.
  Required for perspective. Orthographic default 1000 m: it only places the
  camera, the scale comes from the width.
- **projection**: `perspective` with `fovDeg` (VERTICAL field of view, 5 to
  120, default 50; `resolved.horizontalFovDeg` follows the output aspect), or
  `orthographic` with `orthoWidthMeters` (ground metres across the full output
  width; height follows the aspect; `resolved.metersPerPixel`).
- **North.** `northReference: "auto"` (default) measures north and east from
  the live WGS84 frame at the target in a geospatial scene (`true-north`) and
  uses the scene convention elsewhere (`scene`). In a geospatial scene whose
  frame is not ready it fails, naming `northReference: "scene"`, rather than
  switching conventions between two calls. `getCameraPose` falls back to
  `scene` with a warning instead, and its pose says so.

A result's `pose` is the input format, rounded (target 0.1 mm, angles
1e-6°) and rebuilt from the rounded values, so passing it back gives the
same camera matrices (`cameraMatrixHash`) and the same control-point pixels.
`getCameraPose` reads the viewport the same way: the target is where the
view ray meets y = 0 (else the controls' centre distance along the ray), so
`target - forward x distance` is the camera position, plus `rollDeg`.

**captureView.** A preview: it saves nothing. To save a still of a shot, use
`captureShot` ([Shots](#shots-2230)). `pose` (omit it to capture the current view), `layers`
(`composite` = as shown, `design` = map layers hidden, `map` = design
hidden; one image each, in order), `width` / `height` (default
min(1280, viewport) at the viewport aspect), `controlPoints` (same shapes as a
target, up to 50, each projected to pixels per pass, origin top-left,
`inFrame`, `depthMeters`), `waitForReady`, `readyTimeoutMs`, `requireReady`,
`format` (`jpeg` 0.9 or `png`).

- **No viewport movement.** The pose becomes a separate camera. It is drawn
  into the bottom-left of the editor canvas with the renderer's own pipeline
  (same tone mapping and colour space as the viewport), copied out, and the
  editor view is redrawn in the same task. `viewport.moved` reports whether
  the editor camera changed during the call (only user input or another tool
  can move it). Outputs larger than the drawing buffer are refused, not
  scaled, so one request always gives one image.
- **One frozen camera.** All passes render in one synchronous block from the
  same camera, so no tick, tile update or input lands between them and
  nothing is re-fitted. Every pass reports the same `cameraMatrixHash`.
- **Temporary visibility.** A pass hides `#reference-layers` or
  `#street-container` (which also holds the batched meshes) by its
  `object3D.visible` for that one render and restores it before returning:
  no attribute, command, history entry or autosave sees it. That is why the
  `setAttribute('visible')` rule does not apply here. A map the user has
  hidden (opacity 0) stays hidden in the map pass; the metadata reports
  `layerOpacity`.
- **Map readiness for the capture view.** When a pass shows the map in a
  geospatial scene, the capture camera is registered with every tile layer
  at the output resolution (3d-tiles-renderer refines for all registered
  cameras) and the call waits, bounded, for `waitForMapReady({ camera })`.
  Readiness settle time is tracked per camera, so this never resets the
  viewport's own readiness. Then the camera is unregistered. A timeout
  returns flagged images, or with `requireReady` fails and captures nothing.
- **Restore.** Layer visibility, scene helpers, the renderer viewport and
  scissor, and the tile cameras are restored in `finally`, on errors and
  timeouts too.

Metadata: `pose`, `resolved` (target source, entity, north reference,
camera position, lat/lon, ortho height and metres per pixel or horizontal
FOV), `output`, per-pass `layers` / `cameraMatrixHash` / `controlPoints`,
`mapReadiness` (as `takeSnapshot`), `viewport`, `warnings`.

**Example: comparing design and map.** A 150 m north-up orthographic view,
three passes, two fixed points:

```json
{
  "pose": {
    "target": { "latitude": 40.0123, "longitude": -100.0456 },
    "bearingDeg": 0,
    "pitchDeg": 90,
    "projection": "orthographic",
    "orthoWidthMeters": 150
  },
  "layers": ["design", "map", "composite"],
  "width": 1200,
  "height": 1200,
  "controlPoints": [
    { "id": "A", "latitude": 40.0123, "longitude": -100.0456 },
    { "id": "B", "point": { "x": 50, "y": 0, "z": 0 } }
  ]
}
```

At 0.125 m per pixel, A is at (600, 600) and B (50 m north) at (600, 200) in
every pass. Then an oblique view: change `pitchDeg` to 40, `bearingDeg` to
30, set `projection: "perspective"` and `distance: 220`, and capture again
with the `pose` that call returns to repeat it.

Not covered yet: depth passes, animation and vehicle placement. Spark
splats sort for the editor camera, so a splat seen from a very different
capture pose may show sorting artifacts. Verified with unit tests against a
real WGS84 frame and a recording renderer; not yet against live Google 3D
Tiles here (no API key in CI).

## Street photos (#2103)

Real photos of the street as it is, from the providers of the
[Street photos layer](geo-data-layers.md#street-photos-street-photos-prototype),
so an agent can see what it is rebuilding and check its work. Code:
`src/editor/lib/mcp/streetPhotoTools.js`; tests:
`test/editor/lib/mcp/streetPhotoTools.test.js`. Both are read tools, need the
scene's location but not the layer, and work anywhere, not only near the origin.

| Tool               | What it does                                                                                             |
| ------------------ | -------------------------------------------------------------------------------------------------------- |
| `listStreetPhotos` | Photos around a point, nearest first, with date and bearing. Filters: `facingDeg`, `capturedSince`.      |
| `getStreetPhoto`   | One photo's picture, date, author and license, and the `captureView` arguments for the photo's own view. |

**The loop:** list photos, look at a few, build, then call `captureView` with a
photo's `captureView` arguments and compare. The picture keeps its lens distortion
and roll, so compare near its center. Camera positions can be metres off: take
from photos what is there and in which order, and widths from the map.

## Shots (#2230)

The scene's storyboard: ordered, named camera views, the same list the user
sees in the Story tab (opened by every tool that changes or shows a shot).
Edits are undoable. Design: [shots.md](shots.md).

| Tool              | What it does                                                                   |
| ----------------- | ------------------------------------------------------------------------------ |
| `listShots`       | All shots with id, index, resolved `pose`, play settings; `includeCaptures`    |
| `createShot`      | Save the user's current view, or an explicit `pose` (the viewport moves there) |
| `activateShot`    | Move the viewport to a shot and wait for it to arrive                          |
| `captureShot`     | Save a still of the shot the viewport shows to that shot's captures            |
| `updateShot`      | Rename, and / or set the view from `pose` or `useCurrentView: true`            |
| `duplicateShot`   | Copy a shot to the place after it                                              |
| `reorderShot`     | Move a shot to its final `toIndex`                                             |
| `deleteShot`      | Delete a shot; without the first, the scene opens at the next                  |
| `setPlaySettings` | Clears an old scene's `autoStart` or fixed camera (`freeLook`)                 |

`pose` is the format of `setCameraPose`, perspective only, and the `pose` a shot
returns can be passed back or given to `captureView`. To work with the user on
framing: create the shots, let them adjust one, check `activeShotModified` in
`listShots`, then call `updateShot` with `useCurrentView: true`.

**Saving a still: `captureShot`, not `captureView` (#2275).** `captureView` and
`takeSnapshot` are previews: they return an image and save nothing.
`captureShot { shotId? }` (default: the active shot) saves one new picture per
call, the one opening Screenshot & Render on that shot saves
(`captureScreenshotAsJpeg` and `saveScreenshotToGallery`: viewport size,
watermark rules, team library or own assets), with no modal, AI render or
tokens. Code: `src/editor/lib/shots/captureShot.js`. Tests:
`test/editor/lib/captureShot.test.jsx`.

- It returns `shotId`, `captureId`, `owner`, the size, `mapReadiness` and the
  picture (at most 1280 px wide). `requestRender` takes the `captureId`.
- It never moves the camera, so a framing the user has not saved is not lost.
  A viewport that is not on the shot is refused: call `activateShot`, or
  `updateShot` with `useCurrentView: true`.
- If the camera moves, or the shot or the selection changes, before the picture
  is taken, it reports a mismatch and saves nothing.
- It waits for the map (`readyTimeoutMs`) and saves nothing on a timeout, unless
  `requireReady: false`. A failed upload is an error and leaves no capture.
- It needs a signed-in user and a scene saved at least once.

## Entity batches and ids (#2235)

In a field test `entityCreate` answered only `entitycreate executed`, so the
agent read `getSelectedEntity` to find the sedan it had just made before
grouping it; a person clicking in between would have sent the next edit to
the wrong object. Code: `src/editor/lib/commands/entityPose.js` (poses,
spaces, descriptions), `entityBatchTools.js` (the tools), the shared create
helper `createAsOneUndoStep` in `oneUndoStep.js` (also used by
`shapeCreateBatch`). Tests: `test/editor/lib/entityBatchTools.test.js`.

| Tool                | What it does                                                        |
| ------------------- | ------------------------------------------------------------------- |
| `entityCreate`      | Now returns the new `entityId`, parent and poses; takes `parentId`  |
| `entityUpdate`      | Now returns the entity, the value applied and its poses             |
| `entityCreateBatch` | Many props, explicit parents, one undo step                         |
| `entityUpdateBatch` | Move / turn / scale / rename / re-model / hide many by id, one step |
| `getEntities`       | Compact read by ids and/or a group: pose, parent, mixin, bounds     |

The batch tools and `getEntities` are MCP-only (WebMCP and the relay, not the
Gemini chat: their `oneOf` vec3 schemas are outside the Gemini declaration
subset). The batches are flagged `mutating` (read-only gate, persistence
line); `getEntities` is a read.

**Results.** `entityCreate` / `entityUpdate` go through the registry as before
and keep `message` (`"entitycreate executed"`, with any levelling note), now
inside an object: `entityId`, `parentId` (null = top level), `parentName`,
`groupPath`, `transform` (`space: "parent"`), `world`, `geometry`,
`warnings`. A command opts in with `static llmResult` (registry.js);
`entityCreate` mints the id in `transformLLMArgs`, so the result names it and
a redo recreates it under the same id. Without `parentId`, `entityCreate`
still follows the group the user has open (a warning says so); with it, the
entity goes exactly there.

**Spaces.** `world` (default for the batches) is the scene world frame,
whatever group an entity is in: a prop created into a turned, shifted group
at world `[3, 0, -10]` stands at `[3, 0, -10]`, and its `transform` shows the
group-relative values written. `parent` reads the values relative to the
entity's parent (what its own position / rotation / scale hold). Rotations
are degrees, A-Frame's YXZ order. An update writes only the fields given; in
world space a new position changes the parent-relative position alone. A
pose that a group scaled unevenly cannot hold without shear is refused.

**Selection.** Nothing here reads or changes the selection: every entity is
named by id, creates carry `noSelectEntity` and `requireParent` (never the
open group), updates carry `noSelectEntity`. Each item may carry a `ref`
(unique per batch) that its result echoes; results are in input order.

**Validation, atomicity, undo.** Every item is checked before anything runs:
unknown mixin (must be a loaded `<a-mixin>`), missing or non-group parent,
missing or duplicate entity id, a vec3 that is not three finite numbers, a
zero scale, an update with nothing to change or an unknown field. Updates are
refused for generated clones (detach with `detachClone` first), other
`autocreated` content, street segments, street or model internals, shape
vertices and scene roots: top-level items and group members only. Each
item's commands are then put through `resolveCommand` (the routing and guard
`Inspector.execute` applies), so a transform the editor would refuse (a
group is never scaled) is reported against its index. `atomic` (default
true) changes nothing unless every item is valid; `atomic: false` applies
the valid ones. `dryRun` validates and returns the planned poses. A batch is
one `multi`: one undo reverts it all and redo restores it with the same ids.
A create that fails part way is undone and removed from history, queued
entities included.

**Geometry.** Placement is final when the tool returns; `readBack.geometry`
is `loading` while the model downloads (bounds are then its precomputed box,
`source: "precomputed"`, when `src/model-bounds.json` has it), `loaded` once
its mesh is in (`source: "mesh"`), `group` or `none`. Bounds are world AABBs.

**Limits** (also in the tool copy): 200 creates, 500 updates and 500 read
entities per call; refs up to 64 characters. Update batches change existing
entities only; to move into a group use `groupAddEntities`.

**The issue's success test**, as the tests run it: `groupCreate` Vehicles and
Signs; `entityCreateBatch` two vehicles into Vehicles and four signs into
Signs; the user selects a sign; `entityUpdateBatch` moves the two vehicles by
their returned ids; `getEntities` confirms both moved and no sign did; one
`undo` puts both vehicles back with the signs untouched. With one invalid id
in the update batch, nothing moves.

Not covered yet: relative moves (deltas), reparenting inside an update,
spatial discovery and procedural placement (follow-ups per the issue).
Verified with unit tests against the real commands and History; save/reload
is covered only at the level of the entity's saved attributes.

## AI renders (#2231, #2267)

An agent can render a composition it has framed with the user through the
same models, token accounting and gallery as Screenshot & Render, but it
never spends: the user approves every render in the editor, one at a time or
a batch of shots at once. Code:
`src/editor/lib/aiRender/renderRequests.js` (requests, approval, submit,
follow-up), `submitImageRender.js` (the submit the Screenshot modal also
uses), `src/tested/render-request-model.js` (rules), the review modals
`src/editor/components/modals/AIRenderRequestModal/` and
`AIRenderBatchModal/`, the progress tray
`src/editor/components/elements/AIRenderProgress/`, the tools
`src/editor/lib/mcp/renderTools.js`, and the server's idempotency
`public/functions/image-request.js`. Tests:
`test/editor/lib/aiRenderRequests.test.js`, `test/core/image-request.test.js`.

| Tool                   | What it does                                                                    |
| ---------------------- | ------------------------------------------------------------------------------- |
| `listRenderModels`     | Models from the shared picker registry: inputs, output tiers and costs, default |
| `requestRender`        | Capture the source and open the review; returns the exact image sent            |
| `requestRenderBatch`   | Capture up to 16 shots, each with its own prompt, and open one review           |
| `getRenderStatus`      | State by `requestId` (waits up to 120 s for a change) or by `jobId`             |
| `getRenderBatchStatus` | State, counts and tokens by `batchId`, one line per render; waits for news      |
| `updateRenderRequest`  | Change model, resolution or prompt before approval; the user approves again     |
| `cancelRenderRequest`  | Cancel what was not sent (`requestId` or `batchId`): nothing is spent           |
| `retryRender`          | Put a failed request, or all of a batch's (`batchId`), back to the user         |

`requestRender`, `requestRenderBatch`, `updateRenderRequest` and `retryRender` are `mutating`
(blocked by the read-only gate) and `consequential`; the others are reads.
None of them changes the scene, so they get no persistence line.

**Models.** `listRenderModels` is `REPLICATE_MODELS` (the picker table,
drift-guarded against the server's), with each model's output tiers
(`resolution` default + `outputTiers`) and their token costs. `model` is
required: an unknown model or a tier the model does not offer is an error
naming the valid ones, never a substitute. Models the user's teams turned off
([orgs.md](orgs.md#ai-models)) are left out and refused the same way. Still images only (video: #2052).

**Sources.** `viewport` (what the shared viewport shows: frame it first with
`setCameraPose` or a shot, per the collaborative workflow of #2229), `shot`
(`activateShot` moves the viewport to it and waits, then the viewport is
captured; an unsettled view is refused, and map tiles get up to 10 s to load,
with a warning on the request if they did not) and `capture` (a gallery image of the
user's or one of their teams', by asset id). Captures go through
`captureScreenshotAsJpeg`, as the modal's do (watermark rules included), and
the image is prepared for the model (`prepareRenderInput`: JPEG, the model's
input cap) before it is shown, so the review shows the bytes that are sent.

**Approval.** The review modal shows the image, model, resolution, source,
prompt, token cost and balance, and Render / Cancel. Closing it before
approval cancels. Approving closes it at once; the progress tray, at the
bottom of the left panel, shows the render from then on, and a toast says when it ends. Approval is bound to a fingerprint of the material fields
(model, resolution, prompt, source): if the agent changes one
(`updateRenderRequest`), the modal says what changed and an approval of the
older version is refused. A new `requestRender` cancels one still waiting.
The Screenshot modal's token gate runs on approval (paywall for a short
non-Pro balance, the Pro refill), and a server refusal for tokens opens the
token pack modal, as there.

**The user's edits.** In either review, whoever asked for it, the user can
change the model, resolution, render style (the Capture & Render chips; one
style for the whole batch) and prompts (`AIRenderReviewSettings`). They approve
what they see, so an edit asks nothing again. The status reports the fields
that differ from the agent's request as `editedByUser`, with the prompt used.

**Batches.** `requestRenderBatch { model, resolution?, renders: [{ shotId,
prompt }] }` makes one ordinary request per entry, tied by a `batchId`. The
viewport visits each shot once, then returns to the user's view and
selection. It is all or nothing: a bad entry, or a shot that cannot be
captured, makes no batch. The review lists every image, prompt and cost; the
user can deselect renders (those are cancelled) and approves the rest with
one click. The approval is checked as a whole (every fingerprint, and the
combined cost against a non-Pro balance): all of it is sent or nothing is.
After that each render stands alone. They are submitted three at a time,
since each uploads its image, so the others are `queued` (still free to
cancel) and one failure stops nothing. `getRenderBatchStatus` returns early
when there is news since its last call (the user decided, or a render
ended); the agent then reads that render's images with
`getRenderStatus { requestId }`. Retries in one batch collect in one review
and need a new approval. The renders of one approval share one toast and one
completion email (`notify.batchId`, at most 16 per the server).

The user starts the same batch from the Story tab (select shots, then Render…;
[shots.md](shots.md)). A new request, by either, cancels one still waiting.

**Charging once.** Each approved attempt submits with a request id
(`<requestId>_<attempt>`). `generateReplicateImage` and `generateFalImage`
take an optional `request_id`: it becomes the job's doc id, the job is made
with `create()`, and a repeat of the id returns that job (`duplicate: true`)
without checking the balance or charging. The job stores a fingerprint of
model, prompt, tier and source image; the same id with a different request is
refused (`already-exists`). `submitImageRender` resends a transient failure
(unavailable, deadline, internal) under the same id. After a failure,
`retryRender` makes a new attempt only when the provider failed the render
(refunded); anything else resends the same attempt id, so one approval is
never charged twice. The Screenshot modal sends a fresh id per click.

**Results.** States: `awaiting-approval`, `queued`, `submitting`, `rendering`,
`succeeded` (with `jobId`, gallery `assetId`, `imageUrl`), `failed` (with
`error.code`, `message` and `action`: `insufficient-tokens`, `signed-out`,
`invalid-request`, `render-failed`, `submit-failed`) and `cancelled`.
`tokensSpent` is 0 until a job runs. The server saves the render to the
gallery as usual; its `generationMetadata` carries the camera pose, `shotId`,
`sourceType`, `sourceCaptureId` (the source capture is saved to the gallery at
approval, with its own pose), `renderRequestId`, model, prompt and
`requestedBy` (`agent` or `user`), and `renderBatchId` in a batch; the tier is in `resolution`. The scene is never
changed.

**Checking the result.** On success `getRenderStatus` returns two image
blocks, the source the model got and the render, each a JPEG at most 1280 px
wide (the `takeSnapshot` size, about 150-400 KB), so the agent can compare
them with its prompt without fetching anything. They are encoded once per
request (one download of the render) and attached to every successful status
call; `includeImages: false` leaves them out. If the download fails, the
status comes alone with a warning and `imageUrl`. Judging the result is the
agent's job; a new attempt is a new request the user approves.

**Long renders.** The tab follows a job for 10 minutes. A render still
running then stays `rendering` with `longRunning: true` (never `failed`): the
job goes on server-side and is saved to the gallery, the completion email is
forced on (it sends only if no tab sees the result), and from then on every
`getRenderStatus` asks the server (`getGenerationJobStatus`), every 5 s while
it waits, and moves the request to `succeeded` or `failed` when the job ends.
The progress tray also asks, every 30 s while the tab is visible.

**After a reload.** Requests live in the tab. A job is looked up by the
`jobId` the agent kept: `getRenderStatus { jobId }` returns its status,
`assetId`, `imageUrl` and the render image. A render made from a shot is also
listed by `listShots { includeCaptures: true }`. There is no list of renders
by scene or request yet.

Not covered yet: renders of `captureView` (offscreen) images, requests
surviving a reload, and a list of past renders (`listRenders`). Verified with unit tests against a mocked provider and
the idempotency helpers; not against live providers here.

## Notes / future

- The relay is the fallback for headless or out-of-browser clients (Claude
  Desktop/Code, Cursor); WebMCP is the primary path for in-browser agents.
  Both can be live at once — they don't conflict. See the retirement
  trigger at the top of this doc.
- The read-only gate currently blocks `takeSnapshot` too (registry tools are
  all treated as mutating); pre-existing, tracked in `dispatch.js`.
- Growing the tool surface = adding `static llmTool` to a command class or an
  entry to `nonCommandTools.js`; both transports pick it up automatically.
