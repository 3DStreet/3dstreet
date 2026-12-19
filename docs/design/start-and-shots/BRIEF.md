# Design brief: Start, shots and the starting view

> **Decided:** see [DECISION.md](DECISION.md), which settles the open questions
> below and wins where the two disagree.

Written 2026-12-19 as the handoff from building #2230 (branch
`feat/shots-panel-2230`, PR #2233) to a design session. Everything described
here as "today" works on that branch. Screenshots in this folder show it.

## The job

Explore several genuinely different designs, compare them, and agree on one. **Design only: do not change application code.** The current build
is a working prototype to learn from, not a layout to protect.

Solve these together, because each constrains the others:

1. **What happens when someone presses Start,** and how the author controls it.
2. **Shots:** making, arranging, updating and playing camera views.
3. **The starting view:** where the scene opens, and where that is edited.
4. **Where the controls live:** which panels exist, what opens them, what they
   cover, and how they relate to Layers, Properties and the toolbars.

## Who it is for

- **Author, building:** a planner or designer arranging a street, not a 3D
  artist or video editor.
- **Author, telling the story:** the same person later, turning the scene into
  a walkthrough for a meeting or a shared link.
- **Visitor:** opens a link, often signed out, and has never seen 3DStreet.
- **Agent:** does everything the author can, through WebMCP, while the author
  watches.

Expected order: analysis first, then assembling the narrative for a
presenter.

## Feedback so far

From using the prototype, paraphrased unless quoted:

- Is the first shot the same as the Starting View? (It is not, and that was not
  clear.)
- "As a user it's also not clear ... what do the shots do? like after I make
  shots ... then what?"
- Without Play it is not a complete product.
- Start's behaviour already depends on what is in the scene (a vehicle,
  animated traffic), and shots add one more automatic rule: "At what point do we
  need to make play behavior explicit options?"
- Keep the button's label as "Start". Changing it made it "hard to instruct
  people".
- With "Explore freely" chosen, the Start button was missing. (Fixed.)
- On the Starting View: "very confusing to have that be a separate feature, show
  up on the scene graph and not the shots panel", with the play settings (free
  look, auto start) hidden inside it.
- No looping. Replay at the end is enough.
- A video is the shots played through, with default durations and movement until
  the author sets them.

## Today, in the editor

| What                                                                                              | Where                                                                              | Screenshot |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------- |
| Start (only when the scene has something to start)                                                | Top centre, beside panel toggle and Capture & Render                               | 1, 3       |
| Open / close Shots                                                                                | Film button in the bottom action bar; View › Shots                                 | 1, 4       |
| Shots panel                                                                                       | Bottom, over the canvas, between the side panels (168 px high)                     | 1          |
| Play, "Start button:" dropdown, Show shot locations                                               | Shots panel header                                                                 | 1          |
| Update, Set as Starting View, Capture & Render, Captures, Rename, Duplicate, Move, Delete         | Each card's menu. Update also appears on the card when the camera has moved off it | 1          |
| The shot the scene opens at                                                                       | "Start" badge on its card                                                          | 1          |
| Starting View                                                                                     | Pinned first in Layers; an entity with a gizmo                                     | 1, 2       |
| Preview Start, Set To Current View, what Start does (again), auto start, field of view, free look | Properties, with the Starting View selected                                        | 2          |
| Set as Starting View                                                                              | View menu, and a shot card's menu                                                  | 4          |
| Set as thumbnail (also moves the Starting View)                                                   | Capture & Render dialog                                                            |            |

## Today, for a visitor

1. The scene opens at the Starting View and is still. A large **Start** sits in
   the middle (screenshot 7).
2. Start makes the scene live (traffic, hotspots) and gives the camera to one of
   four: the visitor (`explore`), the `shots`, a car (`drive`), a helicopter
   (`fly`).
3. While shots play, a bar shows the name, "2 of 3" and previous / next
   (screenshot 5). Each shot holds 4 s, with a 1 s glide between them.
4. Moving the camera takes over: the shots stop, the scene stays live, and
   **Resume shots** appears (screenshot 6). After the last shot the visitor has
   the camera, with **Replay**.
