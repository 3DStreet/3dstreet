# Ray traced render

[Back to the codebase guide](../CLAUDE.md).

"Ray Traced" in the Screenshot & Render dialog's 1x model picker renders the
current view with a path tracer on the user's own GPU: soft shadows, sky light,
bounced light and reflections. It is not an AI model. It never changes the
design, costs no tokens, needs no account and uploads nothing to render. A
signed-in user's result is saved to the gallery like a snapshot
(`source: 'ray-trace'`), and the free-plan logo and watermark apply.

It is not in `REPLICATE_MODELS`, because that table mirrors the server's
(drift-guarded). The dialog passes it to `AIModelSelector` as `extraGroup`. It
is not offered in the 4x comparison or to agent render requests.

## Code

`src/editor/lib/rayTrace/`, loaded as a lazy chunk on first use:

| File                | Role                                                                   |
| ------------------- | ---------------------------------------------------------------------- |
| `index.js`          | Entry point: the picker entry and `startRayTrace`                      |
| `rayTraceRender.js` | The render loop: own canvas and WebGL context, tiling, stop and cancel |
| `bakeScene.js`      | Snapshot of the live scene as plain world-space meshes                 |
| `skyLight.js`       | Sun and sky as one HDR environment map; exposure                       |
| `tracerPatches.js`  | Every change to the library's shader, and what kind of surface is what |
| `guides.js`         | Noise-free colour, direction and distance of what is in view           |
| `finish.js`         | Firefly removal, noise filter, tone curve and grade                    |
| `toneCurve.js`      | The tone curve and its inverse                                         |
| `look.js`           | Every number that is taste rather than physics                         |

The path tracer is `three-gpu-pathtracer`, WebGL 2. **It is pinned to 0.0.24**:
0.0.25 and later need three 0.185 or newer, and npm `three` must match the
A-Frame build. Revisit the pin when A-Frame is upgraded.

## Rules

- **The live scene is read only.** Materials and textures are cloned (clones
  share the image, not GPU state), so disposing the render never frees
  something the viewport uses.
- **Every material is converted.** The path tracer reads a missing `roughness`
  as 0, so an unconverted Lambert or unlit surface would be a mirror.
- **One material per mesh.** The path tracer mixes up the materials of a
  multi-material mesh, and does not know BatchedMesh or InstancedMesh;
  `bakeScene` expands all of them.
- **The sun is in the environment map**, as a disk, not a light: that is what
  gives penumbrae. Its direction is light minus target, as the shadow follow
  system moves both.
- **Catalog materials lie to a path tracer**, and `bakeScene` corrects them:
  0.5 / 0.5 and 1 / 1 metalness and roughness without a map are exporter
  defaults, not metal; vehicle windows are 30% opaque white mirrors and become
  real glass; two-sided triangles are turned to face along their normals and
  leaf cards use their own normal, as both otherwise shade black.
- **Unlit surfaces are photographs** (3D Tiles, placed images, map layers) and
  are never lit: the light is already in them, and the tiles' coarse geometry
  shows as facets as soon as it is shaded. They give off exactly the light that
  makes them come out of the tone curve as they went in, darkened only by the
  shadows of objects placed on them. Like in the viewport they cast no sun
  shadow. See `photoSurfaces`; `shadowStrength` of `street-environment` applies.
- **A see-through map layer is blended, not left to chance**, and hides its own
  far side, as in the viewport. Deciding per sample whether a ray passes gives
  grain that no filter removes.
- **Leaves pass light on** (`thinLeaves`). A leaf is a two-sided cutout whose
  texture is mostly green.
- **Road paint casts no shadow**: it lies 5 mm above the road
  (`MARKING_SURFACE_OFFSET`). It is recognised by `MARKING_ALPHA_TEST` on a mesh
  that casts no shadow.
- **The library is patched in one place**, `tracerPatches.js`. A test runs all
  patches and fails if an upgrade moves the code they change. The shader uses
  all 16 textures WebGL 2 promises, so a new one has to replace another.
- **Steps never wait for a screen frame, and the viewport stops drawing**
  (`render-on-demand` `suspend()`) while a render runs, until it ends or is
  cancelled. Both cost far more than
  the ray tracing on a laptop. `?debug=true` logs samples, seconds and tiles.
- Not rendered: splats, anything with a custom `ShaderMaterial` (text labels,
  the grid, placeholders), lines, sprites.
- Past 2.5 million triangles the least visible objects are left out and the
  user is told how many.

## Tuning the look

`STREET.rayTrace` renders the open view with overrides of `look.js` (available
once the Screenshot & Render dialog has been opened):

```js
const job = await STREET.rayTrace({
  samples: 60,
  maxLongEdge: 800,
  look: { sunStrength: 4, contrast: 0.4 }
});
const { canvas } = await job.promise;
```

This is the hook for the planned second part: scoring renders of a fixed set of
views against Nano Banana Pro renders of the same views, and searching
`look.js` for the values that come closest.

## Noise filter

`finish.js` divides the surfaces' own colours out of the picture, smooths the
light that is left, and multiplies the colours back in. Textures therefore stay
sharp at any sample count. The colours come from `guides.js`, which rasterizes
the baked scene 16 times with shifted pixels, so edges are as soft as the path
tracer's. The path tracer shrinks all textures to one size (512 px in a scene
full of 3D Tiles); what the camera sees directly takes its colour from the
guides, which use the full size.

## Tone curve

Colours are untouched up to 62% and roll off to white above. AgX, used at
first, washed out catalog colours and cannot be undone, which photographs need.

## Coloured bounce light

White buildings next to the bright grass surface pick up yellow-green: light
reflected off the lawn. Catalog colours are more saturated than real materials,
which exaggerates it, so `bounceSaturation` in `look.js` takes some of the
colour out of reflected light.

## Why 64 samples

The noise filter makes about 8 samples look nearly finished on flat surfaces.
The rest settle edges and leaves. Prefer multiples of 16, over which the random
numbers are spread evenly. `renderRayTraced({ samples })` takes other numbers.

## Known gaps

- A see-through map layer looks slightly lighter than in the viewport, which
  blends display values instead of light.
- Timing on real graphics cards has not been measured; `?debug=true` logs it.
- The look has been judged by eye on a few scenes, not scored against references.
