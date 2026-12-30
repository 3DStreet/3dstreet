// Fixed close-view deadline evidence; never a full-coverage or onset gate.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const dirs = process.argv.slice(2);
assert.equal(dirs.length, 2, 'Supply close-start GLB and LBT2 runs');
const read = (d, f) => JSON.parse(fs.readFileSync(`${d}/${f}.json`));
const rows = [];
for (const profile of ['desktop', 'phone-sized']) {
  let reference;
  for (const [index, dir] of dirs.entries()) {
    const host = read(dir, 'host');
    const r = read(dir, profile);
    const p = r.replacement;
    assert.equal(host.closeStart, true);
    assert.equal(host.closeView, false);
    assert.equal(host.deadlineCaptures, true);
    assert.equal(host.skipFixtureRaycasts, false);
    assert.equal(r.format, index ? 'lbt2' : 'glb');
    assert.equal(r.errors, 0);
    assert.deepEqual(host.camera.position, [-600, 800, 600]);
    const samples = r.samples.filter(s => s.time > p.layerOn + 100 && s.time < p.unloaded);
    assert.ok(samples.length >= 40);
    for (const s of samples) {
      assert.deepEqual(s.cameraPosition, host.camera.position);
      const pose = [s.cameraPosition, s.cameraQuaternion, s.cameraProjection];
      reference ??= pose;
      assert.deepEqual(pose, reference, 'Common actual pose/projection');
    }
    const resources = r.resources.filter(e => e.path.includes('/boston-replacement-'));
    assert.equal(resources.length, 68);
    assert.equal(p.parentSwaps.length, 4);
    assert.ok(p.tiles.every(t => Number.isFinite(t.prepared)));

    assert.ok(p.frames.filter(f => f.time >= p.parentDraw && f.time < p.unloaded)
      .every(f => f.coveredParents.every(Boolean)));
    const rendered = new Map();
    for (const t of p.tiles) for (const f of t.renderedFrames || []) rendered.set(f.frame, f.time);
    const times = [...rendered.values()].sort((a,b) => a-b);
    const intervals = times.slice(1).map((t,i) => t-times[i]).sort((a,b) => a-b);
    rows.push({dir, profile, format:r.format, gpu:r.renderer, pose:reference,
      firstGeometryCallbackMs:p.firstGeometryDraw-p.layerOn,
      parentCallbackMs:p.parentDraw-p.layerOn,
      swapMs:p.swap-p.layerOn,
      childrenWithoutDraw:p.tiles.slice(4).filter(t => !Number.isFinite(t.firstDraw)).length,
      allChildrenDrawMs:null,
      deadlines:(host.captureTargets || [1500,5000]).map(ms => {
        const c = read(dir, `${profile}-layer-${ms}-capture`);
        return {targetMs:ms, beforeMs:c.beforeLayerMs, afterMs:c.afterLayerMs,
          completedPayloadTransferAtTarget:resources.filter(e => e.end <= p.layerOn+ms).reduce((n,e)=>n+e.transferSize,0)};
      }),
      payloadTransfer:resources.reduce((n,e)=>n+e.transferSize,0),
      renderedFps:1000*(times.length-1)/(times.at(-1)-times[0]),
      frameP95:intervals[Math.floor(intervals.length*0.95)],
      frameMax:Math.max(...intervals),
      activeTasks:r.tasks.filter(t => t.start+t.duration > p.layerOn && t.start < p.unloaded),
      peakSampledHeap:Math.max(...p.frames.map(f=>f.heap||0)),
      afterUnload:p.afterUnload,
      laterPayloadStarts:resources.filter(e=>e.start>=p.unloaded).length,
      firstVisibleGeometryMs:null, recognizableCoverageMs:null, usefulDetailMs:null,
      caveat:'Fixed close subset, not full coverage. Completed response bytes exclude in-flight bytes. Captures occur after target; inspect separately. Single run with profiler/capture overhead; no onset, parity or fixed-memory claim.'});
  }
}
console.log(JSON.stringify(rows,null,2));
