/* global describe, it */
import assert from 'assert';
import { nativeIndex, NativeBoston } from '../../src/living/boston.js';
import { decodeTile, decodeHeight } from '../../src/living/native/codec.js';
import { Vector3 } from 'three';

describe('Living Boston native release', () => {
  it('matches negative north/east cells to their 4 km parents and clips the review area', () => {
    const index = nativeIndex({
      lat0: 42.3554,
      lon0: -71.0605,
      tiles: {
        f: [[-1, -1]],
        l: [[-1, -1]],
        g: [[-1, -2]],
        b: [
          [-1, -2],
          [4, 1]
        ],
        t: [[-1, -2]]
      }
    });
    const detail = index.tiles.filter((t) => !t.coarse);
    assert.deepStrictEqual(
      detail.map((t) => t.parent),
      ['f/-1_-1.bin', 'l/-1_-1.bin', 'f/-1_-1.bin']
    );
    assert.deepStrictEqual(detail[0].boundsEastSouthM, [-1000, 1000, 0, 2000]);
  });
  it('places an east/up/south vertex in north/up/east without converting it twice', () => {
    const city = new NativeBoston({});
    const group = city.build('b/-1_1.bin', {
      p: new Int16Array([32, 16, -48, 0]),
      a: new Uint8Array(4),
      i: new Uint16Array([0])
    });
    const point = group.children[0].localToWorld(
      new Vector3(32, 16, -48).divideScalar(32767)
    );
    assert.ok(point.distanceTo(new Vector3(1503, 1, -498)) < 1e-6);
    group.children[0].geometry.dispose();
    group.children[0].material.dispose();
    city.dispose();
  });
  it('decodes packed attributes and 32-bit index deltas without feature records', () => {
    const head = JSON.stringify({
      s: { a: [0, 8, 'u1', 4], i: [8, 3, 'u4', 1], info: [20, 1, 'i2', 7] }
    });
    const bytes = new Uint8Array(8 + head.length + 20);
    bytes.set([76, 66, 84, 50]);
    new DataView(bytes.buffer).setUint32(4, head.length, true);
    bytes.set(new TextEncoder().encode(head), 8);
    bytes.set(
      [1, 1, 2, 255, 3, 0, 4, 0, 0, 2, 1, 0, 0, 0, 0, 2, 0, 0, 0, 0],
      8 + head.length
    );
    const { s } = decodeTile(bytes.buffer);
    assert.deepStrictEqual([...s.a], [1, 2, 3, 4, 2, 1, 3, 4]);
    assert.deepStrictEqual([...s.i], [0, 65537, 65536]);
    assert.strictEqual(s.info, undefined);
    assert.throws(() => decodeTile(bytes.slice(0, -1).buffer), /section/);
  });
  it('undoes both terrain predictors', () => {
    const bytes = new Uint8Array([76, 66, 72, 50, 2, 2, 1, 0, 0, 0, 0, 0]);
    assert.deepStrictEqual([...decodeHeight(bytes.buffer, 2, 2)], [1, 3, 1, 2]);
  });
});
