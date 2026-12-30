// Offline measurements only; draw callbacks are not presented-pixel timestamps.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const out = [];
for (const dir of process.argv.slice(2)) {
  for (const profile of ['desktop', 'phone-sized']) {
    const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, name)));
    const r = read(profile + '.json');
    const p = r.replacement;
    const parentCount = p.parentCount || 1;
    const childCount = p.childCount || 4;
    const demand = p.demandParent === 0;
    const requestedCount = demand ? 16 : childCount;
    const failed = p.failedChildren > 0;
    assert.equal(p.swapped, !failed);
    if (failed) {
      assert.equal(p.failedChildren, 1);
      assert.equal(p.tiles.filter((t) => t.status === 503).length, 1);
      assert.ok(p.tiles.slice(1).every((t) => t.firstDraw === undefined));
      assert.ok(p.tiles[0].lastDraw - p.failureObserved >= 2000);
      assert.equal(p.tiles.slice(1).filter((t) => t.prepared).length, 3);
      const requests = r.resources.filter((e) =>
        e.path.includes('/boston-replacement-')
      );
      assert.equal(requests.length, 5);
      assert.equal(new Set(requests.map((e) => e.path)).size, 5);
    }
    assert.equal(p.tiles.length, parentCount + requestedCount);
    const active = p.frames.filter(
      (f) => f.time >= p.parentDraw && f.time < p.unloaded
    );
    const blanks = active.filter((f) => !f.parentVisible && !f.childrenVisible);
    assert.equal(blanks.length, 0);
    const during = p.frames.filter(
      (f) => f.time >= p.parentDraw && f.time < (p.swap || p.unloaded)
    );
    if (p.parentChildren) {
      assert.equal(p.parentSwaps.length, demand ? 1 : parentCount);
      assert.equal(
        new Set(p.parentSwaps.map((s) => s.parentIndex)).size,
        demand ? 1 : parentCount
      );
      assert.ok(
        active.every(
          (f) =>
            f.coveredParents.length === parentCount &&
            f.coveredParents.every(Boolean)
        ),
        'Every parent region must remain covered'
      );
      for (const swap of p.parentSwaps) {
        const parent = p.tiles.find(
          (t) => t.name === 'boston-replacement-parent-' + swap.parentIndex
        );
        const children = swap.children.map((id) =>
          p.tiles.find((t) => t.name === 'boston-replacement-' + id)
        );
        assert.equal(children.length, 16);
        assert.ok(
          children.every(
            (t) => t.prepared <= swap.time && t.firstDraw >= swap.time
          )
        );
        assert.ok(parent.lastDraw <= swap.time);
      }
    } else {
      assert.ok(
        during.every((f) => f.parentVisible && f.childrenVisible === 0)
      );
    }
    if (parentCount > 1 && !p.parentChildren) {
      assert.ok(during.every((f) => f.visibleParents === parentCount));
    }
    if (demand) {
      assert.equal(p.requestedDetailFraction, 0.25);
      assert.deepEqual(p.requestedChildren, p.parentChildren[0]);
      assert.equal(p.parentSwaps[0].parentIndex, 0);
      const requested = p.tiles
        .slice(parentCount)
        .map((t) => Number(t.name.split('-').at(-1)))
        .sort((a, b) => a - b);
      assert.deepEqual(
        requested,
        [...p.requestedChildren].sort((a, b) => a - b)
      );
      assert.ok(
        active
          .filter((f) => f.time > p.swap)
          .every((f) => f.visibleParents === 3 && f.childrenVisible === 16)
      );
      assert.equal(p.retainedMeshReferencesAfterUnload, 0);
      assert.equal(
        r.resources.filter((e) => e.path.includes('/boston-replacement-'))
          .length,
        20
      );
      const delayed = p.tiles.find((t) => t.name === 'boston-replacement-3');
      assert.ok(
        read(profile + '-delayed-capture.json').after < delayed.received
      );
    }
    // App geometry initializes during startup; report both counts without
    // interpreting their difference as retained benchmark geometry.
    const frames = [
      ...new Set(
        p.tiles.flatMap((t) => (t.renderedFrames || []).map((f) => f.time))
      )
    ].sort((a, b) => a - b);
    // Deduplicate by renderer frame, not by individual material/mesh callback.
    const rendered = new Map();
    for (const t of p.tiles) {
      for (const f of t.renderedFrames || []) {
        if (!rendered.has(f.frame)) {
          rendered.set(f.frame, f.time);
        }
      }
    }
    const times = [...rendered.values()].sort((a, b) => a - b);
    const intervals = times
      .slice(1)
      .map((t, i) => t - times[i])
      .sort((a, b) => a - b);
    const resources = r.resources.filter((e) =>
      e.path.includes('/boston-replacement-')
    );
    out.push({
      dir,
      profile,
      format: r.format,
      workerBounds: p.workerBounds || false,
      raycastDiagnostic: p.raycastDiagnostic || { skipped: false, calls: 0 },
      gpu: r.renderer,
      errors: r.errors,
      layerOn: p.layerOn,
      parentCount,
      parentSwaps: p.parentSwaps || [],
      mixedLodSamples: active.filter(
        (f) => f.parentVisible && f.childrenVisible > 0
      ).length,
      childCount,
      requestedCount,
      requestedDetailFraction: p.requestedDetailFraction ?? 1,
      firstGeometryCallbackFromLayerOn:
        (p.firstGeometryDraw || p.parentDraw) - p.layerOn,
      parentDrawFromLayerOn: p.parentDraw - p.layerOn,
      failedChildren: p.failedChildren || 0,
      failureFromLayerOn: failed ? p.failureObserved - p.layerOn : null,
      allChildrenDrawFromLayerOn:
        failed || demand
          ? null
          : Math.max(...p.tiles.slice(parentCount).map((t) => t.firstDraw)) -
            p.layerOn,
      requestedChildrenDrawFromLayerOn: failed
        ? null
        : Math.max(...p.tiles.slice(parentCount).map((t) => t.firstDraw)) -
          p.layerOn,
      swapFromLayerOn: failed ? null : p.swap - p.layerOn,
      parentCapture: read(profile + '-parent-capture.json'),
      delayedCapture: read(profile + '-delayed-capture.json'),
      blankVisibilitySamples: blanks.length,
      parentRetainedSamples: during.length,
      renderedFps: ((times.length - 1) * 1000) / (times.at(-1) - times[0]),
      frameIntervalP95: intervals[Math.floor(intervals.length * 0.95)],
      maxFrameInterval: Math.max(...intervals),
      workerCompute: p.tiles.map((t) => t.workerComputeMs),
      payloads: resources,
      totalPayloadTransfer: resources.reduce((n, e) => n + e.transferSize, 0),
      tasksDuringLayer: r.tasks.filter(
        (t) => t.start + t.duration > p.layerOn && t.start < p.unloaded
      ),
      allTasks: r.tasks,
      peakSampledHeap: Math.max(...p.frames.map((f) => f.heap || 0)),
      beforeLoad: p.beforeLoad,
      beforeUnload: p.beforeUnload,
      afterUnload: p.afterUnload,
      fixtureRequestsAfterUnload: resources.filter((e) => e.start >= p.unloaded)
        .length,
      firstVisibleGeometryMs: null,
      recognizableCoverageMs: null,
      usefulDetailMs: null,
      caveat:
        'Single delayed-response/failure control. Visibility samples and first draw callbacks do not prove every presented frame or recognition; finite sampled heap is not a fixed memory bound.',
      callbackTimeSamples: frames.length
    });
  }
}
console.log(JSON.stringify(out, null, 2));
