# Tutorials

Three short tutorials teach the editor by having the user do the real thing in
their own scene. All three are under **Help → Tutorials**, where picking one
starts it, or starts it over; a tick marks the finished ones.

| Tutorial            | id         | Steps                                                                 |
| ------------------- | ---------- | --------------------------------------------------------------------- |
| Getting Started     | `basics`   | look around, change a lane, add something, move it, take a snapshot   |
| Add a Location      | `location` | open Geospatial, choose a place, try another base map, line up        |
| Capture & AI Render | `render`   | find a view, open the capture dialog, pick a style, generate, compare |

A scene without a street gets one more step first: add one. For Getting Started
an intersection doesn't count, as it has no lanes. If the street is gone when a
step needs it (a new scene, a reload), the strip asks for one again.

## How it behaves

- **A strip, not a tour.** The strip sits above the action bar and shows one
  step. Nothing is dimmed or locked, and a green outline marks the control the
  step needs. After 20 seconds on a step it adds a hint.
- **Doing it is what counts.** A step is ticked off by the action itself, in any
  order. There is no Next button. Undoing an edit doesn't count as making one.
- **The control may be out of sight.** With its panel hidden, or another tab or
  folder open, the strip first asks for that. A control scrolled out of view is
  scrolled into it, once, and the outline covers only the part that shows.
- **Dialogs.** The strip moves to the top, over the capture and location
  dialogs, when its tutorial works in them. It hides under every other dialog.
- **It ends on keeping the scene.** While the scene isn't saved, the finish says
  so and offers to save it, with sign-in first when signed out. Once it is saved
  it offers a share link instead. The other tutorials are offered either way.
- **One at a time, per device.** Progress is in `localStorage`
  (`3dstreet.tutorial`), so a reload resumes at the same step.

## Code

| File                                            | What it holds                                                                   |
| ----------------------------------------------- | ------------------------------------------------------------------------------- |
| `src/editor/lib/tutorials/definitions.js`       | The steps and when each is done (pure)                                          |
| `src/editor/lib/tutorials/signals.js`           | What the user did: from commands, or `signalAction()`                           |
| `src/editor/lib/tutorials/tutorialStore.js`     | The running tutorial, its events and the Sentry tag                             |
| `src/editor/lib/tutorials/audience.js`          | Who is offered Getting Started                                                  |
| `src/editor/components/elements/TutorialStrip/` | The strip; `guidance.js` picks text and target, `sceneState.js` reads the scene |

An edit made through a command needs no extra code: `signalsOfCommand` reads the
command. Anything else (turning the view, picking a render style) calls
`signalAction()` where it happens.

A marked control carries `data-tutorial="<name>"`. When you move or replace one,
keep the attribute, or the outline silently disappears. Something shown over a
dialog that belongs with it carries `data-keeps-modal-open`, so clicking it does
not close the dialog.

## Who is offered it

A device that never opened 3DStreet before is put in the `tutorial` or `control`
group, half each, on its first visit. Everyone else is `returning`, and never
sees a tutorial they didn't ask for. Getting Started opens on its own for the
`tutorial` group once they are looking at a scene of their own, on a screen at
least 1120 px wide with a mouse or trackpad. That includes arriving with a
Streetmix or StreetPlan link; for Streetmix the first step says so. Accounts
older than a day are left out.

Both groups send `tutorial_eligible` at that moment, so compare them from that
event on. Every event carries `tutorial_group`.

The [status bar](status-bar.md) hides while a tutorial runs: the strip takes its
place.

## Events

`tutorial_eligible`, `tutorial_started` (`source`: `auto`, `help`, `next`),
`tutorial_step_completed` (`step`, `seconds`), `tutorial_skipped` (`step`),
`tutorial_finished`, `tutorial_next_clicked` (`next`: `save`, `share`, or a
tutorial). Errors in Sentry carry the
tag `tutorial_step`, such as `basics:lane`.

## The free download

Getting Started ends on a picture to download. That one download skips the
upgrade dialog, once per device. The picture keeps its watermark, and the next
download opens the dialog as usual.
