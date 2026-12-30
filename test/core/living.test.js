/* global describe, it */
import assert from 'assert';
import { decodeLbt2 } from '../../src/living/decode.js';

describe('Living Boston integer payload', () => {
  it('restores signed delta planes with per-axis scale and translation', () => {
    const metadata = JSON.stringify({
      layout: 'int16-local',
      s: { positions: [0, 12, 'i2', 4] },
      translation: [10, 20, 30],
      scale: [0.5, 1, 2]
    });
    const length = Math.ceil(metadata.length / 4) * 4;
    const bytes = new Uint8Array(8 + length + 24);
    bytes.set([76, 66, 84, 50]);
    new DataView(bytes.buffer).setUint32(4, length, true);
    bytes.set(new TextEncoder().encode(metadata.padEnd(length)), 8);
    bytes.set(
      [1, 4, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 2, 1, 0, 0, 0, 0],
      8 + length
    );
    assert.deepStrictEqual(
      [...new Float32Array(decodeLbt2(bytes.buffer).positions)],
      [9.5, 20, 32, 10.5, 20, 30, 10.5, 21, 30]
    );
    assert.throws(() => decodeLbt2(bytes.slice(0, -1).buffer), /layout/);
    assert.throws(() => decodeLbt2(new ArrayBuffer(8)), /header/);
  });
});

import { refine } from '../../src/living/refinement.js';
describe('Living Cities replacement', () => {
  const child = (frame = 1) => ({
    engineData: { scene: { visible: true } },
    traversal: { lastFrameVisited: frame, inFrustum: true, used: true }
  });
  it('keeps coarse coverage for delayed or failed siblings, then swaps together', () => {
    const a = child();
    const b = child();
    const parent = { ...child(), children: [a, b] };
    refine(parent, new Set([a]), 1);
    assert.deepStrictEqual(
      [parent, a, b].map((t) => t.engineData.scene.visible),
      [true, false, false]
    );
    refine(parent, new Set([a, b]), 1);
    assert.deepStrictEqual(
      [parent, a, b].map((t) => t.engineData.scene.visible),
      [false, true, true]
    );
    refine(parent, new Set(), 2);
    assert.strictEqual(parent.engineData.scene.visible, true);
  });
  it('ignores children outside the current view', () => {
    const a = child(2);
    const b = child(1);
    const parent = { ...child(), children: [a, b] };
    refine(parent, new Set([a]), 2);
    assert.strictEqual(parent.engineData.scene.visible, false);
  });
});
