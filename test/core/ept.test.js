/* global describe, it, before */
import assert from 'assert';
import { readFileSync } from 'fs';
import { createLazPerf } from 'laz-perf';
import {
  parseEptMetadata,
  parseKey,
  keyName,
  octantPath,
  createToScene,
  nodeBox,
  EptHierarchy,
  decodeLazNode,
  colorPoints
} from '../../src/tested/ept.js';
import {
  createSceneFrame,
  getProjection
} from '../../src/tested/geo-reference.js';

// The real survey's header (CA_SanFrancisco_1_B23).
const EPT_JSON = {
  bounds: [-13638427, 4536043, -10345, -13617317, 4557153, 10765],
  dataType: 'laszip',
  hierarchyType: 'json',
  points: 13088433078,
  span: 128,
  srs: { authority: 'EPSG', horizontal: '3857' }
};

describe('ept', () => {
  it('reads the metadata and refuses formats it cannot decode', () => {
    const meta = parseEptMetadata(EPT_JSON);
    assert.strictEqual(meta.crs, 'EPSG:3857');
    assert.strictEqual(meta.size, 21110);
    assert.strictEqual(meta.span, 128);
    assert.throws(
      () => parseEptMetadata({ ...EPT_JSON, dataType: 'zstandard' }),
      /zstandard/
    );
  });

  it('names nodes and their octree path', () => {
    const key = { d: 3, x: 4, y: 7, z: 3 };
    assert.strictEqual(keyName(key), '3-4-7-3');
    assert.deepStrictEqual(parseKey('3-4-7-3'), key);
    // x 100, y 111, z 011: one digit 4x + 2y + z per level.
    assert.strictEqual(octantPath(key), '633');
    assert.strictEqual(octantPath({ d: 0, x: 0, y: 0, z: 0 }), '');
  });

  it('puts a node box where the node is, in ground metres', () => {
    const meta = parseEptMetadata(EPT_JSON);
    // The node at the Ferry Building, whose points start at z = 0.
    const key = { d: 7, x: 82, y: 88, z: 62 };
    const frame = createSceneFrame({
      longitude: -122.3937,
      latitude: 37.7955,
      ellipsoidalHeight: -29
    });
    const toScene = createToScene(meta.crs, frame, -32);
    const { center, halfAxes } = nodeBox(meta, key, toScene);
    const size = 21110 / 128;
    const length = (v) => Math.hypot(...v);
    // Web Mercator x is east (scene z) and y north (scene x), stretched.
    const ground = (size / 2) * Math.cos((37.7955 * Math.PI) / 180);
    assert.ok(Math.abs(halfAxes[0][2] - ground) < 0.5, `${halfAxes[0]}`);
    assert.ok(Math.abs(halfAxes[1][0] - ground) < 0.5, `${halfAxes[1]}`);
    assert.ok(Math.abs(halfAxes[2][1] - size / 2) < 0.01, `${halfAxes[2]}`);
    // The origin is inside its column.
    assert.ok(Math.abs(center[0]) < length(halfAxes[1]));
    assert.ok(Math.abs(center[2]) < length(halfAxes[0]));
  });

  describe('EptHierarchy', () => {
    const files = {
      '0-0-0-0': { '0-0-0-0': 10, '1-0-0-0': -1, '1-1-1-0': 5 },
      '1-0-0-0': { '1-0-0-0': 7, '2-1-0-0': 3 }
    };

    it('reads the file of a split branch once, when asked about it', async () => {
      const asked = [];
      const h = new EptHierarchy(async (key) => {
        asked.push(key);
        return files[key];
      });
      await h.loadFile('0-0-0-0');
      const root = { d: 0, x: 0, y: 0, z: 0 };
      assert.deepStrictEqual(h.children(root).map(keyName), [
        '1-0-0-0',
        '1-1-1-0'
      ]);
      const counts = await Promise.all([
        h.count('1-0-0-0'),
        h.count('1-0-0-0')
      ]);
      assert.deepStrictEqual(counts, [7, 7]);
      assert.deepStrictEqual(h.children(parseKey('1-0-0-0')).map(keyName), [
        '2-1-0-0'
      ]);
      assert.deepStrictEqual(asked, ['0-0-0-0', '1-0-0-0']);
    });

    it('asks again after a failed request', async () => {
      let fail = true;
      const h = new EptHierarchy(async (key) => {
        if (fail) throw new Error('offline');
        return files[key];
      });
      await assert.rejects(h.loadFile('0-0-0-0'), /offline/);
      fail = false;
      await h.loadFile('0-0-0-0');
      assert.strictEqual(await h.count('1-1-1-0'), 5);
    });
  });

  describe('decodeLazNode', () => {
    // A real node: 293 points over the bay, 3 of them withheld noise.
    const bytes = new Uint8Array(
      readFileSync(new URL('./fixtures/ept/3-4-7-3.laz', import.meta.url))
    );
    // The scene's origin at the node's own centre.
    const size = 21110 / 8;
    const [longitude, latitude] = getProjection('EPSG:3857').toLonLat(
      -13638427 + 4.5 * size,
      4536043 + 7.5 * size
    );
    const frame = createSceneFrame({
      longitude,
      latitude,
      ellipsoidalHeight: -30
    });
    const toScene = (geoid = 0) => createToScene('EPSG:3857', frame, geoid);
    let lazPerf;
    before(async () => {
      lazPerf = await createLazPerf();
    });

    it('decodes real points into the scene frame without noise', () => {
      const node = decodeLazNode(lazPerf, bytes, toScene(-32), [0, 0, 0]);
      assert.strictEqual(node.count, 290);
      assert.strictEqual(node.positions.length, 870);
      assert.ok(!node.classes.includes(7));
      assert.strictEqual(node.classes.filter((c) => c === 2).length, 24);
      const half = (size / 2) * 0.8;
      for (let i = 0; i < node.count; i++) {
        const [x, y, z] = node.positions.slice(i * 3, i * 3 + 3);
        assert.ok(Math.abs(x) < half && Math.abs(z) < half, `${x}, ${z}`);
        assert.ok(y > -10 && y < 200, `y ${y}`);
      }
      assert.ok(node.ground.distance > 0);
    });

    it('applies the geoid height and the node centre', () => {
      const all = decodeLazNode(lazPerf, bytes, toScene(), [0, 0, 0]);
      const moved = decodeLazNode(lazPerf, bytes, toScene(10), [100, 0, 0]);
      assert.ok(Math.abs(moved.positions[0] - all.positions[0] + 100) < 0.01);
      assert.ok(Math.abs(moved.positions[1] - all.positions[1] - 10) < 0.01);
      // The ground height is the scene's, whatever the centre.
      assert.ok(Math.abs(moved.ground.height - all.ground.height - 10) < 0.01);
    });

    it('rejects something that is not LAZ', () => {
      assert.throws(
        () => decodeLazNode(lazPerf, new Uint8Array(300), toScene(), [0, 0, 0]),
        /Not a LAS/
      );
    });
  });

  it('colours by height, intensity and class', () => {
    const node = {
      positions: new Float32Array([0, 0, 0, 0, 100, 0]),
      intensities: new Uint16Array([0, 65535]),
      classes: new Uint8Array([2, 1])
    };
    assert.deepStrictEqual(
      [...colorPoints(node, 'intensity', 0)],
      [0, 0, 0, 255, 255, 255]
    );
    const height = colorPoints(node, 'height', 0);
    assert.ok(height[2] > height[0], 'street level is blue');
    assert.ok(height[3] > height[5], 'a tower is orange');
    assert.notDeepStrictEqual(colorPoints(node, 'class', 0), height);
  });
});
