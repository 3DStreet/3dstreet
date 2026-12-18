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
- **Nudge.** Every mutating tool result (except save/load/undo/redo) gets a
  trailing `nextStep:` line while edits are not being persisted (no cloud
  scene, signed out, or not the author). `getSessionInfo` reports
  `saved`, `isAuthor` and `sceneUrl` so an agent can check cheaply.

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

## Notes / future

- The relay is the fallback for headless or out-of-browser clients (Claude
  Desktop/Code, Cursor); WebMCP is the primary path for in-browser agents.
  Both can be live at once — they don't conflict. See the retirement
  trigger at the top of this doc.
- The read-only gate currently blocks `takeSnapshot` too (registry tools are
  all treated as mutating); pre-existing, tracked in `dispatch.js`.
- Growing the tool surface = adding `static llmTool` to a command class or an
  entry to `nonCommandTools.js`; both transports pick it up automatically.
