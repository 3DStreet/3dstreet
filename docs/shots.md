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

| #   | Story                                                                          | Covered?    |
| --- | ------------------------------------------------------------------------------ | ----------- |
| U1  | Author: save a view and return to it exactly                                   | Yes         |
| U2  | Author: choose where the scene opens                                           | Yes, G6     |
| U3  | Author: arrange views into a walkthrough and try it as a visitor would         | Yes         |
| U4  | Author: keep views only for captures and renders, without visitors seeing them | By skipping |
| U5  | Author: let visitors drive or fly, with or without an introduction             | Yes, G7     |
| U6  | Presenter: talk over each view, moving on when ready, with traffic running     | Yes, G3     |
| U7  | Visitor: press one button and understand the proposal                          | Names only  |
| U8  | Visitor: take the camera at any time, then resume or replay                    | Yes         |
| U9  | Owner of an old scene: it opens and starts as it did                           | Yes, G5     |
| U10 | Agent: do all of this, visibly and undoably                                    | Yes         |
| U11 | Author: set timing, line shots up with a recording, export a video             | Later       |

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
- A shot marked **Skip when playing** stays in the list, dimmed. It is how
  an author keeps shots made only for captures away from visitors.
- Drag to reorder. Row menu: Update to current view, Play from here, Rename,
  Duplicate, Delete.
- A selected shot shows its properties in the **right panel**: preview, Update
  to current view, Go, Skip when playing, captures and, later, timing.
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
- **Set as thumbnail** moving where the scene opens.

## What the visitor sees

![Visitor](design/start-and-shots/11-visitor-chapters.png)

1. The scene opens at shot 1, still, with **Start** in the middle. The button
   always says "Start".
2. Start: the scene goes live and the camera goes to the first shot that is not
   skipped, then waits. A bar shows the name, "2 of 3" and previous / next.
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
| Shot 1 skipped      | Opens on shot 1; Start glides to shot 2. Recommended, not confirmed                     |
| Drive or fly ending | The vehicle takes the camera after the last shot. Such scenes never start automatically |
| Start automatically | The scene goes live at the first shot and waits there for Next                          |
| `?camera=` link     | The link's view wins over shot 1, as now                                                |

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
    poses: [{ t: 0, cameraState }], // position, rotation, zoom (vertical fov)
    skip: true                      // only when skipped
  }],
  ending: 'drive',                  // 'explore' | 'drive' | 'fly'; only when picked
  autoStart: true,                  // only when on (default false)
  freeLook: false,                  // only when off (default true)
  captures                          // shot id -> linked assets
}
```

Reserved for the next phase, saved only when the author sets them: `hold`
(seconds, after which the shot moves on by itself), `arrive` (`'cut'`; default
glide), `recordingTime` (a pinned recording moment) and `caption`. **A shot
without `hold` waits for Next.** That meaning is permanent once scenes are
saved.

Why there: `api/snapshot.js` rewrites all of `memory`, so a thumbnail save could
drop shots, and `getElementData` never saves the children of `#environment`.
`newScene()` reuses `#street-container`, so it must remove the component.

### Old scenes

**An old scene is converted only by the author's first Story edit, never at
load.** A save replaces the scene's whole `data` field, any edit triggers an
autosave, and the repository has no version history for scenes. Converting at
load would rewrite a scene for good when its owner moves a tree.

Reading, in this order:

| What                     | Source                                                                   |
| ------------------------ | ------------------------------------------------------------------------ |
| Opening view             | shot 1, else the `viewer-start` entity, else `memory.cameraState`        |
| Auto start, fixed camera | the `shots` component, else the `viewer-start` entity, else the defaults |
| Ending                   | `ending` if the scene supports it, else car, helicopter, explore         |

Converting, as part of the first edit's single undo step:

- A Story edit is any change to the shots, the ending or the two scene settings,
  from the UI or WebMCP. Linking a capture is not one.
- The `viewer-start` pose (in world space) and fov become shot 1, "Opening
  view", its settings move across, and the entity is removed. Then the edit is
  applied. Undo restores the entity and removes the list.
- No `viewer-start` entity: there is nothing to convert.
- Until then, the Story tab and `listShots` show the Starting View as shot 1
  under a fixed id, so that edits can refer to it.

Production already turns an old default-snapshot pose into a `viewer-start`
entity at load (`migrateDefaultSnapshotToViewerStart`). That stays as it is.

Scenes saved on this branch, which are test scenes only: `startAction` `drive`
and `fly` carry over, and `shots` and `explore` become `ending: 'explore'`.
Shot 1 wins over any `viewer-start` left in them.

