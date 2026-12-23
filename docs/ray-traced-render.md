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
