/* global describe, it */

/**
 * Pure rules for the 3DStreet Admin AI outputs feed (#admin/feed, P4 4.5).
 */

const assert = require('assert');
const {
  classifyJobVisibility,
  serializeJobForAdmin,
  matchesAdminFeedFilters
} = require('../../public/functions/admin-ai-feed-utils.js');

describe('admin-ai-feed-utils', () => {
  describe('classifyJobVisibility', () => {
    it('marks team-paid jobs and team scenes as team', () => {
      assert.deepStrictEqual(
        classifyJobVisibility({ chargedOrgId: 'org1' }, null, 'Acme Planning'),
        {
          level: 'team',
          label: 'Team · Acme Planning',
          teamName: 'Acme Planning'
        }
      );
      assert.deepStrictEqual(
        classifyJobVisibility(
          { generationParams: { scene_id: 's1' } },
          { orgId: 'org1', visibility: 'private' },
          'Acme Planning'
        ),
        {
          level: 'team',
          label: 'Team only · Acme Planning',
          teamName: 'Acme Planning'
        }
      );
    });

    it('follows personal scene visibility and source defaults', () => {
      const withScene = {
        source: 'editor',
        generationParams: { scene_id: 's1' }
      };
      assert.strictEqual(
        classifyJobVisibility(withScene, { visibility: 'public' }).level,
        'public'
      );
      assert.strictEqual(
        classifyJobVisibility(withScene, { visibility: 'unlisted' }).level,
        'unlisted'
      );
      assert.strictEqual(
        classifyJobVisibility(withScene, { visibility: 'private' }).level,
        'private'
      );
      assert.strictEqual(
        classifyJobVisibility(withScene, null).level,
        'private'
      );
      assert.deepStrictEqual(
        classifyJobVisibility({ source: 'generator' }, null),
        { level: 'public', label: 'Generator', teamName: null }
      );
      assert.deepStrictEqual(
        classifyJobVisibility({ source: 'editor' }, null),
        { level: 'private', label: 'No saved scene', teamName: null }
      );
    });
  });

  describe('serializeJobForAdmin', () => {
    it('shows who paid apart from the scene: a team-paid run from no saved scene', () => {
      const item = serializeJobForAdmin({
        jobId: 'j2',
        uid: 'u1',
        job: { kind: 'image', source: 'editor', chargedOrgId: 'org1' },
        orgName: 'QA Team'
      });
      assert.strictEqual(item.visibility.level, 'team');
      assert.strictEqual(item.payerTeamName, 'QA Team');
      assert.strictEqual(item.sceneVisibility.label, 'No saved scene');
    });

    it('strips webhookSecret and normalizes output URL and timestamps', () => {
      const item = serializeJobForAdmin({
        jobId: 'j1',
        uid: 'u1',
        job: {
          kind: 'image',
          status: 'succeeded',
          provider: 'replicate',
          model: 'nano-banana',
          source: 'editor',
          webhookSecret: 'super-secret-value',
          imageUrl: 'https://storage.example.test/img.jpg',
          tokenCost: 4,
          generationParams: {
            prompt: 'sunny street with bike lanes',
            scene_id: 'scene-1'
          },
          createdAt: { toMillis: () => 1700000000000 },
          completedAt: { toMillis: () => 1700000005000 }
        },
        user: { email: 'ana@example.test', displayName: 'Ana' },
        scene: { title: 'Main St', visibility: 'unlisted' }
      });

      assert.strictEqual('webhookSecret' in item, false);
      assert.strictEqual(
        item.outputUrl,
        'https://storage.example.test/img.jpg'
      );
      assert.strictEqual(item.visibility.level, 'unlisted');
      assert.strictEqual(item.sceneTitle, 'Main St');
      assert.strictEqual(item.userEmail, 'ana@example.test');
      assert.strictEqual(item.createdAt, 1700000000000);
      assert.strictEqual(item.completedAt, 1700000005000);
    });
  });

  describe('matchesAdminFeedFilters', () => {
    const sample = {
      jobId: 'j1',
      uid: 'u1',
      userEmail: 'ana@example.test',
      kind: 'video',
      status: 'succeeded',
      source: 'generator',
      model: 'Veo 3.1 Fast',
      prompt: 'rainy downtown transit plaza',
      visibility: { level: 'team', label: 'Team · Metro', teamName: 'Metro' }
    };

    it('matches combined filters and text search', () => {
      assert.strictEqual(matchesAdminFeedFilters(sample, {}), true);
      assert.strictEqual(
        matchesAdminFeedFilters(sample, {
          kind: 'video',
          status: 'succeeded',
          visibility: 'team',
          source: 'generator',
          search: 'transit'
        }),
        true
      );
      assert.strictEqual(
        matchesAdminFeedFilters(sample, { kind: 'image' }),
        false
      );
      assert.strictEqual(
        matchesAdminFeedFilters(sample, { visibility: 'public' }),
        false
      );
      assert.strictEqual(
        matchesAdminFeedFilters(sample, { search: 'nonexistent' }),
        false
      );
    });
  });
});
