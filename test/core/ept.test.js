/* global describe, it, before */
import assert from 'assert';
import { readFileSync } from 'fs';
import { createLazPerf } from 'laz-perf';
import {
  parseEptMetadata,
  projectedCircle,
  nodeDistance,
  planNodes,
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
  srs: { authority: 'EPSG', horizontal: '3857' }
};

async function collect(plan) {
  const nodes = [];
  for await (const batch of plan) nodes.push(...batch.map((n) => n.key));
  return nodes;
}

describe('ept', () => {
  it('reads the metadata and refuses formats it cannot decode', () => {
    const meta = parseEptMetadata(EPT_JSON);
    assert.strictEqual(meta.crs, 'EPSG:3857');
    assert.strictEqual(meta.size, 21110);
    assert.throws(
      () => parseEptMetadata({ ...EPT_JSON, dataType: 'zstandard' }),
      /zstandard/
    );
  });

  it('measures the radius on the ground, not in Web Mercator metres', () => {
    const circle = projectedCircle('EPSG:3857', -122.3937, 37.7955, 250);
    const expected = 250 / Math.cos((37.7955 * Math.PI) / 180);
    assert.ok(Math.abs(circle.radius - expected) < 1.5, `${circle.radius}`);
  });

  describe('planNodes', () => {
    // A 100 m cube: node 1-0-0-0 is the near quarter, 1-1-1-0 the far one.
    const meta = { min: [0, 0, 0], size: 100 };
    const files = {
      '0-0-0-0': {
        '0-0-0-0': 10,
        '1-0-0-0': 10,
        '1-1-0-0': 10,
        '1-1-1-0': 10,
        '2-0-0-0': -1
      },
      '2-0-0-0': { '2-0-0-0': 10, '3-0-0-0': 10 }
    };
    const plan = (circle, budget, asked = []) =>
      collect(
        planNodes(meta, circle, budget, async (key) => {
          asked.push(key);
          return files[key];
        })
      );

    it('goes coarse to fine, following split hierarchy files', async () => {
      const nodes = await plan({ x: 5, y: 5, radius: 10 }, 1000);
      assert.deepStrictEqual(nodes, [
        '0-0-0-0',
        '1-0-0-0',
        '2-0-0-0',
        '3-0-0-0'
      ]);
    });

    it('takes the nearest nodes of a level first and stops at the budget', async () => {
      const asked = [];
      const nodes = await plan({ x: 5, y: 5, radius: 200 }, 30, asked);
      assert.deepStrictEqual(nodes, ['0-0-0-0', '1-0-0-0', '1-1-0-0']);
      assert.deepStrictEqual(asked, ['0-0-0-0'], 'no hierarchy it cannot use');
    });

    it('measures distance to the node box', () => {
      const key = { d: 1, x: 1, y: 0, z: 0 };
      assert.strictEqual(nodeDistance(meta, key, 20, 25), 30);
      assert.strictEqual(nodeDistance(meta, key, 75, 25), 0);
    });
  });

  describe('decodeLazNode', () => {
    // A real node: 293 points over the bay, 3 of them withheld noise.
    const bytes = new Uint8Array(
      readFileSync(new URL('./fixtures/ept/3-4-7-3.laz', import.meta.url))
    );
    // The node's own centre, so its points are near the scene origin.
    const size = 21110 / 8;
    const centre = [-13638427 + 4.5 * size, 4536043 + 7.5 * size];
    const [longitude, latitude] = getProjection('EPSG:3857').toLonLat(
      ...centre
    );
    const place = (radius, geoidHeight = 0) => ({
      crs: 'EPSG:3857',
      circle: projectedCircle('EPSG:3857', longitude, latitude, radius),
      frame: createSceneFrame({ longitude, latitude, ellipsoidalHeight: -30 }),
      geoidHeight
    });
    let lazPerf;
    before(async () => {
      lazPerf = await createLazPerf();
    });

    it('decodes real points into the scene frame without noise', () => {
      const node = decodeLazNode(lazPerf, bytes, place(5000, -32));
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

    it('applies the geoid height and clips to the circle', () => {
      const all = decodeLazNode(lazPerf, bytes, place(5000));
      const raised = decodeLazNode(lazPerf, bytes, place(5000, 10));
      assert.ok(Math.abs(raised.positions[1] - all.positions[1] - 10) < 0.01);
      const near = decodeLazNode(lazPerf, bytes, place(1230));
      assert.ok(near.count > 0 && near.count < all.count);
      for (let i = 0; i < near.count; i++) {
        const r = Math.hypot(near.positions[i * 3], near.positions[i * 3 + 2]);
        assert.ok(r < 1235, `${r}`);
      }
    });

    it('rejects something that is not LAZ', () => {
      assert.throws(
        () => decodeLazNode(lazPerf, new Uint8Array(300), place(100)),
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
