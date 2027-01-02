/* global describe, it */
import assert from 'assert';
import { focusDistance, NativeCity } from '../../src/living/city.js';
import {
  cityBuildDate,
  nativeIndex,
  viewWindow,
  regionDistance
} from '../../src/living/native-index.js';
import { decodeTile, decodeHeight } from '../../src/living/native/codec.js';
import { treeInstances, setTreeDetail } from '../../src/living/native/trees.js';
import { Group, Vector3 } from 'three';

describe('Living Boston native release', () => {
  it('preserves only real build dates at the precision recorded by the city', () => {
    assert.equal(cityBuildDate('2026-11-30'), '2026-11-30');
    assert.equal(cityBuildDate('2024-02-29'), '2024-02-29');
    for (const invalid of [
      undefined,
      null,
      0,
      '2025-02-29',
      '2026-13-01',
      '2026-1-2',
      '2026-10-01T01:00Z'
    ]) {
      assert.equal(cityBuildDate(invalid), null);
    }
  });

  it('switches canopy detail in place and restores every close tree', () => {
    const geometry = treeInstances(new Int16Array(400));
    const positions = geometry.attributes.position;
    const close = geometry.drawRange.count;
    assert.equal(geometry.instanceCount, 100);
    assert.equal(geometry.drawRange.start, 0);
    setTreeDetail(geometry, 1350);
    assert.equal(geometry.instanceCount, 75);
    assert.equal(geometry.drawRange.start, close);
    assert(geometry.drawRange.count < close);
    assert.equal(
      geometry.drawRange.start + geometry.drawRange.count,
      positions.count
    );
    setTreeDetail(geometry, 2700);
    assert.equal(geometry.instanceCount, 0);
    setTreeDetail(geometry, 500);
    assert.equal(geometry.instanceCount, 100);
    assert.deepEqual(geometry.drawRange, { start: 0, count: close });
    assert.equal(geometry.attributes.position, positions);
    geometry.dispose();
  });

  it('refines focus with the loaded height field and retains a safe fallback', () => {
    const city = new NativeCity({ group: new Group() });
    city.init({ gw: 2, gh: 2, gx0: -5, gn0: -5, cell: 10 });
    const eye = new Vector3(0, 1000, 0);
    const dir = new Vector3(0, -1, 0);
    assert.strictEqual(focusDistance(city.u, eye, dir), 1000);
    city.u.uHeight.value.image = {
      width: 2,
      height: 2,
      data: new Float32Array([4, 8, 12, 16])
    };
    assert.strictEqual(focusDistance(city.u, eye, dir), 990);
    eye.z = 100;
    assert.strictEqual(focusDistance(city.u, eye, dir), 1000);
    city.dispose();
  });
  it('matches negative north/east cells to their 4 km parents across the entire region', () => {
    const index = nativeIndex({
      lat0: 42.3554,
      lon0: -71.0605,
      tiles: {
        f: [[-1, -1]],
        l: [
          [-1, -1],
          [1, 0]
        ],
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
      ['f/-1_-1.bin', 'l/-1_-1.bin', 'l/1_0.bin', 'f/-1_-1.bin']
    );
    assert.deepStrictEqual(detail[0].boundsEastSouthM, [-1000, 1000, 0, 2000]);
  });
  it('keeps medium previews and renders isolated buildings even without a medium mesh', () => {
    const { tiles } = nativeIndex({
      tiles: {
        m: [[-1, 0]],
        b: [
          [-1, 0],
          [8, -6]
        ],
        l: [[-1, 0]]
      }
    });
    assert.deepStrictEqual(
      tiles.map((t) => t.uri),
      ['l/-1_0.bin', 'm/-1_0.bin', 'b/-1_0.bin', 'b/8_-6.bin']
    );
    assert(tiles[0].skylineOnly);
    assert.strictEqual(tiles[2].parent, tiles[1].uri);
    assert.deepStrictEqual(
      tiles[1].boundsEastSouthM,
      tiles[2].boundsEastSouthM
    );
    assert(tiles[3].coarse);
    assert.strictEqual(tiles[3].region, '2_-2');
  });
  it('moves the 4 near blocks and optional 12 skyline blocks with the view', () => {
    const regions = [];
    for (let x = -6; x < 7; x++) {
      for (let y = -6; y < 7; y++) {
        regions.push({ east: x * 4000 + 2000, north: y * 4000 + 2000 });
      }
    }
    const centre = viewWindow(0, 0);
    const moved = viewWindow(-15500, 8200, centre);
    assert.deepStrictEqual(moved, { east: -16000, north: 8000 });
    assert.deepStrictEqual(viewWindow(-13950, 8200, moved), moved);
    for (const view of [centre, moved]) {
      const visible = regions.map((r) => regionDistance(r, view));
      assert.strictEqual(visible.filter((d) => d <= 4000).length, 4);
      assert.strictEqual(
        visible.filter((d) => d > 4000 && d <= 8000).length,
        12
      );
    }
  });
  it('can draw and dispose preview geometry before regional rasters arrive', () => {
    const group = new Group();
    const city = new NativeCity({ group });
    city.init({ gw: 9, gh: 8, gx0: -40, gn0: -30, cell: 10 });
    const { uHeight, uHeightBox, uShore } = city.sea.material.uniforms;
    assert.strictEqual(uHeight.value.image.width, 1);
    assert.strictEqual(uShore.value.image.height, 1);
    assert.deepStrictEqual(uHeightBox.value.toArray(), [-45, -45, 90, 80]);
    assert.strictEqual(uShore, city.u.uShore);
    let disposed = 0;
    for (const map of [uHeight.value, uShore.value]) {
      map.addEventListener('dispose', () => disposed++);
    }
    city.dispose();
    assert.strictEqual(disposed, 2);
    assert.strictEqual(group.children.length, 0);
  });
  it('places an east/up/south vertex in north/up/east without converting it twice', () => {
    const city = new NativeCity({});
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
  it('reads the newer packing of heights, in steps of more than a sixteenth', () => {
    // LBH3, step 2: 1 2 / 3 5 less the plane through each one's neighbours.
    const bytes = new Uint8Array([
      76, 66, 72, 51, 2, 0, 0, 0, 2, 2, 4, 2, 0, 0, 0, 0
    ]);
    assert.deepStrictEqual(
      [...decodeHeight(bytes.buffer, 2, 2)],
      [2, 4, 6, 10]
    );
    assert.throws(() => decodeHeight(bytes.slice(0, -1).buffer, 2, 2));
  });
  it('leaves out edge tiles that have no coarse tile to refine', () => {
    const { tiles } = nativeIndex({
      tiles: {
        f: [[0, 0]],
        g: [
          [0, 0],
          [9, 9]
        ],
        t: [[9, 9]]
      }
    });
    assert.deepStrictEqual(
      tiles.map((t) => t.uri),
      ['f/0_0.bin', 'g/0_0.bin']
    );
  });
});
