// Finite repeated lifecycle evidence, never a fixed-memory certification.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const output = [];
for (const dir of process.argv.slice(2)) {
  for (const profile of ['desktop', 'phone-sized']) {
    const r = JSON.parse(fs.readFileSync(path.join(dir, profile + '.json')));
    assert.equal(r.errors, 0);
    assert.equal(r.repetitions.length, 3);
    const rounds = r.repetitions.map((p, i) => {
      assert.equal(p.swapped, true);
      assert.equal(p.failedChildren, 0);
      assert.equal(p.tiles.length, 5);
      assert.ok(
        p.frames
          .filter((f) => f.time >= p.parentDraw && f.time < p.unloaded)
          .every((f) => f.parentVisible || f.childrenVisible === 4)
      );
      const requests = r.resources.filter(
        (e) =>
          e.path.includes('/boston-replacement-') &&
          e.start >= p.layerOn &&
          e.start < p.afterUnload.time
      );
      assert.equal(requests.length, 5);
      assert.equal(requests.filter((e) => e.start >= p.unloaded).length, 0);
      assert.equal(
        p.afterUnload.geometries,
        r.repetitions[0].afterUnload.geometries
      );
      if (i > 0) {
        assert.equal(p.beforeLoad.geometries, p.afterUnload.geometries);
      }
      const times = [
        ...new Map(
          p.tiles.flatMap((t) => t.renderedFrames).map((f) => [f.frame, f.time])
        ).values()
      ].sort((a, b) => a - b);
      const intervals = times.slice(1).map((t, j) => t - times[j]);
      return {
        iteration: i + 1,
        parentDrawMs: p.parentDraw - p.layerOn,
        childrenDrawMs:
          Math.max(...p.tiles.slice(1).map((t) => t.firstDraw)) - p.layerOn,
        transferBytes: requests.reduce((n, e) => n + e.transferSize, 0),
        beforeLoad: p.beforeLoad,
        beforeUnload: p.beforeUnload,
        afterUnload: p.afterUnload,
        peakSampledHeap: Math.max(...p.frames.map((f) => f.heap || 0)),
        renderedFps: (1000 * (times.length - 1)) / (times.at(-1) - times[0]),
        maxFrameIntervalMs: Math.max(...intervals),
        tasks: r.tasks.filter(
          (t) => t.start + t.duration > p.layerOn && t.start < p.unloaded
        )
      };
    });
    output.push({
      dir,
      profile,
      format: r.format,
      renderer: r.renderer,
      rounds,
      unloadedHeapChangeBytes:
        rounds.at(-1).afterUnload.heap - rounds[0].afterUnload.heap,
      fixedMemoryPassed: null,
      gcDiagnostic: !!r.gcDiagnostics?.length,
      caveat:
        'Three sequential local loads, not a load test or memory bound. Check gcDiagnostic before comparing: intervention runs force collection between rounds. Heap includes app, instrumentation and pending GC; textures may include late app assets. First round cold context; later rounds warm app with no-store payloads. First pixels, recognition, detail and baseline parity remain unmeasured.'
    });
  }
}
console.log(JSON.stringify(output, null, 2));
