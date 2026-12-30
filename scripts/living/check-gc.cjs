// Offline diagnostic summary; no thresholds inferred from observed values.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const output = [];
for (const dir of process.argv.slice(2)) {
  for (const profile of ['desktop', 'phone-sized']) {
    const r = JSON.parse(fs.readFileSync(path.join(dir, profile + '.json')));
    assert.equal(r.errors, 0);
    assert.equal(r.gcDiagnostics.length, 3);
    const rounds = r.gcDiagnostics.map((g, i) => {
      assert.equal(g.iteration, i + 1);
      assert.ok(g.before.time >= r.repetitions[i].afterUnload.time);
      assert.ok(g.withProof.time >= g.before.time);
      assert.ok(g.withoutProof.time >= g.withProof.time);
      if (i < 2) {
        assert.ok(g.withoutProof.time < r.repetitions[i + 1].layerOn);
      }
      for (const sample of [g.before, g.withProof, g.withoutProof]) {
        assert.ok(Number.isFinite(sample.usedSize) && sample.usedSize > 0);
        assert.ok(Number.isFinite(sample.backingStorageSize));
      }
      return {
        ...g,
        collectedWithProofBytes: g.before.usedSize - g.withProof.usedSize,
        collectedAfterDroppingProofBytes:
          g.withProof.usedSize - g.withoutProof.usedSize
      };
    });
    output.push({
      dir,
      profile,
      format: r.format,
      renderer: r.renderer,
      rounds,
      postGcHeapGrowthBytes:
        rounds[2].withoutProof.usedSize - rounds[0].withoutProof.usedSize,
      postGcBackingStorageGrowthBytes:
        rounds[2].withoutProof.backingStorageSize -
        rounds[0].withoutProof.backingStorageSize,
      fixedMemoryPassed: null,
      caveat:
        'CDP usedSize is distinct from performance.memory. Forced GC and proof removal are diagnostic interventions; cannot establish natural runtime memory bounds or causal performance gains.'
    });
  }
}
console.log(JSON.stringify(output, null, 2));
