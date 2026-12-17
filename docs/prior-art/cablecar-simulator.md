# San Francisco Cable Car Simulator (RaemondBW/cablecar-simulator)

[Prior-art index](README.md)

- **Repo:** https://github.com/RaemondBW/cablecar-simulator (Raemond
  Bergstrom-Wood). Play at https://raemond.com/cablecar-simulator/. It also
  builds as one offline HTML file with every texture and sound embedded.
- **Read at:** `e9e563f` (2026-12-16), 12 commits since 2026-12-14, one
  author. The history is squashed into large commits, so it says little
  about how the work was done. We read the README, `TEXTURES.md`, the audio
  credits, the route and centreline builder (`src/lines.js`), the track and
  switch geometry (`src/track.js`), the physics and derailment checks
  (`src/simulation.js`), street frontage (`src/architecture.js`
  `frontage`/`streetscape`), street traffic (`src/streetTraffic.js` `steer`),
  signals (`src/traffic.js`) and the standalone build
  (`scripts/standalone.mjs`). We skimmed `city.js` and `mesh.js`. We played
  nothing and ran no tests.
- **License:** **ISC in `package.json` only, no LICENSE file.** ISC is
  permissive (MIT-like), but a manifest field without a LICENSE file is the
  same unclear state as procedural-tokyo: ask before copying code. Audio is
  Freesound CC BY 4.0 and CC0, credited in `public/audio/CREDITS.md`.
  Passenger voices were synthesized locally (Qwen3-TTS). The textures are
  AI-generated, with their prompts kept in `TEXTURES.md`.
- **Shape:** plain JavaScript, three.js r187, Vite, Lucide icons. No server
  and no data pipeline. About 7 MB in total, most of it textures.

## What it is

A first-person game of driving a cable car from the grip person's position:
grip lever, track brake, wheel brake pedal, bell, let-go at the Powell and
California cable crossing, push-on turntables, and timetables. It covers the
three San Francisco lines (Powell–Hyde, Powell–Mason, California) plus
practice runs: Lombard, a left-turn cut-in at Hyde and Green, Union Square
traffic, a double-parked Waymo, rollback and a runaway.

It is the opposite of the data pipelines elsewhere in this folder. **There
is no GIS input at all.** A route is a hand-written list of cross streets
with a grade after each one, taken from USGS elevation samples at SFMTA
stops and rounded. Everything (track, buildings, traffic, signals) hangs off
one arc-length coordinate `s` along that line. The scenery is
"artistic reconstruction" from photos. The README's "What the simulation
represents" section states, item by item, what follows public sources and
what is a game parameter. It is a clean small example of a **1D corridor
model**: our managed streets are the same kind of thing.

### The route model (`src/lines.js`, `src/track.js`)

- **One row per intersection:** `[cross street, grade % after it,
  served stop?, turn °]`, for example `['Hyde', -12.6, true, 90]`. Block
  lengths come from a per-line table, or from measured spacing between stops
  for Powell–Hyde.
- **The centreline is integrated at 1 m steps** from heading `a` and grade
  `g`:
  - The grade eases to **level at each crossing** with a smoothstep over
    11 m, after a flat zone of 8 m (16 m next to a turn).
  - Turns spread their heading change over 32 m, ramping in and out, so the
    cab "swings progressively into the street".
  - Each step advances by `1 / hypot(g, 1)` horizontally, so `s` is true
    distance along the slope.
- **Switches are lateral offsets on the same line:** the branch offset
  eases from the shared centre to the outbound or return rails between a toe
  (9 m) and a split (30 m) from the terminal. The heading is corrected by the
  offset's slope, so a switch curves even on a straight street.
- **Derailment from curvature, not speed:** estimate the normal
  acceleration as `v² × Δheading` (or `v² × Δgrade`) over the 4 m truck
  spacing. Over 2.6 m/s² sideways is a curve derailment. Over 1.45 m/s²
  vertically, with the leading truck past the grade break, the car launches.
  "A constant grade, however fast, cannot launch the car." The thresholds
  are tuned for the game.
- **Physics:** fixed 120 Hz steps. Gravity follows the local grade, grip
  friction pulls toward the 9.5 mph rope, and passenger load changes the
  available acceleration. Grip heat, die wear and rope damage are modelled
  but uncalibrated.

### Street frontage (`src/architecture.js`)

- **Lots are generated per block side, seeded by `street/cross` and
  direction.** A lesson start, a full run and the return trip therefore see
  the same buildings, and nothing depends on where the run began.
- **Style pools by district** (downtown, Chinatown, wharf, apartment
  streets, Russian Hill). The generator never repeats either of the last two
  styles. Houses are 7.2 m wide and others 12.4 m, each ±11%. The widths are
  then **scaled to fill the frontage exactly**, so there are no gaps or
  overlaps at corners.
- **Named landmarks override by key:** for example `California/Powell` →
  Fairmont, `Powell/Geary` → St. Francis or Union Square depending on side,
  and `Jackson/Mason` → the car barn. They are hand-modelled. This is the
  95/5 split the [LocationQuest](locationquest.md) thread recommends, at
  block scale.
- **On steep grades, project frontage onto the horizontal.** Distances
  along the line include the rise, so each lot's width is recomputed from its
  end points' horizontal positions and walls meet on a 20% grade. The
  setback paving is tilted to the slope, and stoops come from `steps()`.
- **Facades are AI-generated orthographic atlases:** four buildings per
  image, each exactly a quarter wide, cornice to threshold, "no
  perspective". Only outward panels are drawn, because party walls are
  hidden. Each prompt is recorded in `TEXTURES.md`, including retired
  textures, with a note that they are "illustrative textures, not surveys of
  individual buildings".

