# Shots, Start and the opening view (#2230)

The single source of truth for what PR #2233 builds. It replaces the former
`BRIEF.md` and `DECISION.md` (in git history at `dc27c85e`).

- **Agreed** (2026-12-19): everything except the two sections below.
- **Open:** [Open gaps](#open-gaps), where each answer is a proposal.
- **Built so far:** an earlier prototype, described in
  [The branch today](#the-branch-today). It does not match this design yet.

## The model

A scene has one ordered list of **shots** and an **ending**.

1. **Shot 1 is where the scene opens.** There is no separate Starting View.
2. **Start goes through the shots like a slideshow.** Each shot waits for
   **Next**: shots have no time by default. Next on the last shot goes to the
   ending.
3. **The ending** is explore freely, drive the car or fly the helicopter. It is
   saved only when the author picks one. Otherwise Start uses today's rule: the
   car if there is one, else the helicopter, else explore.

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
| U5  | Author: let visitors drive or fly, with or without an introduction         | Yes, G7    |
| U6  | Presenter: talk over each view, moving on when ready, with traffic running | Yes, G3    |
| U7  | Visitor: press one button and understand the proposal                      | Names only |
| U8  | Visitor: take the camera at any time, then resume or replay                | Yes        |
| U9  | Owner of an old scene: it opens and starts as it did                       | Yes, G5    |
| U10 | Agent: do all of this, visibly and undoably                                | Yes        |
| U11 | Author: set timing, line shots up with a recording, export a video         | Later      |

## What the author sees

### The Story tab

A **Story** tab in the left panel, between Layers and Geospatial. It works like
the slide list in a presentation app.

![Story tab](design/start-and-shots/8-story-list.png)

- Rows: the shots, then **Add shot from current view**, then **After the last
  shot: Explore freely / Drive the car / Fly the helicopter**. With no ending
  picked, that row shows what will happen, marked as automatic.
- Shot 1 shows **Scene opens here**. Reordering changes where the scene opens,
  on purpose.
- Drag to reorder. Row menu: Update to current view, Play from here, Rename,
  Duplicate, Delete.
- A selected shot shows its properties in the **right panel**: preview, Update
  to current view, Go, captures and, later, timing.
- The ending row's properties hold the two scene settings: **Start
  automatically** and **Visitors can move the camera**.
- **Show shot locations** (markers and frustums in the viewport) stays.
- An old scene's Starting View appears as shot 1, though nothing is saved until
  the author edits the Story ([Old scenes](#old-scenes)).
- With no shots: one large **Add shot from current view** and a line saying
  that shot 1 is where the scene opens. (Suggested.)

### What goes away

- The `viewer-start` layer and its properties panel. The entity stays in old
  scenes that have not been converted, hidden from Layers.
- The "Start" badge, and **Set as Starting View** in the shot and View menus.
- The bottom Shots panel with its Play button and "Start button:" dropdown, and
  the film button in the action bar.
- The four-way start action `explore | shots | drive | fly`.

### Set as thumbnail

The thumbnail and the opening view stay one thing. **Set as thumbnail** updates
shot 1 to the captured view, or creates shot 1 if the scene has no shots. It is
one undo step, the shot keeps its name, and the message says that the opening
view changed. It counts as a Story edit, so it converts an old scene.

## What the visitor sees

![Visitor](design/start-and-shots/11-visitor-chapters.png)

1. The scene opens at shot 1, still, with **Start** in the middle. The button
   always says "Start".
2. Start: the scene goes live and the camera goes to shot 1, then waits. A bar shows the name, "2 of 3" and previous / next.
   Next glides to the next shot in 1 s.
3. Moving the camera takes over: the scene stays live, and **Resume** returns to
   the current shot.
4. Next on the last shot goes to the ending. **Replay** goes back to the first
   shot. No looping.

Pause has one meaning: it stops the whole scene. There is no separate pause for
shots, because nothing moves on by itself.

Stop or Escape returns an author to the editor and a visitor to the still scene.

| Case                | What happens                                                                            |
| ------------------- | --------------------------------------------------------------------------------------- |
| One shot            | Opens there; Start goes to the ending (G5)                                              |
| No shots            | Opens at the last saved editor view; Start goes to the ending, as today                 |
| Drive or fly ending | The vehicle takes the camera after the last shot, when the visitor presses Drive or Fly |
| Start automatically | The scene goes live at the first shot and waits there for Next                          |
| `?camera=` link     | The link's view wins over shot 1, as now.                                               |

A vehicle always waits for a press, however many shots there are. With two or
more, automatic start goes to shot 1 and the visitor reaches the vehicle through
Next. With one or none, Start would go straight to the vehicle, so the automatic
start setting is hidden.

The gallery makes `?camera=` links, to open a scene where an image was taken.
With **Start automatically** on as well, the scene goes live but the camera stays
on the link's view, and the bar offers Resume.

## Rules

- A moved camera never changes a shot until the author updates it.
- Every author action has an undoable command and a WebMCP equivalent.
- Old scenes open exactly where they open now, and loading, viewing or editing
  anything else in them never converts them.
- Hotspots stay separate from shots. A hotspot click takes over the camera.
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
    poses: [{ t: 0, cameraState }]  // position, rotation, zoom (vertical fov)
  }],
  ending: 'drive',                  // 'explore' | 'drive' | 'fly'; only when picked
  autoStart: true,                  // only when on (default false)
  freeLook: false,                  // only when off (default true)
}
```

Reserved for the next phase, saved only when the author sets them: `hold`
(seconds, after which the shot moves on by itself), `arrive` (`'cut'`; default
glide), `recordingTime` (a pinned recording moment) and `caption`. **A shot
without `hold` waits for Next.** That meaning is permanent once scenes are
saved.

**Fields this version does not know are kept** on save, in the story, its shots
and their poses, so an older tab cannot erase what a newer version added.

**A saved `shots` array, even an empty one, means the scene is converted.** So
the component is always written once the author has edited the Story, also when
the last shot is deleted or only `ending`, `autoStart` or `freeLook` is set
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

| What                     | Converted (has a `shots` array)                                  | Not converted                             |
| ------------------------ | ---------------------------------------------------------------- | ----------------------------------------- |
| Opening view             | shot 1, else `memory.cameraState`                                | `viewer-start`, else `memory.cameraState` |
| Auto start, fixed camera | the `shots` component, else the defaults                         | `viewer-start`, else the defaults         |
| Ending                   | `ending` if the scene supports it, else car, helicopter, explore | car, helicopter, explore                  |

Converting, as part of the first edit's single undo step:

- A Story edit is any change to the shots, the ending or the two scene settings,
  from the UI or WebMCP, and Set as thumbnail.
- The `viewer-start` pose (in world space) and fov become shot 1, "Opening
  view", its settings move across, and the entity is removed. Then the edit is
  applied. Undo restores the entity and removes the list.
- The entity is deleted rather than hidden, so a converted scene has nothing
  left over in Layers or in its data.
- No `viewer-start` entity: there is no view to move across.
- Until then, the Story tab and `listShots` show the Starting View as shot 1
  under a fixed id, so that edits can refer to it.

Production already turns an old default-snapshot pose into a `viewer-start`
entity at load (`migrateDefaultSnapshotToViewerStart`). It must skip converted
scenes. Otherwise every thumbnail would bring a `viewer-start` back at the next
load, and a deleted opening view would return.

Scenes saved on this branch, which are test scenes only: `startAction` `drive`
and `fly` carry over, and `shots` and `explore` become `ending: 'explore'`.
Shot 1 wins over any `viewer-start` left in them.

**Rolling back the release.** Unconverted scenes are unaffected. Converted ones
open at the last saved editor view, without their auto start and fixed camera
settings. If one is then edited in the old app, its shots are lost for good,
because a save writes only the components the app knows. The same happens if an
editor tab still running the old app saves a converted scene. The small release
that comes first in [Order of work](#order-of-work) saves the shots in both cases,
except from tabs opened before that release.

### Code

| Part                                      | Where                                                              |
| ----------------------------------------- | ------------------------------------------------------------------ |
| List operations, saved format, conversion | `src/tested/shot-model.js` and new functions beside it             |
| Component, mirrored into the store        | `src/aframe-components/shots.js`                                   |
| Every edit, for UI and tools alike        | `src/editor/lib/shots/shotActions.js` + `commands/ShotsCommand.js` |
| Playing                                   | `src/aframe-components/play/shot-player.js`                        |
| Thumbnails, markers                       | `src/editor/lib/shots/shotThumbnails.js`, `shotLocations.js`       |
| WebMCP tools ([webmcp.md](webmcp.md))     | `src/editor/lib/mcp/shotTools.js`                                  |

- **Camera owner:** visitor, shots, hotspot or vehicle, tracked separately from
  whether the simulation runs. Today `play-mode.action` is fixed for a session;
  it has to become "the shots, then the ending".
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
- **WebMCP:** remove `setStartingShot`; replace `setStartAction` with
  `setPlaySettings` (`ending`, `autoStart`, `freeLook`).

## Open gaps

Found by checking the design against the stories and the code. **Every answer
here is a proposal.** Missing numbers (G1, G2, G4, G10 to G13, G18 to G20, G22 to G25) are settled and
folded into the design above.

### Behaviour

**G3. Keys for presenters.** Waiting for Next lets a presenter hold a view with
traffic running. A keyboard shortcut is still missing, and the arrow keys
already fly the camera. _Proposal:_ Page Up and Page Down, which presentation
remotes usually send.

**G5. When Start appears, and one-shot scenes.**

- Many static scenes have a Starting View only because Set as thumbnail made
  one. Showing Start whenever there is a shot would give them a Start that does
  nothing. _Proposal:_ show it only if something is playable, as now, or if
  there are two or more shots.
- With one shot, today's Start glides back to the Starting View if the visitor
  has moved, unless a vehicle takes over. _Proposal:_ keep both behaviours, and
  show no shot bar.
- With several shots and nothing animated, Start changes only one thing: the bar
  appears. _Proposal:_ accept it, so that Start always comes first, and try it
  with a real visitor.

**G6. Deleting shot 1 moves the opening** to shot 2. _Proposal:_ accept it.

**G7. Handing over to the ending.**

- Car and helicopter start on `play-mode-start`. They need a later handover
  event, and their physics should load while the shots are shown.
- Race times read `simulationTime`, so time spent on the shots, now unlimited,
  would count towards a best time. Traffic depends on that clock, so it cannot
  be zeroed. Time the race from the handover.
- Next on the last shot should say what it does. _Proposal:_ it reads **Drive**
  or **Fly**. For explore there is nothing left to hand over, since the visitor
  can already move the camera, so Replay takes its place.
- _Proposal:_ the camera glides from the last shot (or the opening view) to the
  vehicle's camera instead of cutting to it.
- _Proposal:_ Reset restarts what is running now (the race, not the shots), and
  Replay goes back to the first shot.

**G9. What clicking a shot does.** The design has both "select" and a **Go**
button, and never says whether selecting moves the camera. _Proposal:_ clicking
a row selects it and goes there, as in a slide list. Clicking a marker only
selects. Go returns after looking around. Selecting a shot clears the selected
object and the reverse, so Delete has one target.

### Engineering

**G14. Glides ignore the clock.** The 1 s glide runs on wall-clock time, and the
prototype's player does nothing while paused. _Proposal:_ previous and next work
while paused, without resuming the scene.

**G15. #2052 describes a second storyboard,** stored as entities under
`#environment`. Update that issue to build on the `shots` component.

**G16. Narrow screens crop shots.** A pose stores the vertical field of view, so
a phone held upright loses the sides of a view composed on a laptop. Known limit
for now; test on a phone.

**G17. The mockups differ from the text.** They show 4 s timings, Hold and
Arrive fields, a Traffic field and the film button in this phase. The text wins.
They also show a skipped shot, which is no longer part of the design.

**G21. Timed and untimed shots together.** The timeline and video export need a
length for shots without `hold`. _Proposal:_ show and export them at 4 s without
saving it. Next phase.

## Order of work

**First, as its own small PR to production (#2234, merged, not yet deployed):** register `shots` as a plain
string component and clear it in `newScene()`, with no UI. The deployed app then
keeps shots it does not understand, so a rollback to it loses no shots, and
neither does a tab opened since. After a rollback, converted scenes still open at
the last saved editor view. The longer it is out before the Story tab, the fewer
older tabs remain.

PR #2233 should merge only after step 3: stopping earlier would ship a panel and
a start action that are about to be removed. (Proposed; the earlier plan
required only the saved format before merging.)

1. Saved format, reading order and conversion as pure functions with tests, not
   yet wired in.
2. Route every reader of `viewer-start` (load, Start, auto start, the camera
   lock) through the reading order above. Set as thumbnail writes shot 1, and
   the View menu item goes. Build the Story tab and the shot properties, with
   conversion on the first edit. Remove the bottom panel and Starting View UI.
3. Start steps through the shots, then the ending. The visitor's bar, Resume and
   Replay. Update the changelog, [focus-hotspots.md](focus-hotspots.md),
   [play-mode.md](agent-context/play-mode.md), [webmcp.md](webmcp.md) and
   `CLAUDE.md`.
4. Later PR: camera ownership cleanup, no visible change.
5. Next phase: timing fields, the timeline, recording pins, video export.

Needs a signed-in check by hand: cloud save and reload, an old scene that stays
unconverted after an unrelated edit, captures appearing under
a shot, and thumbnails over Google 3D Tiles.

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
nothing there; #2186), movement within a shot, per-shot layer visibility, and glides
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

## The branch today

The prototype, until steps 2 and 3 replace it (screenshots 1 to 7 in
`design/start-and-shots/`):

- A bottom Shots panel (`ShotsPanel/`), opened from the film button or View ›
  Shots, with its own Play.
- `viewer-start` is still the opening view. A shot links to it through `shotId`
  and counts as the start only while the two poses match.
- Start follows a saved `startAction`, resolved by
  `mode-manager.getStartAction()` (`src/tested/start-action.js`) and fixed per
  session as `play-mode.action`. Adding a second shot suggests `shots`.
- `shot-player` glides to each shot and holds it for 4 s of
  `scene-timer.simulationTime`. `ShotTourBar` offers Resume and Replay.