5. Pause, Reset and Stop sit above that bar. Stop or Escape returns an author to
   the editor, and a visitor to the still scene.

Other things that share this space: hotspot cards (bottom left), the Visitor
Build palette (bottom centre), driving and flying controls (top right), and
embeds (`?embed=true`, no header or Edit).

## Known problems

- "Start" means three things: the button, the badge on a card, and the Starting
  View.
- There are two ways to play shots in the editor: Start, and Play in the panel.
- What Start does is set in two places.
- The Starting View's properties show a raw `ShotId`, and a Scale that does
  nothing.
- A shot and the Starting View can hold the same pose. They are linked, but
  moving the Starting View with its gizmo quietly breaks the link.
- Setting a thumbnail moves the Starting View, which is easy to miss.
- The Shots panel covers the canvas, and the title, toggle and dropdown crowd
  its header on a laptop.
- An AI render whose dialog is closed early is missing from its shot's captures.

## Settled

Do not reopen these without a strong reason; say so if you have one.

- The button says "Start", always.
- What Start does is an explicit, saved choice for the whole scene. Scenes with
  no saved choice keep the old rules: car, then helicopter, then explore.
- Only one thing owns the camera. Traffic, sensor replay and hotspots run
  alongside it.
- Playing shots is a normal play session, not a separate mode.
- Moving the camera takes over without stopping the scene. No looping.
- A moved camera never changes a shot until the author updates it.
- Old scenes must open exactly where they open now.

## Open

- Does the Starting View become one of the shots, the first shot, or a separate
  thing presented differently? Does it leave Layers?
- What happens to it in a scene with no shots, or when its shot is deleted?
- Where do scene-wide Start settings live (what Start does, auto start, free
  look)?
- Does the author need both Start and a Play for shots?
- Is a bottom panel right? Should it push the canvas up instead of covering it?
  What closes or gives way when space is short?
- Should setting a thumbnail still move the starting view?
- Is field of view a property of a shot? Is losing the Starting View's gizmo and
  typed position acceptable?
- How does an author discover any of this without being told?

**One proposal so far, not agreed.** The scene opens at whichever shot has a
badge; the Starting View layer goes away; a "Start settings" button in the Shots
panel holds what Start does, auto start and free look; existing Starting Views
become a shot on load. Include it as one option and test it against others. Do
not treat it as the default.

## Must leave room for

None of this is to be designed in detail, but a design that blocks it is wrong.

- **Per-shot timing:** duration, glide or cut, then movement within a shot.
- **Video export:** the same sequence, rendered to a file (#2052).
- **A traffic recording timeline:** play, speed and scrubbing over a recorded
  session. It may share the bottom area with shots, and visitors need it too. A
  shot could be pinned to a moment in the recording. A shot's own time and the
  recording's time are different clocks.

## Constraints

- Side panels are 370 px wide each. At 1280 px wide, 540 px is left between
  them. Check every option at 1280 x 800.
- The canvas is not resized today; panels lie over it. Resizing is possible but
  new, and a canvas resize blanks splat scenes for a frame.
- Text ships in English, Spanish, Brazilian Portuguese and French, so labels
  need room to grow.
- Anything an author can do needs an undoable command and a WebMCP equivalent.

## Working rules

- Mockups before code. Start from a simple, well-known interface pattern, with
  one primary question per screen.
- Prefer the smallest design that solves the problem, and say what each option
  costs.

## Where to look

- [docs/shots.md](../../shots.md): how it is built, and why.
- [docs/focus-hotspots.md](../../focus-hotspots.md): Starting View and hotspots.
- [docs/agent-context/play-mode.md](../../agent-context/play-mode.md): play mode
  and the viewer.
- `src/editor/components/elements/ShotsPanel/`, `ShotTourBar/`, `StartAction/`,
  `ViewerStartSidebar.jsx`; `src/editor/components/scenegraph/Toolbar.jsx` (the
  visitor's controls).
- Issues #2230 (this feature) and #2052 (video), PR #2233.
- To run it: `npm start`, then http://localhost:3333.
