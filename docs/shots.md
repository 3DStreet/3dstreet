# Shots, Start and the opening view (#2230)

The single source of truth for what PR #2233 builds. It replaces the former
`BRIEF.md` and `DECISION.md` (in git history at `dc27c85e`).

- **Agreed** (2026-12-19): everything except the section below.
- **Open:** [Open gaps](#open-gaps), where each answer is a proposal.
- **Built:** both the author's and the visitor's side.

## The model

A scene has one ordered list of **shots**.

1. **Shot 1 is where the scene opens.** There is no separate Starting View.
2. **Visitors go through the shots like a slideshow.** A scene with two or more
   opens live on the first. Each shot waits for **Next**: shots have no time by
   default.
3. **The camera is fixed during the shots,** so visitors see the views the author
   framed. The last one offers **Start over** and, in a scene with a car or a
   helicopter, **Drive** or **Fly**: the car if there is one, else the
   helicopter. The author has nothing to set.

Exploring freely after the shots, and letting the author choose what follows
them, are [left for later](#later-after-the-last-shot).

One thing owns the camera at a time. Traffic, sensor replay and hotspots run
alongside.

## User stories

People: an **author** (a planner or designer, not a video editor), a
**presenter** (often the same person, in a meeting), a **visitor** (opens a
link, often signed out, new to 3DStreet) and an **agent** (works through WebMCP
while the author watches).

| #   | Story                                                                      | Covered?   |
| --- | -------------------------------------------------------------------------- | ---------- |
| U1  | Author: save a view and return to it exactly                               | Yes        |
| U2  | Author: choose where the scene opens                                       | Yes        |
| U3  | Author: arrange views into a walkthrough and try it as a visitor would     | Yes        |
| U5  | Author: let visitors drive or fly, with or without an introduction         | Yes        |
| U6  | Presenter: talk over each view, moving on when ready, with traffic running | Yes        |
| U7  | Visitor: press one button and understand the proposal                      | Names only |
| U8  | Visitor: explore after the last shot, or start over                        | Start over |
| U9  | Owner of an old scene: it opens and starts as it did                       | Yes        |
| U10 | Agent: do all of this, visibly and undoably                                | Yes        |
| U11 | Author: set timing, line shots up with a recording, export a video         | Later      |

## What the author sees

### The Story tab

A **Story** tab in the left panel, between Scene and Assets. It works like
the slide list in a presentation app.

![Story tab](design/start-and-shots/8-story-list.png)

- Rows: the shots, then **Add shot from current view**. (The mockup also shows
  an "After the last shot" row, which is left for later.)
- Shot 1 shows **Scene opens here**. Reordering changes where the scene opens,
  on purpose.
- Drag to reorder. Row menu: Update to current view, Play from here, Rename,
  Duplicate, Delete.
- A selected shot shows its properties in the **right panel**: a header like an
  entity's (rename, Focus, Duplicate, Delete), preview, Update to current
  view, captures, the lens and, later, timing.
- **The lens** (#2251), in a **Camera** section that stays collapsed until the
  author opens it (an advanced control): Vertical FOV, 5 to 120°, with Wide 84°, Standard 50°
  (the default) and Telephoto 25°. It changes only the viewport camera's field
  of view, never its position or direction, and saves nothing: Update to
  current view (or a new shot) commits it to `cameraState.zoom`, the
  `fovDeg` of the WebMCP pose. It reads the viewport every 300 ms, so lens
  changes from WebMCP or a glide show up. Double-click travel, the street-level
  teleport and Reset Camera View set the viewport back to 50°.
- Clicking a row selects it and goes there, as in a slide list; clicking a
  marker only selects. Selecting a shot clears the selected object and the
  reverse, so Delete has one target.
- **Show shot locations** (markers and frustums in the viewport) stays.
- An old scene's Starting View appears as shot 1, though nothing is saved until
  the author edits the Story ([Old scenes](#old-scenes)).
- With no shots: one large **Add shot from current view** and a line saying
  that shot 1 is where the scene opens. (Suggested.)

### What goes away

- The `viewer-start` layer and its properties panel. The entity stays in old
  scenes that have not been converted, hidden from the Scene tab.
- The "Start" badge, and **Set as Starting View** in the shot and View menus.
- The bottom Shots panel with its Play button and "Start button:" dropdown, and
  the film button in the action bar.
- The four-way start action `explore | shots | drive | fly`.
- The settings **Start automatically** and **Visitors can move the camera**. A
  scene with shots always does the first, and fixes the camera. Scenes with one shot or none that already use either keep it ([Old scenes](#old-scenes)).

### Set as thumbnail

The thumbnail and the opening view stay one thing. **Set as thumbnail** updates
shot 1 to the captured view, or creates shot 1 if the scene has no shots. It is
one undo step, the shot keeps its name, and the message says that the opening
view changed. It counts as a Story edit, so it converts an old scene.

## What the visitor sees

![Visitor](design/start-and-shots/11-visitor-chapters.png)

1. The scene opens live at shot 1. A bar shows the name, "1 of 3", previous and
   **Next**, which glides to the next shot in 1 s.
2. Visitors cannot move the camera during the shots. Hotspots still work, and
   their own Back returns to the shot.
3. On the last shot, **Start over** goes back to the first without restarting the
   traffic. No looping. With a car or helicopter, **Drive** or **Fly** comes after
   Start over.
4. Page Down and Page Up, which presentation remotes send, are Next and previous.
   At the end Page Down does nothing, or drives or flies.

Pause has one meaning: it stops the whole scene. There is no separate pause for
shots, because nothing moves on by itself. Next and previous work while paused
and leave the scene paused.

Stop or Escape returns an author to the editor and a visitor to the still scene,
where **Start** begins again at shot 1.

Pause shows only where something moves: traffic, or a vehicle being driven. Reset
is hidden during the shots, which have Start over. Once driving it restarts the
race, also when paused, and never ends the session.

| Case              | What happens                                                                            |
| ----------------- | --------------------------------------------------------------------------------------- |
| One shot          | Opens there, still, with **Start** if anything is playable. No shot bar                 |
| No shots          | Opens at the last saved editor view; Start drives, flies or plays the scene, as today   |
| Car or helicopter | The vehicle takes the camera after the last shot, when the visitor presses Drive or Fly |
| `?camera=` link   | The scene opens still on the link's view, with **Start**, which goes to shot 1          |

A vehicle always waits for a press, however many shots there are. A race is timed
from that press, not from the first shot.

A scene goes live by itself only once its streets have loaded, because traffic is
made from their vehicles and pedestrians. Browsers allow no sound before the
visitor's first press.

## Rules

- A moved camera never changes a shot until the author updates it.
- Every author action has an undoable command and a WebMCP equivalent.
- Old scenes open exactly where they open now, and loading, viewing or editing
  anything else in them never converts them.
- Hotspots stay separate from shots. A hotspot click moves the camera.
- Playing shots is a normal play session, not a separate mode.
- Check layouts at 1280 x 800, where 540 px is left between the side panels,
  and in English, Spanish, Brazilian Portuguese and French.

## Architecture

### Saved format

JSON in the `shots` component on `#street-container`:

```js
{
  version: 1,
  shots: [{
    id, name,
    poses: [{ t: 0, cameraState }], // position, rotation, zoom (vertical fov)
    layers: { [entityId]: true | false }  // optional: shot layers, below
  }],
  autoStart: true,                  // older scenes only, when on
  freeLook: false,                  // older scenes only, when off
}
```

Reserved for the next phase, saved only when the author sets them: `hold`
(seconds, after which the shot moves on by itself), `arrive` (`'cut'`; default
glide), `recordingTime` (a pinned recording moment) and `caption`, and for the
story, `ending`. **A shot
without `hold` waits for Next.** That meaning is permanent once scenes are
saved.

**Fields this version does not know are kept** on save, in the story, its shots
and their poses, so an older tab cannot erase what a newer version added.

**A saved `shots` array, even an empty one, means the scene is converted.** So
the component is always written once the author has edited the Story, also when
the last shot is deleted or only `autoStart` or `freeLook` is set
(today `stringifyStoryboard` saves nothing without shots).

Why there: `api/snapshot.js` rewrites all of `memory`, so a thumbnail save could
drop shots, and `getElementData` never saves the children of `#environment`.
`newScene()` reuses `#street-container`, so it must remove the component.

### Old scenes

**An old scene is converted only by the author's first Story edit, never at
load.** A save replaces the scene's whole `data` field, any edit triggers an
autosave, and the repository has no version history for scenes. Converting at
load would rewrite a scene for good when its owner moves a tree.

Reading uses one source or the other, never a mix of both:

| What                     | Converted (has a `shots` array)          | Not converted                             |
| ------------------------ | ---------------------------------------- | ----------------------------------------- |
| Opening view             | shot 1, else `memory.cameraState`        | `viewer-start`, else `memory.cameraState` |
| Auto start, fixed camera | the `shots` component, else the defaults | `viewer-start`, else the defaults         |

Converting, as part of the first edit's single undo step:

- A Story edit is any change to the shots or the two old settings,
  from the UI or WebMCP, and Set as thumbnail.
- The `viewer-start` pose (in world space) and fov become shot 1, "Opening
  view", its settings move across, and the entity is removed. Then the edit is
  applied. Undo restores the entity and removes the list.
- The entity is deleted rather than hidden, so a converted scene has nothing
  left over in the Scene tab or in its data.
- No `viewer-start` entity: there is no view to move across.
- Nothing in the editor turns auto start or a fixed camera on any more. A scene
  that has one keeps it while it has fewer than two shots, and an agent can turn
  it off (`setPlaySettings`). With two or more, neither has any effect.
- Until then, the Story tab and `listShots` show the Starting View as shot 1
  under a fixed id, so that edits can refer to it.

Production already turns an old default-snapshot pose into a `viewer-start`
entity at load (`migrateDefaultSnapshotToViewerStart`). It must skip converted
scenes. Otherwise every thumbnail would bring a `viewer-start` back at the next
load, and a deleted opening view would return.

Scenes saved on this branch, which are test scenes only: `startAction` is
dropped, and a saved `ending` is kept but has no effect.
Shot 1 wins over any `viewer-start` left in them.

**Rolling back the release.** Unconverted scenes are unaffected. Converted ones
open at the last saved editor view, without their auto start and fixed camera
settings. If one is then edited in the old app, its shots are lost for good,
because a save writes only the components the app knows. The same happens if an
editor tab still running the old app saves a converted scene. The small release
that comes first ([Order of work](#order-of-work)) saves the shots in both cases,
except from tabs opened before that release.

### Code

| Part                                  | Where                                                              |
| ------------------------------------- | ------------------------------------------------------------------ |
| List operations on the shots          | `src/tested/shot-model.js`                                         |
| Saved format, reading order           | `src/tested/story-model.js`                                        |
| Component, mirrored into the store    | `src/aframe-components/shots.js`, `story-store.js`                 |
| Every edit, for UI and tools alike    | `src/editor/lib/shots/shotActions.js`                              |
| Conversion and undo                   | `src/editor/lib/commands/ShotsCommand.js`                          |
| Story tab and its properties          | `src/editor/components/elements/Story/`                            |
| Captures lookup                       | `src/editor/lib/shots/shotCaptures.js`                             |
| Playing                               | `src/aframe-components/play/shot-player.js`                        |
| Shot layers: applying, saving         | `src/aframe-components/play/shot-layers.js`                        |
| Shot layers: which, panel             | `src/editor/lib/shots/shotLayerOptions.js`, `Story/ShotLayers.jsx` |
| Thumbnails, markers                   | `src/editor/lib/shots/shotThumbnails.js`, `shotLocations.js`       |
| WebMCP tools ([webmcp.md](webmcp.md)) | `src/editor/lib/mcp/shotTools.js`                                  |

- **Camera owner:** visitor, shots, hotspot or vehicle, tracked separately from
  whether the simulation runs. `play-mode.action` is `'shots'` first, then
  `'drive'` or `'fly'`: `play-mode.handOver()` emits `play-mode-handover`, on which the car or
  helicopter starts. `simulationTime` runs on, since traffic depends on it;
  `play-mode.runTime()` is the race's time.
- **Camera as a function of time** (next phase): given the shots, their lengths
  and a time, return the camera state. Timed playback, the timeline and video
  export all use it. Stepping through untimed shots does not need it.
- **Selection:** the selected shot lives in the store, so the timeline can
  share it.
- **Undo:** one command holds the list before and after.
- **Captures:** an asset made while the view is the active shot stores its
  `shotId`, scene and pose. The scene stores no list of them: anyone who has a
  personal asset's id can open it unless it is private, so a public scene would
  reveal images the author never shared. The shot's properties look them up by
  `shotId` in the user's own assets and in the library of every team they belong
  to, leaving out those made in another scene (a copied scene keeps its shot
  ids). A capture is saved like any other image: to the scene's team if the user
  has a seat there, else to their active team, else to their own assets. So
  teammates see the captures in their team's library, and never the ones in
  someone's own assets.
- **Thumbnails** are redrawn from the poses, never saved (scene documents have a
  size limit), and only while the list is visible.
- **Markers** live in `inspector.sceneHelpers`, which captures already hide.
- **Orthographic views:** `controls.focusCameraState` does nothing there, so
  emit `cameraperspectivetoggle` first.
- **WebMCP:** `setPlaySettings` (to clear an old scene's `autoStart` and `freeLook`) is the only tool besides those for single shots. `updateShot` also sets a shot's layers.

## Shot layers

**Story:** an author shows the Google 3D tiles and hides a splat scan in an
aerial shot, and the reverse in a street-level one; or builds a scene's
alternatives (today, option A, option B) as groups in the same place and shows
one per shot, for a before / after walkthrough or video (#2246, #2052).

- **A shot sets only the layers it lists.** Each is **Shown** or **Hidden**;
  any other layer is **as edited**, as the author left it in the editor. Going
  to a shot first puts every layer back as edited and then applies that shot's
  list, so the result never depends on the order shots are visited. Listing
  both (show the tiles in shot A, hide them in B) also keeps a shot right
  whatever the author last toggled while editing.
- **Saved:** `layers: { [entityId]: true | false }` on the shot, left out when
  empty. Malformed entries are dropped at load. Edited with `editShot(id, {
layers })` (a change: `null` removes an entry), one undo step like any shot
  edit; WebMCP `updateShot { layers }`.
- **Which layers:** the Geospatial row, and the Scene tab's layers with the
  contents of groups (`shotLayerOptions.js`). Not generated content (clones,
  stencils, striping), a street's segments or the Environment: they have no
  lasting id or would hide the scene. A group a shot hides hides what is in it,
  whatever the shot sets for them; the panel says so ("Hidden with its group").
  A layer that was deleted shows as one that no longer exists, with its ×.
- **How a layer is hidden** (`src/aframe-components/play/shot-layers.js`): the
  Geospatial row by its `street-geo` opacity (0 hides it and pauses metered
  tile downloads; Shown puts back the author's opacity, or 100 if theirs is
  0); anything else by `visible`. A new kind of data layer that needs its own
  way gets a branch there, and nothing else changes.
- **Only while the shots play.** The shot player applies a shot's layers as it
  shows and puts every layer back when the shots end: Stop, Reset back to
  shot 1, and the handover to a car or helicopter, which gets the layers as
  edited. Applying is not an edit: no command, no undo step, no autosave. The
  editor never shows a shot's layers, so clicking a shot row moves only the
  camera; the author checks them with **Play from here**, which a video export
  and the timeline will use too. This keeps editing and saving out of it: a
  play session persists nothing.
- **Saving while they show:** the serializer (`getAttributes` in
  `json-utils_1.1.js`) writes each layer's own value, never the shot's
  (`savedComponentsOf`), so a save during play (Visitor Build, an agent) cannot
  keep a shot's look.
- **UI:** the shot's properties have a **Layers** section that lists what the
  shot sets, each with Shown / Hidden and an × (back to as edited), and
  **+ Show or hide a layer**, which opens the Scene tab's tree (World, then
  Layers, with search) with As edited / Shown / Hidden per row. Picking a layer
  without an id gives it one.

Known limits, for later:

- With one shot, or none, nothing plays the shots, so a single shot's layers
  never apply.
- A visitor sees every layer as edited until the scene goes live on shot 1;
  both a map and a scan start loading meanwhile.
- Tiles a shot hid are paused, so they fill in after the glide to a shot that
  shows them. Fading opacity during the glide would hide that, and gives a
  crossfade between alternatives.
- Story thumbnails show the layers as edited.
- A hidden splat may keep streaming: `splat.js` pauses only for a hidden tab.

## Open gaps

Found by checking the design against the stories and the code. **Every answer
here is a proposal.** Missing numbers (G1 to G5, G9 to G14, G18 to G20, G22 to G25) are settled and
folded into the design above.

### Behaviour

**G6. Deleting shot 1 moves the opening** to shot 2. _Proposal:_ accept it.

**G7. Cutting to the vehicle.** Drive and Fly cut to the vehicle's camera, as
Start always has. _Proposal:_ glide there from the last shot.

### Engineering

**G15. #2052 describes a second storyboard,** stored as entities under
`#environment`. Update that issue to build on the `shots` component.

**G16. Narrow screens crop shots.** A pose stores the vertical field of view, so
a phone held upright loses the sides of a view composed on a laptop. Known limit
for now; test on a phone.

**G17. The mockups differ from the text.** They show a Start button before
the first shot, 4 s timings, Hold and Arrive fields, a Traffic field and the film
button in this phase. The text wins. They also show a skipped shot, which is no
longer part of the design.

**G21. Timed and untimed shots together.** The timeline and video export need a
length for shots without `hold`. _Proposal:_ show and export them at 4 s without
saving it. Next phase.

## Order of work

The plan and its progress are the checklist in
[PR #2233](https://github.com/3DStreet/3dstreet/pull/2233). Two rules about order:

- **#2234 goes to production well before the Story tab** (merged, not yet
  deployed). It registers `shots` as a plain string component and clears it in
  `newScene()`, with no UI, so the app keeps shots it does not understand. A
  rollback to it loses no shots, and neither does a tab opened since. Converted
  scenes still open at the last saved editor view after a rollback.
- **#2233 merges only when both the author's and the visitor's side are done.**
  Stopping earlier would ship a panel and a start action that are about to be
  removed.

## Later: after the last shot

Left out of PR #2233, so that the shots stay a plain slideshow. They need each
other, so they come together, in
[#2245](https://github.com/3DStreet/3dstreet/issues/2245):

- **Exploring freely.** The viewer has the editor's mouse: left-drag pans and
  right-drag or Shift-drag rotates. Visitors expect to drag to look around,
  nothing on screen tells them otherwise, and there is no touch support.
- **A choice for the author:** start over, explore freely, or drive or fly. The
  field `ending` is reserved for it.

## Later: the timeline

Agreed in outline so that this PR does not block it.

![Timeline](design/start-and-shots/9-story-with-timeline.png)

- A drawer across the full window width, under both side panels. It opens only
  when time matters: Preview, a traffic recording, shot timing, video export.
- **Shots** track in the story's time, **Recording** track in the recording's.
  A shot can be pinned to a recording moment; between pins the recording plays
  at normal speed. The two clocks stay separate.
- The visitor never sees two clocks: the shots become chapters of one bar, and
  the traffic time is only a number.
- Order is changed in the list; length is dragged in the drawer.

Also deferred: shots in a headset (VR moves a different camera, so Next would do
nothing there; #2186), movement within a shot, and glides
that avoid buildings. Known bug: an AI render whose dialog is closed early is
missing from its shot's captures.

## Why this design

Feedback on the prototype that shaped it:

- "What do the shots do? like after I make shots ... then what?"
- It was unclear whether the first shot was the Starting View, and confusing
  that the Starting View sat in Layers with the play settings inside it.
- What Start does was set in two places, and shots could be played from two.
- Changing the Start button's label made it "hard to instruct people".

- A presenter needs to stay on a view, but a pause that leaves traffic running
  would be confusing. Shots without a time solve both.

Rejected: a badge marking the opening shot (a second idea to learn), and a
[bottom strip](design/start-and-shots/10-bottom-strip-rejected.png) that is both
list and timeline (always on screen, 200 px tall, cramped),
a switch to turn off playing the shots, skipping single shots (an image can be
captured from any view without saving a shot), and converting old
scenes at load.
