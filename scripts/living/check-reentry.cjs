// Offline finite eviction evidence; no fixed-memory or presented-pixel inference.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const output = [];
for (const dir of process.argv.slice(2)) {
  const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, name)));
  const host = read('host.json');
  assert.equal(host.evictReenter, true);
  assert.equal(host.gcDiagnostic, false);
  for (const profile of ['desktop', 'phone-sized']) {
    const r = read(profile + '.json');
    assert.equal(r.errors, 0);
    assert.equal(
      r.resourceTimingBufferFull,
      0,
      'Resource timing must not overflow'
    );
    assert.equal(r.repetitions.length, 3);
    const rounds = r.repetitions.map((p, index) => {
      assert.equal(p.demandParent, 0);
      assert.deepEqual(p.requestedChildren, p.parentChildren[0]);
      assert.equal(p.tiles.length, 37);
      assert.equal(p.failedChildren, 0);
      assert.ok(p.evictionRequested > p.swap);
      assert.ok(p.reentryRequested > p.evicted);
      assert.ok(p.reentered > p.reentryRequested);
      const active = p.frames.filter(
        (f) => f.time >= p.parentDraw && f.time < p.unloaded
      );
      assert.ok(active.length > 100);
      assert.ok(
        active.every((f) => f.coveredParents.every(Boolean)),
        'Every region must remain covered through eviction/re-entry'
      );
      const evicted = active.filter(
        (f) => f.time > p.evicted && f.time < p.reentered
      );
      assert.ok(evicted.length > 40);
      assert.ok(
        evicted.every((f) => f.visibleParents === 4 && f.childrenVisible === 0)
      );
      const reentered = active.filter((f) => f.time > p.reentered);
      assert.ok(reentered.length > 40);
      assert.ok(
        reentered.every(
          (f) => f.visibleParents === 3 && f.childrenVisible === 16
        )
      );
      const restored = p.tiles[20];
      assert.equal(restored.name, 'boston-replacement-parent-0');
      assert.ok(
        restored.prepared <= p.evicted && restored.firstDraw >= p.evicted
      );
      assert.ok(restored.lastDraw <= p.reentered);
      for (const id of p.requestedChildren) {
        const pair = p.tiles.filter(
          (t) => t.name === 'boston-replacement-' + id
        );
        assert.equal(pair.length, 2);
        assert.ok(pair[0].lastDraw <= p.evicted);
        assert.ok(pair[1].fetchStart >= p.reentryRequested);
        assert.ok(
          pair[1].prepared <= p.reentered && pair[1].firstDraw >= p.reentered
        );
        assert.equal(pair[0].triangles, pair[1].triangles);
        assert.deepEqual(pair[0].featureRanges, pair[1].featureRanges);
      }
      const requests = r.resources.filter(
        (e) =>
          e.path.includes('/boston-replacement-') &&
          e.start >= p.layerOn &&
          e.start < p.afterUnload.time
      );
      assert.equal(requests.length, 37);
      assert.equal(requests.filter((e) => e.start >= p.unloaded).length, 0);
      assert.equal(p.retainedMeshReferencesAfterUnload, 0);
      assert.equal(
        p.afterUnload.geometries,
        r.repetitions[0].afterUnload.geometries
      );
      if (index > 0) {
        assert.equal(p.beforeLoad.geometries, p.afterUnload.geometries);
      }
      const times = [
        ...new Map(
          p.tiles.flatMap((t) => t.renderedFrames).map((f) => [f.frame, f.time])
        ).values()
      ].sort((a, b) => a - b);
      const intervals = times
        .slice(1)
        .map((t, i) => t - times[i])
        .sort((a, b) => a - b);
      return {
        round: index + 1,
        parentCallbackMs: p.parentDraw - p.layerOn,
        initialDetailCallbackMs:
          Math.max(...p.tiles.slice(4, 20).map((t) => t.firstDraw)) - p.layerOn,
        evictionParentCallbackMs: restored.firstDraw - p.evictionRequested,
        reentryDetailCallbackMs:
          Math.max(...p.tiles.slice(21).map((t) => t.firstDraw)) -
          p.reentryRequested,
        transferBytes: requests.reduce((n, e) => n + e.transferSize, 0),
        coveredSamples: active.length,
        evictedSamples: evicted.length,
        reenteredSamples: reentered.length,
        renderedFps: (1000 * (times.length - 1)) / (times.at(-1) - times[0]),
        p95FrameMs: intervals[Math.floor(intervals.length * 0.95)],
        maxFrameMs: Math.max(...intervals),
        tasks: r.tasks.filter(
          (t) => t.start + t.duration > p.layerOn && t.start < p.unloaded
        ),
        peakSampledHeap: Math.max(...p.frames.map((f) => f.heap || 0)),
        beforeLoad: p.beforeLoad,
        afterEviction: p.afterEviction,
        beforeUnload: p.beforeUnload,
        afterUnload: p.afterUnload
      };
    });
    const p = r.repetitions[0];
    const evictedCapture = read(profile + '-evicted-capture.json');
    const reenteredCapture = read(profile + '-reentered-capture.json');
    assert.ok(
      evictedCapture.before >= p.evicted &&
        evictedCapture.after < p.reentryRequested
    );
    assert.ok(
      reenteredCapture.before >= p.reentered &&
        reenteredCapture.after < p.unloaded
    );
    assert.ok(
      read(profile + '-delayed-capture.json').after <
        p.tiles.find((t) => t.name === 'boston-replacement-3').received
    );
    output.push({
      dir,
      profile,
      format: r.format,
      renderer: r.renderer,
      rounds,
      evictedCapture,
      reenteredCapture,
      firstPresentedPixelsMs: null,
      recognizableCoverageMs: null,
      usefulDetailMs: null,
      fixedMemoryPassed: null,
      caveat:
        'Three finite local rounds, same camera and 25% detail region. First round cold app, later rounds warm app with no-store payloads. No forced GC. Samples/callbacks are not every presented frame. Heap includes editor and instrumentation; not a memory bound or baseline parity.'
    });
  }
}
console.log(JSON.stringify(output, null, 2));
