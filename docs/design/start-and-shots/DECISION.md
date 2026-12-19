# Decision: Start, shots and the starting view (#2230)

Agreed 2026-12-19 in a design session. It settles the questions
[BRIEF.md](BRIEF.md) left open. Where the two disagree, this file wins; BRIEF.md
stays as the record of what was asked and why. This file stands on its own: a
session continuing #2230 needs nothing else from that design work.

The mockups are in this folder: `8-story-list.png`, `9-story-with-timeline.png`,
`10-bottom-strip-rejected.png` and `11-visitor-chapters.png`. The full design
canvas (four directions compared, then this one) is a private Claude artifact
belonging to the project owner. Ask them for it if you need more than these
images.

## The model in one paragraph

A scene has one ordered list of **shots** and an **ending**. **Shot 1 is where
the scene opens**: there is no separate Starting View, no badge and no cover.
**Start plays the shots in order, then hands over to the ending**: the visitor
explores (default), drives the car or flies the helicopter. Each of those owns
the camera in turn, never two at once. Traffic, sensor replay and hotspots run
alongside, as now.

## What the author sees

### The Story tab (this phase)

A **Story** tab in the left panel, between Layers and Geospatial
(`8-story-list.png`). It works like a slide list in a presentation app, which is
less daunting for non-technical users than a timeline.

- Rows top to bottom: the shots, an **Add shot from current view** row, and a
  last row **After the last shot: Explore freely / Drive the car / Fly the
  helicopter** (a dropdown).
- Shot 1 shows **Scene opens here**. Reordering changes where the scene opens,
  on purpose. To open elsewhere, drag another shot to the top.
- A shot marked **Skip when playing** stays in the list, dimmed, labelled
  "Skipped when playing" (for example, shots kept only for captures or renders).
- Drag to reorder. Each row's menu: Update to current view, Play from here,
  Rename, Duplicate, Delete.
- Selecting a shot shows its properties in the **right panel**, like any
  object: preview, Update to current view, Go, **Skip when playing**, its
  captures and, once they exist, its timing fields (Hold, Arrive by). Nothing
  sits in a popover or in a second place.
- Selecting the ending row shows the two scene settings in the right panel:
  **Start automatically** and **Visitors can move the camera**.
