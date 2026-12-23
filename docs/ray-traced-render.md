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
| `finishMaterial.js` | Firefly removal, noise filter, tone curve and grade                    |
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
- **The library is patched in one place**, `smoothSunSampling`, or soft
  shadows come out as a few overlapping sharp ones. A test fails if an upgrade
  moves the code it changes.
- **Steps never wait for a screen frame, and the viewport stops drawing**
  (`render-on-demand` `suspend()`) while a render runs. Both cost far more than
  the ray tracing on a laptop. `?debug=true` logs samples, seconds and tiles.
- Not rendered: splats, anything with a custom `ShaderMaterial` (text labels,
  the grid, placeholders), lines, sprites. Photographic (unlit) surfaces such
  as 3D Tiles are lit as matte surfaces, on top of the light in the photo.
- Past 2.5 million triangles the least visible objects are left out and the
  user is told how many.

## Tuning the look

`STREET.rayTrace` renders the open view with overrides of `look.js` (available
once the editor has loaded):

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

## Coloured stains on white walls are bounce light

White buildings next to the bright grass surface pick up yellow-green under the
eaves and along the base. This is light reflected off the lawn, not a texture or
noise bug: with the grass swapped for asphalt the tint disappears. The catalog
colours are more saturated than real materials, which exaggerates it, so taming
saturated bounce light is a candidate for a future `look.js` parameter.

## Why 64 samples

Noise falls with the square root of the samples, so the first few dozen change
the picture and the rest only remove faint grain, mostly on shaded walls.
The first default, 300, left people waiting at 10% for changes they could not
see. `renderRayTraced({ samples })` still takes a higher number.

## Notes for the next cut

State of the first version: built and checked only on a software renderer, at
small sizes (up to about 220 px). The one real GPU report so far is an M2
MacBook Air at 2000 px, about 6 s per sample, **before** the pacing rewrite.
In rough order of value:

1. **Measure on real GPUs first.** Run with `?debug=true` and read the
   `[ray trace]` line. That the wait was frame waits and viewport draws is
   inferred from the code, not measured. If it is still slow: a smaller default
   `MAX_LONG_EDGE`, fewer `BOUNCES`, then a time budget ("best picture in 60 s")
   in place of a fixed sample count.
2. **Stop when the picture stops changing.** 64 samples is one number for every
   scene; night and deep shade probably need more, noon less. Compare the
   picture at each doubling and stop below a visible difference.
3. **A better denoiser.** The current one is a small bilateral filter on colour
   alone. One guided by albedo and normals would allow far fewer samples.
4. **Tune the look against reference renders** (Nano Banana Pro). Only change
   `look.js`. Use several scenes and presets, and score light, contrast and
   colour, not pixels: the reference invents geometry. Hold out some scenes.
   Known candidates: grass is so saturated that it stains white walls (needs a
   new parameter), and shade looked too dark in the first user render.
5. **Leaves let no light through.** Real backlit foliage glows; ours is a dark
   opaque card.
6. **Fix models at the source.** `bakeScene` works around bad metalness, glass
   and windings; correcting the files would help the viewport too. The bur oak
   trunk is gold (`#aa7c00`) in the file and is not worked around.

Not tested yet: 3D Tiles and geospatial scenes, scenes with splats, gallery
save while signed in, the Pro path, Safari, Firefox and phones.

Traps that cost time:

- Traffic and pedestrians are random per load, so two loads never match. Compare
  looks within one page load, or pixel differences mean nothing.
- Low sample counts at small sizes look like bugs. Before chasing specks, render
  twice and see whether they stay in place.
- A surface that is pure black is usually bad normals or winding, not lighting.
- The main bundle is about 20 KB under its 5 MiB gate. Keep new code in the lazy
  chunk; only `index.js` is in the main one.
