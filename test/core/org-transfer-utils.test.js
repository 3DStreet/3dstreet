/* global describe, it */

/**
 * Pure bulk-transfer rules (org-transfer-utils.js, docs/orgs.md#bulk-transfer):
 * extracting & rewriting personal asset refs in scene JSON, visibility rules,
 * and request validation.
 */

const assert = require('assert');
const {
  MAX_TRANSFER_SCENES,
  assetRefKey,
  extractSceneAssetRefs,
  rewriteSceneAssetRefs,
  transferVisibility,
  validateTransferRequest
} = require('../../public/functions/org-transfer-utils.js');

describe('org-transfer-utils', () => {
  const sampleSceneData = [
    {
      id: 'street-container',
      children: [
        {
          id: 'bench-1',
          'data-asset-id': 'asset-glb',
          'data-asset-owner-uid': 'u1',
          components: { 'gltf-model': 'url(https://old/bench.glb)' }
        },
        {
          id: 'bench-2',
          'data-asset-id': 'asset-glb',
          'data-asset-owner-uid': 'u1',
          components: { 'gltf-model': 'url(https://old/bench.glb)' }
        },
        {
          id: 'scan-1',
          'data-asset-id': 'asset-splat',
          'data-asset-owner-uid': 'u1',
          components: { splat: { src: 'https://old/scan.rad', opacity: 1 } }
        },
        {
          id: 'sign-1',
          'data-asset-id': 'asset-img',
          'data-asset-owner-uid': 'u2',
          components: { material: 'color: #fff; src: https://old/sign.png' }
        },
        {
          id: 'already-team',
          'data-asset-id': 'team-asset-1',
          'data-asset-owner-uid': 'org:orgA',
          components: { 'gltf-model': 'url(https://team/tree.glb)' }
        }
      ]
    }
  ];

  describe('extractSceneAssetRefs', () => {
    it('collects unique personal asset refs across nested children and ignores org assets', () => {
      assert.deepStrictEqual(extractSceneAssetRefs(sampleSceneData), [
        { ownerUid: 'u1', assetId: 'asset-glb' },
        { ownerUid: 'u1', assetId: 'asset-splat' },
        { ownerUid: 'u2', assetId: 'asset-img' }
      ]);
      // Works on JSON-stringified scene data too.
      assert.deepStrictEqual(
        extractSceneAssetRefs(JSON.stringify(sampleSceneData)),
        [
          { ownerUid: 'u1', assetId: 'asset-glb' },
          { ownerUid: 'u1', assetId: 'asset-splat' },
          { ownerUid: 'u2', assetId: 'asset-img' }
        ]
      );
      assert.deepStrictEqual(extractSceneAssetRefs(null), []);
      assert.deepStrictEqual(extractSceneAssetRefs('not json'), []);
    });
  });

  describe('rewriteSceneAssetRefs', () => {
    const mapping = new Map([
      [
        assetRefKey('u1', 'asset-glb'),
        {
          assetId: 'team-glb',
          ownerKey: 'org:org1',
          servedUrl: 'https://new/bench.glb'
        }
      ],
      [
        assetRefKey('u1', 'asset-splat'),
        {
          assetId: 'team-splat',
          ownerKey: 'org:org1',
          servedUrl: 'https://new/scan.rad'
        }
      ],
      [
        assetRefKey('u2', 'asset-img'),
        {
          assetId: 'team-img',
          ownerKey: 'org:org1',
          servedUrl: 'https://new/sign.png'
        }
      ]
    ]);

    it('repoints matching gltf-model, splat and material nodes without mutating the input', () => {
      const before = JSON.stringify(sampleSceneData);
      const { data, rewrittenCount } = rewriteSceneAssetRefs(
        sampleSceneData,
        mapping
      );
      assert.strictEqual(rewrittenCount, 4);
      assert.strictEqual(JSON.stringify(sampleSceneData), before);

      const children = data[0].children;
      assert.strictEqual(children[0]['data-asset-id'], 'team-glb');
      assert.strictEqual(children[0]['data-asset-owner-uid'], 'org:org1');
      assert.strictEqual(
        children[0].components['gltf-model'],
        'url(https://new/bench.glb)'
      );
      assert.strictEqual(children[1]['data-asset-id'], 'team-glb');
      assert.deepStrictEqual(children[2].components.splat, {
        src: 'https://new/scan.rad',
        opacity: 1
      });
      assert.strictEqual(
        children[3].components.material,
        'color: #fff; src: https://new/sign.png'
      );
      // Team asset untouched.
      assert.strictEqual(children[4]['data-asset-owner-uid'], 'org:orgA');
    });

    it('preserves JSON-stringified scene data format', () => {
      const { data, rewrittenCount } = rewriteSceneAssetRefs(
        JSON.stringify(sampleSceneData),
        mapping
      );
      assert.strictEqual(rewrittenCount, 4);
      assert.strictEqual(typeof data, 'string');
      assert.ok(data.includes('org:org1'));
      assert.ok(data.includes('https://new/bench.glb'));
    });
  });

  describe('transferVisibility', () => {
    it('keeps public/unlisted unchanged and marks private as team-only', () => {
      assert.deepStrictEqual(transferVisibility({ visibility: 'public' }), {
        before: 'public',
        after: 'public',
        meaning: 'public'
      });
      assert.deepStrictEqual(transferVisibility({}), {
        before: 'public',
        after: 'public',
        meaning: 'public'
      });
      assert.deepStrictEqual(transferVisibility({ visibility: 'unlisted' }), {
        before: 'unlisted',
        after: 'unlisted',
        meaning: 'unlisted'
      });
      assert.deepStrictEqual(transferVisibility({ visibility: 'private' }), {
        before: 'private',
        after: 'private',
        meaning: 'team-only'
      });
    });
  });

  describe('validateTransferRequest', () => {
    it('allows dryRun without approvalRef, requires approvalRef to execute', () => {
      const preview = validateTransferRequest({
        sourceEmail: ' User@Example.Test ',
        targetOrgId: 'org-1',
        dryRun: true
      });
      assert.strictEqual(preview.refusal, undefined);
      assert.strictEqual(preview.request.sourceEmail, 'user@example.test');
      assert.strictEqual(preview.request.approvalRef, null);

      assert.strictEqual(
        validateTransferRequest({
          sourceEmail: 'user@example.test',
          targetOrgId: 'org-1',
          dryRun: false
        }).refusal,
        'approval-required'
      );

      const exec = validateTransferRequest({
        sourceEmail: 'user@example.test',
        targetOrgId: 'org-1',
        approvalRef: ' Email 2026-11-27 ',
        dryRun: false
      });
      assert.strictEqual(exec.request.approvalRef, 'Email 2026-11-27');
    });

    it('refuses invalid org, email, missing source, or too many sceneIds', () => {
      assert.strictEqual(
        validateTransferRequest({ targetOrgId: '', sourceUid: 'u1' }).refusal,
        'invalid-argument'
      );
      assert.strictEqual(
        validateTransferRequest({ targetOrgId: 'org1' }).refusal,
        'invalid-argument'
      );
      assert.strictEqual(
        validateTransferRequest({ targetOrgId: 'org1', sourceEmail: 'bad' })
          .refusal,
        'invalid-email'
      );
      const tooMany = Array.from(
        { length: MAX_TRANSFER_SCENES + 1 },
        (_, i) => `s${i}`
      );
      assert.strictEqual(
        validateTransferRequest({ targetOrgId: 'org1', sceneIds: tooMany })
          .refusal,
        'too-many'
      );
    });
  });
});
