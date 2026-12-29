# Plan layers and locked images

[Back to the codebase guide](../CLAUDE.md) · related:
[geospatial data layers](geo-data-layers.md),
[asset uploads](agent-context/asset-uploads.md),
[#2278](https://github.com/3DStreet/3dstreet/issues/2278)

A **plan layer** is a flat image, usually a page of a PDF or an export from
Figma, pinned to the map: listed under Geospatial, with its own opacity, and
placed by latitude, longitude and heading. An image that isn't pinned can
still be **locked** where it is.

## A plan stays an image entity

```
#reference-layers    street-geo = origin
 └─ a-image          geometry="width; height" (metres)   material="src; opacity"
                     data-asset-id, data-asset-owner-uid
                     plan-layer="latitude; longitude; heading; elevation; originHeight"
```

It is the uploaded image's own entity, moved under `#reference-layers` with a
`plan-layer` component, not a `geo-layer` source. Uploads, Replace, team
copies and scene transfers all find assets by those attributes, so they work
on a plan with no code of their own.

`plan-layer` owns the pose. It computes `position` and `rotation` from its
data on load and whenever the scene's origin changes, so a plan stays on its
streets when the location does. Never write them on a plan; the command layer
refuses (below). `elevation` is metres above the ground at the origin, and
`originHeight` is the origin's ellipsoidal height when it was aligned: if the
origin moves to higher or lower ground, the difference is taken off.

## Aligning

**Align to map** in an image's panel (`PlanAlignPanel`) takes two points: one
on the plan, the same place in the scene, twice. Two pairs fix a move, a turn
and a scale, never a stretch, and the fit is in
`src/tested/plan-georeference.js`. The plan then shows as a preview before it
is applied. `pinPlan` (`src/editor/lib/planLayer.js`) applies it in one undo
step; **Align again** repeats it and **Unpin from map** makes it an ordinary
image where it lies.

It needs a scene location, and an image already in the cloud: pinning
recreates the entity, and an upload still running, or a signed-out preview,
would lose its `blob:` image.

The plane is level at the mean height of the two places picked. On hilly
ground or Google 3D Tiles it cuts through higher terrain; raise its elevation,
or add Flatten Terrain from its panel. It does not drape.

## Locking

`transform-lock` is an empty component, so it is saved and undone like any
other. `isTransformLocked` (`src/editor/lib/transformLock.js`) is true for a
locked item and for a plan layer, and everything reads it there:

- no gizmo and no transform rows;
- viewport clicks go through to what is on top or below (select it in the
  layer list);
- `transformGuard.js` refuses position, rotation and scale writes, AI tools
  included. Delete, rename, opacity and the rest still work;
- a locked image counts as ground for the shape tool (`pickSurface.js`), so
  tracing over a plan draws on it, not under it.

## PDFs

A PDF is never uploaded. `pdfToImageFile`
(`src/editor/lib/asset-upload/planFile.js`) draws one page to an image in the
browser, asking which when there are several, and the image takes the ordinary
upload path. It is at most 4096 pixels on its longest side, PNG unless that is
over 10 MB. pdf.js loads on first use; the fonts, character maps and decoders
some files need are copied to `dist/pdfjs` by the rspack configs.
`PdfPageModal` is open from the moment the file is chosen until its page is an
image (reading, choosing, preparing: `pdfPageStore.js`), so the import never
works out of sight; closing it cancels the import. It is in the main bundle, so
it shows before pdf.js has loaded. The viewport doesn't redraw meanwhile
(`render-on-demand` `suspend()`): pdf.js draws a slice per animation frame, and
a heavy scene would starve it. A PDF page
is placed flat on the ground at 100 m on its longest side; other images stand
upright at 4 m as before. The generator doesn't offer PDFs.

## Not done yet

- Cropping away the title block and margins.
- Draping over Google 3D Tiles or terrain.
- Importing from a Figma link (needs a Figma sign-in; export to PDF or PNG
  meanwhile).
- An AI tool for aligning.