- Shot markers in the viewport (today's "Show shot locations") stay.
- Optional: a total at the top of the list, such as "3 shots · 14 s".

### The timeline drawer (next phase)

Deferred, but the design is agreed so this phase doesn't block it
(`9-story-with-timeline.png`).

- A drawer **the full width of the window**, under both side panels, which get
  shorter while it is open. The 540 px between the panels at 1280 px is too
  narrow to show time.
- It opens only when time matters: Preview, a scene with a traffic recording,
  editing a shot's timing, or Export video. Otherwise the bottom of the screen
  stays empty.
- Tracks: **Shots**, in the story's time, with each block as long as its shot
  and the ending block after the last one. **Recording**, in the recording's
  time. A shot can be **pinned** to a moment in the recording ("Bike lane starts
  at recording 0:42"). Between pins the recording plays on at normal speed. The
  two clocks stay separate, and the pins show how they line up.
- The list and the drawer show the same shots with one selection. Order is
  changed in the list; length is dragged in the drawer.
- Rejected: a bottom strip that is both the story and the timeline
  (`10-bottom-strip-rejected.png`). It is always on screen, uses 200 px of an
  800 px laptop screen, looks technical on day one, and short shots get cards
  too narrow for their names.

## What the visitor sees

`11-visitor-chapters.png`.

1. The scene opens at shot 1, still, with **Start** in the middle. The button
   always says "Start".
2. Start: the scene goes live and the shots play. The shot bar shows the name,
   "2 of 3" and previous/next. With a recording, it becomes one bar with the
   shots as chapters, and the traffic time appears only as a number. The visitor
   never sees two clocks.
3. Moving the camera takes over: the shots stop, the scene stays live, and
   **Resume** appears.
4. After the last shot comes the ending, with **Replay**. There is no looping.

Edge cases:

- **One shot:** the scene opens there, and Start goes straight to the ending.
- **No shots:** the scene opens at the last saved editor view
  (`memory.cameraState`). Start runs any traffic and lets the visitor explore.
  That view moves with every save, so an empty Story tab should push
  **Add shot** hard.
- **First shot skipped:** allowed (recommended, not yet confirmed). The scene
  opens on shot 1 and Start glides on to shot 2. That gives a cover for free,
  with no cover concept.
- **Drive or fly ending:** the vehicle takes the camera after the last shot.
  "Shots, then drive" becomes possible, which it wasn't before.
- Drive and fly scenes never start automatically (unchanged).

## What goes away

- The `viewer-start` entity as a layer pinned in Layers, with its properties
  panel: Preview Start, Set To Current View, the raw `ShotId`, a Scale that did
  nothing, and the second copy of what Start does.
- The "Start" badge on a shot, **Set as Starting View** (shot menu and View
  menu), and the link between a shot and the Starting View.
- The bottom Shots panel, its **Play** button, its "Start button:" dropdown and
  the film button in the action bar. Leave the space empty for the timeline
  drawer.
- The four-way start action `explore | shots | drive | fly`. It is replaced by
  the ending.
- **Set as thumbnail** no longer moves where the scene opens. The thumbnail is
  only the thumbnail.

## Unchanged

- The button always says **Start**. No looping; Replay at the end.
- Hotspots stay separate from shots. A hotspot click is another way of taking
  over the camera.
- Playing the shots is a normal play session, not a separate mode. Stop or
  Escape returns an author to the editor and a visitor to the still scene.
- A moved camera never changes a shot until the author updates it.
- Every author action has an undoable command and a WebMCP equivalent.
- Old scenes open exactly where they open now.

## Reopened from the brief's "Settled" list

"What Start does is an explicit, saved choice" becomes "the ending is an
explicit, saved choice, and the shots always play first". The choice is still
explicit, saved and in one place. What changed is its shape.

## Saved format (settle before PR #2233 merges)

Today the `shots` component on `#street-container` holds
`{ shots, captures, startAction }`, with each shot `{ id, name, poses: [{ t: 0,
cameraState }] }` (`src/tested/shot-model.js`, `parseStoryboard` /
`stringifyStoryboard`). `cameraState` already carries `position`, `rotation`
and `zoom` (vertical field of view), so a shot already includes its lens.

Proposed:

```js
{
  shots: [
    {
      id, name,
      poses: [{ t: 0, cameraState }],  // unchanged; room for movement within a shot
      skip: true,                      // only when skipped
      hold: 6,                         // seconds; only when changed from the default (4)
      arrive: 'cut',                   // 'glide' | 'cut'; only when changed (default glide)
      recordingTime: 42                // next phase: pin to a recording moment
    }
  ],
  ending: 'explore',                   // 'explore' | 'drive' | 'fly'
  autoStart: false,                    // moved from viewer-start
  freeLook: true,                      // "Visitors can move the camera", moved from viewer-start
  captures                             // unchanged
}
```

- Save a timing value only where the author changed it. Defaults apply
  otherwise.
- `startAction` is dropped. PR #2233 hasn't merged, so no production scene has
  one; scenes saved on the branch can map `shots`/`explore` to
  `ending: 'explore'` and `drive`/`fly` to the same value.
- A missing `ending` means a scene saved before this change: see the next
  section.

## Old scenes (migration at load)

Production scenes have no shots yet, so migration only has to handle the
Starting View and the old automatic rules.

- **A `viewer-start` entity** (including one synthesized from the default
  snapshot by `migrateDefaultSnapshotToViewerStart`, `json-utils_1.1.js`)
  becomes **shot 1**, named "Opening view", with its pose and fov. Its
  `autoStart` and `freeLook` move to the scene settings. The entity is not
  written back on the next save. If the scene already has shots and shot 1 has
  the same pose, nothing is added. Old Start glided to the Starting View before
  anything else, so adding it as shot 1 reproduces the old behaviour.
- **No Starting View:** no shot is created, and the scene opens at
  `memory.cameraState` as now.
- **No saved ending:** resolve the old rule (a drivable car → `drive`, else a
  helicopter → `fly`, else `explore`) once the scene's entities have loaded,
  and save it with the next save. The old "drive wins" behaviour (a car scene
  ignores its Starting View on Start) now follows on its own: one shot means
  Start goes straight to the ending.
- Hold the migration in pure, tested functions under `src/tested/`, next to
  `shot-model.js`.

## Code direction

- **Saved data:** one ordered list of shots plus its ending (above). All edits
  go through `src/editor/lib/shots/shotActions.js` and `ShotsCommand`, as now.
- **The camera is a pure function of the story's time.** Given the shots, their
  holds and arrivals, and a time t, return the camera state. Playback
  (`play/shot-player.js`), dragging the playhead in the timeline and video
  export (#2052) all call the same function. The player only advances t on
  `scene-timer.simulationTime`.
- **One owner of the camera at a time** (visitor, shots, hotspot or vehicle),
  kept separate from whether the simulation is running. Today that is
  `mode-manager.getStartAction()` and `play-mode.action`; it becomes "the shots
  first, then the ending".
- **Selection:** the selected shot lives in the store, not inside the list
  component, so the timeline drawer can share it later.
- **WebMCP** (`src/editor/lib/mcp/shotTools.js`): keep
  `listShots / createShot / activateShot / updateShot / duplicateShot /
  reorderShot / deleteShot`. Remove `setStartingShot`, because reordering does
  that job. Replace `setStartAction` with `setEnding`. Add skipping (an
  `updateShot` field or `setShotSkip`), and later the timing fields.
- **Docs to update with the code:** `docs/shots.md`, the Starting View sections
  of `docs/focus-hotspots.md`, `docs/agent-context/play-mode.md`,
  `docs/webmcp.md`, and the Shots paragraph in `CLAUDE.md`.

## Suggested order of work

1. Saved format, migration and its tests, before PR #2233 merges.
2. The Story tab and shot properties in the right panel; remove the bottom
   panel and the Starting View UI.
3. Start = the shots, then the ending; the visitor's shot bar with Resume and
   Replay.
4. A later PR with no visible change: clean up camera ownership.
5. Next phase: timing fields, the timeline drawer, the recording track and its
   pins, video export.

## Still open

- Whether the first shot can be skipped (recommended: yes, see above).
- The label and placement of the two scene settings. The proposal is the
  ending row's properties; an alternative is the Story tab's header.
- What the Story tab shows with no shots: suggested, one large **Add shot from
  current view** and a line explaining that shot 1 is where the scene opens.
- An AI render whose dialog is closed early is still missing from its shot's
  captures (a known bug, unrelated to this design).
