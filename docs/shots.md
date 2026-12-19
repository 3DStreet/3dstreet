# Shots (#2230)

> **Being redesigned.** [design/start-and-shots/DECISION.md](design/start-and-shots/DECISION.md)
> records the agreed model (shot 1 opens the scene, no Starting View, Start
> plays the shots then an ending, a Story tab instead of the bottom panel) and
> wins where this file disagrees. Update this file as the code changes.

An ordered list of named camera views saved with a scene, shown in the Shots
panel at the bottom of the editor (action bar or View › Shots) and edited by
agents through the same actions (tools in [webmcp.md](webmcp.md)).

| Part                                                 | File                                                                 |
| ---------------------------------------------------- | -------------------------------------------------------------------- |
| List operations, saved format (pure)                 | `src/tested/shot-model.js`                                           |
| `shots` component, mirrored into the store           | `src/aframe-components/shots.js`                                     |
| Every edit, activation, starting shot, capture links | `src/editor/lib/shots/shotActions.js` + `commands/ShotsCommand.js`   |
| Thumbnails, camera markers                           | `src/editor/lib/shots/shotThumbnails.js`, `shotLocations.js`         |
| Playing the shots, start action                      | `play/shot-player.js`, `src/tested/start-action.js`                  |
| Panel, WebMCP tools                                  | `src/editor/components/elements/ShotsPanel/`, `lib/mcp/shotTools.js` |

## What already exists

| Mechanism                                                 | Where the pose lives                         | Role with shots                         |
| --------------------------------------------------------- | -------------------------------------------- | --------------------------------------- |
| Starting View (`viewer-start` entity, pinned in Layers)   | entity transform + `fov`                     | Stays the only start pose               |
| View › Set as Starting View, Set To Current View          | write that entity                            | Unchanged                               |
| Capture & Render › Set as thumbnail                       | `memory.snapshots` + moves the Starting View | Unchanged; works from a shot            |
| Automatic scene thumbnail on save                         | none (current view, until `thumbnailLocked`) | Unchanged                               |
| Autosaved editor pose                                     | `memory.cameraState`                         | Fallback when there is no Starting View |
| Gallery assets and AI renders                             | `metadata.cameraState`                       | The pose at capture time, plus `shotId` |
| `focus-camera-pose`                                       | entity-relative                              | Not used                                |
| `getCameraPose` / `setCameraPose` / `captureView` (#2226) | none                                         | Reuse for tools and thumbnails          |

## Decisions

- **Storage: a `shots` component on `#street-container`**, holding the list as
  JSON (`{ shots, captures, startAction }`). A shot is `{ id, name, poses: [{ t: 0,
cameraState }] }`: one pose today, room for timed ones. Not `memory`: `api/snapshot.js` rewrites all of `memory` from its own
  read, so a thumbnail save could drop shots, and the JSON export lets the
  cloud copy of `memory` win. Not entities under `#environment` as #2052
  proposes: `getElementData` never saves that node's children.
  `newScene()` reuses `#street-container`, so it must remove the component.
- **Undo:** one command holding the list before and after. Links to captures
  are not part of it, so an undo cannot drop them.
- **Starting view:** "Set as starting view" writes the `viewer-start` entity
  and records the shot in a new `shotId` property. A shot shows as the start
  only while `shotId` matches and the poses are equal, so moving the Starting
  View any other way unlinks it without extra bookkeeping.
  - Updating the linked shot moves the Starting View in the same undo step.
  - Deleting it clears `shotId` and leaves the Starting View where it is.
- **Old scenes:** no shots are created. The Starting View, and its migration
  from the default snapshot, work as before.
- **Thumbnails are regenerated, not stored** (the scene document has a size
  limit): render the pose offscreen with `renderPass` from
  `geo/diagnosticCapture.js`, only while the panel is open.
- **Panel:** docked at the bottom between the side panels, over the canvas as
  they are; raise the action bar, compass and context docks (`Main.jsx`) by its
  height. Toggle from the action bar and the View menu.
- **Shot locations:** markers and frustums go in `inspector.sceneHelpers`,
  which every capture path already hides. Clicking one selects its card and
  does not move the camera.
- **Activating** uses `controls.focusCameraState`, which does nothing under an
  orthographic camera: emit `cameraperspectivetoggle` first.
- **Per-shot layer visibility:** deferred.

- **Captures:** a snapshot or AI render made while the view still is the active
  shot stores `shotId` and its camera state on the asset, and is linked from the
  shot with that pose (the newest 20), so later edits of the shot do not change
  the record. A render whose dialog is closed before it finishes is linked only
  from the asset's metadata.

## Playing shots

Playing the shots is an ordinary play session (the scene is live: traffic,
hotspots) in which the shots own the camera. `shot-player`
(`src/aframe-components/play/shot-player.js`) glides to each shot, holds it 4 s
of `scene-timer.simulationTime` (so Pause pauses both), and goes on.

- **One owner of the camera.** Features that add up (traffic, replay, hotspots)
  stay automatic. Who gets the camera is the scene's **start action**:
  `explore`, `shots`, `drive` or `fly` (`src/tested/start-action.js`), resolved
  by `mode-manager.getStartAction()` and fixed for a session as
  `play-mode.action`. A feature that takes the camera must check that on
  `play-mode-start`, not look for its own entities.
- **Chosen, not inferred.** The choice is `startAction` in the `shots`
  component. Scenes without one keep the old rules (car, helicopter, explore);
  do not add to those. The editor suggests `shots` when a second shot is added
  to a scene with no choice and no vehicle, inside that undo step.
- **Taking over:** anything else that moves the camera (a drag, a hotspot)
  stops the shots; the scene stays live and the viewer's shot bar offers
  Resume. After the last shot the camera is the visitor's, with Replay. No loop.
- The Shots panel's Play previews the shots whatever the start action is, from
  the editor, and Stop returns there.
- Hold and glide are defaults. When shots get their own timing, save a value
  only where the author changed it.

## Deferred

Per-shot duration and transition (glide or cut; a glide is a straight line and
can cross a building), movement within a shot, video export, per-shot layer
visibility.
