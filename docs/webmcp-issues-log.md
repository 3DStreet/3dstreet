# WebMCP issues log

Feedback from an AI agent session (ChatGPT with WebMCP) tracing and sharing
highlights on Capp Street, San Francisco, 2026-12-14. Numbers are the
reporter's. Nothing here has been reproduced by us yet; "Code" notes come from
reading the source.

| #   | Issue                                                           | Type          |
| --- | --------------------------------------------------------------- | ------------- |
| 07  | Show street names over 3D Tiles (blocked sharing)               | Feature       |
| 03  | Signed-out location error gives the wrong reason                | Bug, fixed    |
| 05  | Street hover stays after the pointer leaves the viewport (2.5D) | Bug           |
| 06  | Street hover appears in captures                                | Bug           |
| 01  | No signal when map imagery is ready                             | Feature, done |
| 02  | No tool to draw a shape from lat/lon points                     | Feature, done |
| 04  | 2D satellite imagery too soft for tracing                       | Quality       |
| 08  | Text labels on shapes, or callouts                              | Nice to have  |

## Details

- **07 Street names.** A toggle in the geospatial controls, saved with the
  scene and used in shared views, Capture and `takeSnapshot`. Labels stay
  readable over buildings and shadows. Done when someone who doesn't know the
  area can name the highlighted streets from the exported image alone.
- **03 Location error (fixed).** Matches our user testing: signed-out people
  were told they were out of geo tokens, when they needed to sign in to get
  some. The sidebar read "no account" as 0 tokens, and `setLatLon` still
  advertised a signed-out California demo that ended on 2026-10-01. The
  sidebar, location picker, sign-in window and tool now say to sign in, and
  the expired demo is gone.
- **05 Stuck hover.** Hover a street, move straight off the viewport edge: the
  red highlight stays. Clear it on canvas leave and window blur; keep
  selections. Code: start at `src/editor/lib/raycaster.js` (it has canvas
  `mouseleave` and window `blur` handlers) and
  `src/aframe-components/osm-streets.js`.
- **06 Hover in captures.** Leave the hover highlight out of the Capture button
  and `takeSnapshot`, and keep drawn shapes.
- **01 Imagery ready (done, #2224).** `getMapReadiness` and `takeSnapshot`
  `waitForReady`, see webmcp.md "Persistence, notices and map readiness".
  Originally: let an agent wait for the visible tiles: loading, ready,
  timeout or failed, reset when the camera moves, with a timeout and a
  partial-result flag.
- **02 Geographic shapes (done, #2212).** `shapeCreate` / `shapeCreateBatch`,
  see webmcp.md "Shapes from coordinates". Originally: a tool that takes named lat/lon vertices, width,
  color and terrain placement, and returns the shape ID and resolved vertices.
- **04 Satellite imagery.** Compare higher-resolution sources at 16th and Capp
  at the same camera position, after all tiles load.
- **08 Labels.** Text attached to a shape or standalone; stays anchored, saves
  with the scene, shows in captures when on.
