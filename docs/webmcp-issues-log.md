# WebMCP issues log

Feedback from an AI agent session (ChatGPT with WebMCP) tracing and sharing
highlights on Capp Street, San Francisco, 2026-12-14. Numbers are the
reporter's. Nothing here has been reproduced by us yet; "Code" notes come from
reading the source.

| #   | Issue                                                           | Type         |
| --- | --------------------------------------------------------------- | ------------ |
| 07  | Show street names over 3D Tiles (blocked sharing)               | Feature      |
| 03  | Signed-out location error gives the wrong reason                | Bug          |
| 05  | Street hover stays after the pointer leaves the viewport (2.5D) | Bug          |
| 06  | Street hover appears in captures                                | Bug          |
| 01  | No signal when map imagery is ready                             | Feature      |
| 02  | No tool to draw a shape from lat/lon points                     | Feature      |
| 04  | 2D satellite imagery too soft for tracing                       | Quality      |
| 08  | Text labels on shapes, or callouts                              | Nice to have |

## Details

- **07 Street names.** A toggle in the geospatial controls, saved with the
  scene and used in shared views, Capture and `takeSnapshot`. Labels stay
  readable over buildings and shadows. Done when someone who doesn't know the
  area can name the highlighted streets from the exported image alone.
- **03 Location error.** `setLatLon` refused 37.76551, -122.41853 (San
  Francisco) and suggested California as the fix; the UI said no free geo
  tokens. Signing in worked. Return the real reason and next step. Code: the
  message and the California check are in
  `src/editor/lib/commands/nonCommandTools.js`.
- **05 Stuck hover.** Hover a street, move straight off the viewport edge: the
  red highlight stays. Clear it on canvas leave and window blur; keep
  selections. Code: start at `src/editor/lib/raycaster.js` (it has canvas
  `mouseleave` and window `blur` handlers) and
  `src/aframe-components/osm-streets.js`.
- **06 Hover in captures.** Leave the hover highlight out of the Capture button
  and `takeSnapshot`, and keep drawn shapes.
- **01 Imagery ready.** Let an agent wait for the visible tiles: loading, ready,
  timeout or failed, reset when the camera moves. `takeSnapshot` should be able
  to wait, with a timeout and a partial-result flag.
- **02 Geographic shapes.** A tool that takes named lat/lon vertices, width,
  color and terrain placement, and returns the shape ID and resolved vertices.
- **04 Satellite imagery.** Compare higher-resolution sources at 16th and Capp
  at the same camera position, after all tiles load.
- **08 Labels.** Text attached to a shape or standalone; stays anchored, saves
  with the scene, shows in captures when on.
