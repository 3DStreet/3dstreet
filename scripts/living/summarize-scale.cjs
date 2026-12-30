// Raw whole-mesh scale comparison. No LOD, recognition or parity inference.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const dirs = process.argv.slice(2);
assert.equal(dirs.length, 2, 'Provide 8 km GLB then LBT2 run directories');
const read = (dir, name) => JSON.parse(fs.readFileSync(path.join(dir, name)));
const rows = [];
for (const profile of ['desktop', 'phone-sized']) {
  let reference;
  for (const [index, dir] of dirs.entries()) {
    const host = read(dir, 'host.json');
    const r = read(dir, profile + '.json');
    assert.equal(r.format, index ? 'lbt2' : 'glb');
    assert.equal(host.cameraScale, 4);
    assert.equal(host.replacementMode, false);
    assert.equal(r.errors, 0);
    const g = r.geometry;
    const samples = r.samples.filter((s) => s.time >= g.firstDraw);
    assert.ok(samples.length);
    for (const s of samples) {
      const pose = [s.cameraPosition, s.cameraQuaternion, s.cameraProjection];
      reference ??= pose;
      assert.deepEqual(pose, reference);
      assert.deepEqual(s.cameraPosition, host.camera.position);
    }
    const f = g.renderedFrames;
    const intervals = f.slice(1).map((v, i) => v.time - f[i].time);
    const capture = read(dir, profile + '-geometry-capture.json');
    const png = path.join(dir, profile + '-geometry.png');
    rows.push({
      dir,
      profile,
      format: r.format,
      renderer: r.renderer,
      viewport: profile === 'desktop' ? [1280, 800, 1] : [390, 844, 2],
      camera: host.camera,
      verifiedPoseSamples: samples.length,
      layerOnMs: g.fetchStart,
      navigationToFirstDrawMs: g.firstDraw,
      layerOnToFirstDrawMs: g.firstDraw - g.fetchStart,
      workerComputeMs: g.workerComputeMs,
      transfer: r.resources.find((e) => e.path.startsWith('/bench/surface.')),
      renderedFps: ((f.length - 1) * 1000) / (f.at(-1).time - f[0].time),
      renderedWindowMs: [f[0].time, f.at(-1).time],
      frameIntervalsMs: intervals,
      maxFrameIntervalMs: Math.max(...intervals),
      activeTasks: r.tasks.filter((t) => t.start >= g.fetchStart),
      peakSampledPerformanceHeapBytes: Math.max(
        ...r.samples.map((s) => s.heap || 0)
      ),
      finalCdpHeap: r.heap,
      errors: r.errors,
      screenshot: png,
      screenshotSha256: crypto
        .createHash('sha256')
        .update(fs.readFileSync(png))
        .digest('hex'),
      visibleByCaptureBoundsFromLayerOnMs: [
        capture.before - g.fetchStart,
        capture.after - g.fetchStart
      ],
      firstPresentedPixelMs: null,
      recognizableCoverageMs: null,
      usefulDetailMs: null,
      unload: null,
      caveat:
        'Full footprint visually reviewed separately. Whole-mesh control, not LOD. Draw/capture bounds are not first pixels or recognition. Different post-draw observation lengths; one sample each, no causal FPS or parity claim. Heap APIs differ; no fixed bound.'
    });
  }
}
console.log(JSON.stringify(rows, null, 2));