**Rolling back the release.** Unconverted scenes are unaffected. Converted ones
open at the last saved editor view, without their auto start and fixed camera
settings. If one is then edited in the old app, its shots are lost for good,
because a save writes only the components the app knows. The same happens if an
editor tab still running the old app saves a converted scene. See G19.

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
- **Undo:** one command holds the list before and after. Captures are not part
  of it, so undo cannot drop them.
- **Captures:** an asset made while the view is the active shot stores its
  `shotId` and pose, and the shot links the newest 20.
- **Thumbnails** are redrawn from the poses, never saved (scene documents have a
  size limit), and only while the list is visible.
- **Markers** live in `inspector.sceneHelpers`, which captures already hide.
- **Orthographic views:** `controls.focusCameraState` does nothing there, so
  emit `cameraperspectivetoggle` first.
- **WebMCP:** remove `setStartingShot`; replace `setStartAction` with
  `setEnding`; add skipping.

## Open gaps

Found by checking the design against the stories and the code. **Every answer
here is a proposal.** Missing numbers (G1, G2, G4, G13, G18) are settled and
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
  there is an unskipped shot other than the opening one.
- With one shot, today's Start glides back to the Starting View if the visitor
  has moved, unless a vehicle takes over. _Proposal:_ keep both behaviours, and
  show no shot bar.
- With several shots and nothing animated, Start changes only one thing: the bar
  appears. _Proposal:_ accept it, so that Start always comes first, and try it
  with a real visitor.

**G6. The opening view is easy to lose.** Set as thumbnail no longer pins it, so
a scene with no shots opens wherever the author last saved. Deleting shot 1 also
moves the opening to shot 2. _Proposal:_ accept both. After Set as thumbnail in
a scene with no shots, say where it opens and offer **Add shot**.

**G7. Handing over to the ending.**

- Car and helicopter start on `play-mode-start`. They need a later handover
  event, and their physics should load while the shots are shown.
- Race times read `simulationTime`, so time spent on the shots, now unlimited,
  would count towards a best time. Traffic depends on that clock, so it cannot
  be zeroed. Time the race from the handover.
- Next on the last shot should say what it does. _Proposal:_ it reads **Drive**
  or **Fly**. For explore there is nothing left to hand over, since the visitor
  can already move the camera, so Replay takes its place.
- _Proposal:_ Reset restarts what is running now (the race, not the shots), and
  Replay goes back to the first shot.

**G9. What clicking a shot does.** The design has both "select" and a **Go**
button, and never says whether selecting moves the camera. _Proposal:_ clicking
a row selects it and goes there, as in a slide list. Clicking a marker only
selects. Go returns after looking around. Selecting a shot clears the selected
object and the reverse, so Delete has one target.

**G20. Captures before conversion.** A capture links to a shot by id, but an old
scene's shot 1 is not saved yet, and linking must not convert the scene.
_Proposal:_ do not link it. The asset still exists in the gallery.

### Engineering

**G10. New fields are dropped by older code.** `readShots` keeps only id, name
and pose. Once this ships, a tab without the next phase's code would erase
timing and captions on save. _Proposal:_ keep unknown fields from this PR on.

**G11. Scene settings without shots.** `stringifyStoryboard` saves nothing when
there are no shots, captures or start action. It must also count `autoStart`,
`freeLook` and `ending`.

**G12. Deleted opening views could come back.** Conversion removes the
`viewer-start` entity, so keep writing `memory.viewerStartMigrated`. Otherwise
the old snapshot pose returns at the next load, after the author deleted it.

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

**G19. Losing shots to older code.** After a rollback, or from a tab opened
before the release, the old app drops the `shots` component on save (see
[Old scenes](#old-scenes)). This cannot be fixed in code that is already
deployed. _Proposal:_ release reading and keeping the component first, a few
days before the Story tab, so that any rollback lands on a version that keeps
it.

**G21. Timed and untimed shots together.** The timeline and video export need a
length for shots without `hold`. _Proposal:_ show and export them at 4 s without
saving it. Next phase.

## Order of work

PR #2233 should merge only after step 3: stopping earlier would ship a panel and
a start action that are about to be removed. (Proposed; the earlier plan
required only the saved format before merging.)

1. Saved format, reading order and conversion as pure functions with tests, not
   yet wired in.
2. Route every reader of `viewer-start` (load, Start, auto start, the camera
   lock) through the reading order above, and stop Set as thumbnail and the View
   menu from writing it. Build the Story tab and the shot properties, with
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

Also deferred: movement within a shot, per-shot layer visibility, and glides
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
a switch to turn off playing the shots (skipping covers it), and converting old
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