### Street traffic (`src/streetTraffic.js`, `src/traffic.js`)

- **Cars are `(s, lateral offset)` on the corridor**, not physics bodies.
  Lane changes ease the offset with smoothstep over a fixed distance (9–20 m
  by manoeuvre). Steering is `atan` of the offset's derivative, so wheels and
  body yaw agree with the path. Turn signals follow from the manoeuvre. A
  scooter's lean is computed from the path's curvature and speed and clamped.
- **Manoeuvres:** curb departures (a signal, then out and settle),
  cutting onto the rails and back to pass an obstacle, a left turn from the
  rails, a delivery rider joining the rails, and swinging around a
  double-parked car. Curb activity is reserved per block by a fixed phase
  (loading spaces stay reserved even when empty), so practice and full runs
  agree.
- **Signals:** a 34 s cycle per signalled crossing, each with its own
  offset (16 s green, 3 s amber). A tram already in the junction gets
  clearance. Cross traffic queues behind the stop line in ranks and
  accelerates on a fixed ramp. Cars behind a bus follow the bus's slower
  ramp. The traffic is "simulated", with destination displays on buses
  inspired by real routes.

## How it relates to our topics

### Managed streets and #1930 (street graph)

- **Longitudinal grade is the gap this fills.** Our segments' `slope` is a
  cross-section elevation ramp. A managed street, as far as we know, has no
  grade profile along its length, and terrain fitting goes the other way
  (`geo-flatten` flattens the ground under the street). The row model here
  (grade per block, eased to level at each crossing) is a minimal data shape
  for hilly streets that keeps intersections flat: a grade value per
  stretch, plus fixed level zones at each node. It would sit naturally on
  #1930's node graph, with grade on edges and level crossings at nodes.
- **True arc length on a slope** (`1 / hypot(g, 1)` steps) matters for
  everything placed by distance: clones, stencils, stops. Our straight-space
  placement assumes flat streets.
- **Switch geometry as an eased lateral offset with heading correction** is
  a small, reusable pattern for turnouts and crossovers in our rail segments.

### #2083 (Streetmix building parity) and street-side buildings

- **This is the closest prior art to #2083 in the folder:** buildings
  generated along a street's two frontages, not from GIS footprints. Lessons
  to carry over:
  - Seed by a stable street key, not by placement order, so a different
    start, or edits elsewhere, don't reshuffle buildings. Compare our clone
    seeding rules in [per-object-detach](../per-object-detach.md).
  - Pick from a district style pool with a no-repeat window.
  - Scale the drawn widths to fill the frontage exactly.
  - Override named lots with landmarks.
  - Project widths onto the horizontal on slopes.
- **Facade atlases with recorded prompts** fit our generator (fal.ai and
  Replicate): an orthographic, equal-width, edge-to-edge atlas prompt is a
  ready recipe for facade textures. Keeping the prompt next to the asset is
  cheap provenance.

### Play mode

- **Our `street-traffic` is a pure function of sim time along lanes**, with
  no signals, lane changes or cut-ins. The `(s, offset)` model here adds
  those without physics: smoothstep offsets, steer from the derivative,
  indicators from the manoeuvre, and a signal cycle per crossing with an
  offset. All of it stays deterministic if the random source is seeded. Here
  it uses `Math.random` per run, and our rule is seeded draws.
- **A rail vehicle as a play mode.** Our drive mode is Rapier raycast
  wheels. A tram or cable car on a managed street's rail segment needs only a
  1D integrator along the rail path (grade, grip and brake forces) plus the
  curvature-based derailment check above. That is far cheaper than wheels
  and colliders.
- **Collisions on the corridor:** contact is a countdown of distance along
  `s` between the tram and the nearest car in its lane. The scene has no
  collision geometry at all.
- **Honest labels:** the README separates sourced facts (stop order,
  street sequence, USGS grades) from game parameters and artistic
  reconstruction, as Living Boston and LocationQuest do.

### Delivery and testing

- **The standalone single-file build** (`scripts/standalone.mjs`) inlines
  the JS, CSS, the font, and every texture and sound as data URLs. It also
  appends the embedded libraries' license notices. An offline,
  self-contained viewer export of a 3DStreet scene would follow the same
  recipe, but only for scenes without streamed tiles or cloud assets.
- **Tests that drive the game:** `node --test` covers the physics, all
  five outbound runs and three return trips. Playwright runs the real build
  in Chrome, offline, and in WebKit with mobile touch input, including
  measurable audio after an interruption.

## Cautions

- No LICENSE file: treat the code as unlicensed until the author confirms
  ISC.
- San Francisco-specific and hand-authored. The route rows, block lengths
  and landmarks are data typed into code, not derived, so nothing here scales
  to another place without new hand work.
- The grades are rounded from point elevation samples ("not track survey
  grades"), and all forces and thresholds are uncalibrated game parameters.
- Uses Waymo and DoorDash names and likenesses in traffic scenarios. That's
  fine for a fan game, but not a pattern to copy into 3DStreet content.

## Not verified

- We didn't play it or run its tests, so feel and performance are unknown.
  We read only the code cited above.
- How `city.js` merges or instances the scenery (draw calls, memory) was not
  measured.

## Related

- [LocationQuest](locationquest.md): generate most buildings and hand-model
  landmarks; this repo does exactly that along one corridor.
- [slop-newyork](slop-newyork.md) and [Valdrada](valdrada.md): traffic on a
  lane graph with IDM car-following, the network-scale version of the
  corridor traffic here.
- [OpenGeoWorld](opengeoworld.md): bridges and ramps solved from
  centrelines, the 2D-graph counterpart to the grade profile here.
