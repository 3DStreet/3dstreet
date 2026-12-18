/* global describe, it */

/**
 * A scene's personal assets following it into a team (docs/team-assets.md):
 * finding them in saved scene data and pointing the scene at the team's
 * copies.
 */

const assert = require('assert');
const {
  sceneAssetIdsOf,
  repointSceneAssets,
  servedUrlOf
} = require('../../public/functions/team-assets-utils.js');

const mesh = (id, owner, url = `https://personal/${id}.glb`) => ({
  element: 'a-entity',
  'data-asset-id': id,
  'data-asset-owner-uid': owner,
  components: {
    position: '1 2 3',
    'gltf-model': `url(${url})`,
    shadow: 'receive: true; cast: true;'
  }
});

const sceneData = () => [
  mesh('bench', 'ana'),
  {
    element: 'a-entity',
    id: 'group',
    children: [
      mesh('bench', 'ana'),
      mesh('tree', 'ben'),
      {
        element: 'a-entity',
        'data-asset-id': 'scan',
        'data-asset-owner-uid': 'ana',
        components: { splat: 'src: https://personal/scan.ply; format: ply' }
      },
      {
        element: 'a-image',
        'data-asset-id': 'photo',
        'data-asset-owner-uid': 'ana',
        components: {
          geometry: 'primitive: plane; height: 1; width: 2',
          material:
            'shader: flat; src: https://personal/photo.jpg; side: double'
        }
      }
    ]
  },
  mesh('lamp', 'org:team1')
];

describe('team scene assets', () => {
  it("finds the owner's assets once each, nested too, never others'", () => {
    assert.deepStrictEqual(sceneAssetIdsOf(sceneData(), 'ana').sort(), [
      'bench',
      'photo',
      'scan'
    ]);
    assert.deepStrictEqual(sceneAssetIdsOf(sceneData(), 'ben'), ['tree']);
    assert.deepStrictEqual(sceneAssetIdsOf(null, 'ana'), []);
  });

  it("points every entity of a copied asset at the team's copy, source only", () => {
    const data = sceneData();
    const replacements = new Map([
      ['bench', { assetId: 'tb', url: 'https://team/bench.glb' }],
      ['scan', { assetId: 'ts', url: 'https://team/scan.rad' }],
      ['photo', { assetId: 'tp', url: 'https://team/photo.jpg' }]
    ]);
    const { data: out, count } = repointSceneAssets(data, {
      ownerUid: 'ana',
      orgId: 'team1',
      replacements
    });
    assert.strictEqual(count, 4);
    assert.deepStrictEqual(out[0], {
      element: 'a-entity',
      'data-asset-id': 'tb',
      'data-asset-owner-uid': 'org:team1',
      components: {
        position: '1 2 3',
        'gltf-model': 'url(https://team/bench.glb)',
        shadow: 'receive: true; cast: true;'
      }
    });
    const [nestedBench, tree, scan, photo] = out[1].children;
    assert.strictEqual(nestedBench['data-asset-id'], 'tb');
    // Another member's asset is never touched.
    assert.deepStrictEqual(tree, mesh('tree', 'ben'));
    assert.strictEqual(
      scan.components.splat,
      'src: https://team/scan.rad; format: ply'
    );
    assert.strictEqual(
      photo.components.material,
      'shader: flat; src: https://team/photo.jpg; side: double'
    );
    assert.strictEqual(
      photo.components.geometry,
      'primitive: plane; height: 1; width: 2'
    );
    assert.deepStrictEqual(out[2], mesh('lamp', 'org:team1'));
    // The input is left as it was.
    assert.deepStrictEqual(data, sceneData());
  });

  it('serves the optimized variant when there is one', () => {
    assert.strictEqual(
      servedUrlOf({ storageUrl: 'a', optimizedSourceUrl: 'b' }),
      'b'
    );
    assert.strictEqual(servedUrlOf({ storageUrl: 'a' }), 'a');
  });
});
