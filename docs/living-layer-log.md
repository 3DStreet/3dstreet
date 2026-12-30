# Living Cities · Boston editor

- Adapted the MIT Living Boston integer decoder for the local research tiles. Only render geometry is decoded. Feature records and editing are out of scope.
- Synthetic signed delta and truncated payload regression passes. Next, connect the streaming layer and exercise the picker.

## Editor integration

- Set LIVING_INDEX to the absolute manifest URL when starting the dev server. New Blank Scene → Geospatial → Set Boston (assumed 0 m) → Living Cities. The normal location service requires an account and paid elevation lookup, so the local preset starts at No Map and frames Boston Common. No production endpoint or fixture.
- The autocreated geo-layer uses the existing maps field, visibility and opacity. Coarse coverage stages before the picker commits. The tile renderer shares scheduling queues, with a 192 MiB layer cache. ADD traversal keeps coarse geometry until all demanded children are visible. The pinned ECEF basis rotates once into the current frame.
- First editor trial exposed a close-up wall, duplicate overlay rows and material array disposal failure. The preset now frames an aerial view, the overlay list skips generated layers and the worker emits vertex colors for one material per tile.
- GPU editor checks passed for No Map → Living → No Map, delayed and failed children, camera movement, cancellation, 75% opacity, hidden/zero (no requests), outside coverage (disabled, no requests), and a 0.0005° westward origin change (+41.19 m east). Switching away released the worker. The 402-character serialized scene differed only by maps and reverted exactly. No Google requests during selection. Canceling the index can log AbortError from the renderer. Local evidence is excluded from Git.
