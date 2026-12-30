// Offline summaries retain every sample; forced-GC heap is not peak memory.
const fs = require('node:fs');
const path = require('node:path');
const [directory, control] = process.argv.slice(2);
if (!directory || !control) {
  throw Error('Provide lifecycle run and last-good run');
}
const read = (dir, profile) =>
  JSON.parse(fs.readFileSync(path.join(dir, `${profile}.json`)));
const rows = ['desktop', 'phone-sized'].map((profile) => {
  const run = read(directory, profile);
  const previous = read(control, profile);
  if (
    !run.lifecycleCycles ||
    run.lifecycle.length !== run.lifecycleCycles + 1
  ) {
    throw Error('Incomplete lifecycle samples');
  }
  const samples = run.lifecycle.slice(1);
  const heaps = run.lifecycle.map((s) => s.heapAfterForcedGC.usedSize);
  const backing = run.lifecycle.map(
    (s) => s.heapAfterForcedGC.backingStorageSize
  );
  const draw = (r) => r.drawSubmitted - r.fetchStart;
  const fps = (r) =>
    ((r.frames.length - 1) * 1000) / (r.frames.at(-1) - r.frames[0]);
  return {
    profile,
    renderer: run.renderer,
    initialDrawMs: draw(run),
    initialDrawDeltaVsControlMs: draw(run) - draw(previous),
    initialFPS: fps(run),
    initialFPSDeltaVsControl: fps(run) - fps(previous),
    initialTasks: run.tasks,
    reloadDrawMs: samples.map((s) => draw(s.loaded)),
    reloadTriangles: samples.map((s) => s.loaded.triangles),
    geometryLoadedDisposed: samples.map((s) => [
      s.rendererState.loaded.geometries,
      s.rendererState.disposed.geometries
    ]),
    texturesLoadedDisposed: samples.map((s) => [
      s.rendererState.loaded.textures,
      s.rendererState.disposed.textures
    ]),
    heapAfterForcedGCBytes: heaps,
    heapAfterForcedGCDeltaBytes: heaps.at(-1) - heaps[0],
    backingStorageAfterForcedGCBytes: backing,
    idleObservations: samples.map((s) => s.idleObservation),
    lifecycleTasks: samples.map((s) => s.tasks),
    errors: run.errors,
    blockedExternal: run.network.blockedExternal
  };
});
const result = {
  directory,
  control,
  rows,
  caveat:
    'Finite whole-mesh diagnostic; not production baseline, hidden-layer cancellation, peak memory or fixed cache proof. Every reload refetches locally with cache disabled. Forced GC only after disposal.'
};
fs.writeFileSync(
  path.join(directory, 'lifecycle-summary.json'),
  JSON.stringify(result, null, 2)
);
console.log(JSON.stringify(result, null, 2));
