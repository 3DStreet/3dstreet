# Living Cities · Boston editor

- Adapted the MIT Living Boston integer decoder for the local research tiles. Only render geometry is decoded. Feature records and editing are out of scope.
- Synthetic signed delta and truncated payload regression passes. Next, connect the streaming layer and exercise the picker.

## Editor integration

- Set LIVING_INDEX to the absolute manifest URL when starting the dev server. New Blank Scene → Geospatial → Set Boston (assumed 0 m) → Living Cities. The normal location service requires an account and paid elevation lookup, so the local preset starts at No Map and frames Boston Common. No production endpoint or fixture.
- The autocreated geo-layer uses the existing maps field, visibility and opacity. Coarse coverage stages before the picker commits. The tile renderer shares scheduling queues, with a 192 MiB layer cache. ADD traversal keeps coarse geometry until all demanded children are visible. The pinned ECEF basis rotates once into the current frame.
- First editor trial exposed a close-up wall, duplicate overlay rows and material array disposal failure. The preset now frames an aerial view, the overlay list skips generated layers and the worker emits vertex colors for one material per tile.
- GPU editor checks passed for No Map → Living → No Map, delayed and failed children, camera movement, cancellation, 75% opacity, hidden/zero (no requests), outside coverage (disabled, no requests), and a 0.0005° westward origin change (+41.19 m east). Switching away released the worker. The 402-character serialized scene differed only by maps and reverted exactly. No Google requests during selection. Canceling the index can log AbortError from the renderer. Local evidence is excluded from Git.

## Owner review · 2026-12-30

- Raised the coarse error estimate to 18 m so the center refines from the preset. Added loading feedback, manifest and group guards, and tests for delayed, missing and stale children. The 2.5D selection and return worked with provider traffic blocked. Its imagery was not tested.
- One Chromium GPU run, 1440 × 900, dev build, cache disabled, 20 Mbps / 40 ms via CDP, timing from picker click to observed renderer visibility. **Miss** at 1.5 s (still loading). Coarse at 1.759 s, 3,651,331 encoded bytes through that point including local chunks, below 10 MB but above 2 MB. Four parent payloads alone total 3,536,431 compressed bytes. First quadrant refined at 2.095 s, all visible quadrants at 3.882 s, 30 of 64 children requested. Total observed encoded bytes 8,706,715. Only loopback resources recorded after selection. External services were blocked except the editor's A-Frame library. No long tasks observed in that interval. This is not a task attribution study or sustained memory test. Renderer cache reported 113,335,362 bytes.
- Local screenshots in .living-dev/evidence include cold-1500.png, cold-5000.png, moved.png, coarse.png, failed-child.png and outside.png. The last four are earlier integration checks. No data or screenshots published.
- 57 focused Mocha tests (living, geo-reference, EPT, terrain-grid, transparent-layering), 35 Vitest tests (GeoSidebar location, SceneGraph world rows, GeoLayerSidebar), changed-file ESLint and npm run dist passed. Dev file watching hit EMFILE, so the local server uses polling with static watching disabled.
- Next review items are smaller coarse payloads, task attribution, sustained memory, terrain and surveyed 1 m control, and comparison with original Boston and Google. No comparison work performed. The existing serializer omits assumed zero height in the blank scene. Reload activation is unverified. No serializer or format changes.
