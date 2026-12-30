// Offline assertions for the production harness's finite hide-during-load control.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const output = [];
for (const dir of process.argv.slice(2)) {
  const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, name)));
  const transfers = read('server-transfers.json');
  assert.equal(transfers.length, 10);
  const cancelled = transfers.filter((t) => t.cancelledBeforeSend);
  assert.equal(cancelled.length, 2);
  assert.ok(cancelled.every((t) => !t.dispatched && t.path.includes('-3.')));
  for (const profile of ['desktop', 'phone-sized']) {
    const r = read(profile + '.json');
    const p = r.replacement;
    assert.equal(r.errors, 0);
    assert.ok(p.hidden > p.parentDraw);
    assert.equal(p.swapped, false);
    assert.equal(p.tiles.length, 5);
    assert.equal(p.failedChildren, 1);
    assert.ok(p.tiles.slice(1).every((t) => t.firstDraw === undefined));
    assert.ok(p.tiles.every((t) => !t.prepared || t.prepared < p.hidden));
    assert.ok(p.tiles.every((t) => !t.lastDraw || t.lastDraw < p.hidden));
    const after = p.frames.filter((f) => f.time >= p.hidden);
    assert.ok(after.length > 100);
    assert.ok(after.every((f) => !f.parentVisible && !f.childrenVisible));
    assert.ok(p.afterUnload.time - p.unloaded >= 3500);
    const requests = r.resources.filter((e) => e.path.startsWith('/bench/'));
    assert.equal(requests.filter((e) => e.start >= p.hidden).length, 0);
    const hiddenCapture = read(profile + '-hidden-capture.json');
    assert.ok(hiddenCapture.before >= p.hidden);
    output.push({
      dir,
      profile,
      format: r.format,
      renderer: r.renderer,
      parentDrawFromLayerOnMs: p.parentDraw - p.layerOn,
      hideFromLayerOnMs: p.hidden - p.layerOn,
      hideToUnloadMs: p.unloaded - p.hidden,
      observationAfterUnloadMs: p.afterUnload.time - p.unloaded,
      hiddenVisibilitySamples: after.length,
      beforeUnload: p.beforeUnload,
      afterUnload: p.afterUnload,
      peakSampledHeap: Math.max(...p.frames.map((f) => f.heap || 0)),
      tasks: r.tasks.filter(
        (t) => t.start + t.duration > p.layerOn && t.start < p.afterUnload.time
      ),
      resources: requests,
      hiddenCapture,
      cancelledDelayedResponseBytes: cancelled[0].bytes,
      errors: r.errors,
      caveat:
        'Finite hide test only: no post-hide starts, prepared meshes or draw callbacks. Delayed response cancelled before dispatch. Does not prove cancellation of an already-transmitting response, CPU reclamation, fixed memory, recognition or first presented pixels.'
    });
  }
}
assert.ok(output.length > 0, 'Supply completed hide-control run directories');
console.log(JSON.stringify(output, null, 2));
