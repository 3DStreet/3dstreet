/* global describe, it */

/**
 * Scene visibility (#1267): who may read a scene (getScene) and who may
 * change its visibility (setSceneVisibility). Rules-side checks are in
 * test/rules/scenes.rules.test.js.
 */

const assert = require('assert');
const {
  sceneVisibility,
  sceneAllowsRemix,
  canReadScene,
  visibilityChangeRefusal,
  remixChangeRefusal,
  communityPostLevel,
  readCommunityPostLevel,
  minimalCommunityMessage,
  createRestrictedScene
} = require('../../public/functions/scene-visibility.js');

const AUTHOR = 'author-uid';

describe('scene visibility', () => {
  describe('sceneVisibility', () => {
    it('treats a scene without the field as public', () => {
      assert.strictEqual(sceneVisibility({ author: AUTHOR }), 'public');
    });

    it('returns the stored value', () => {
      assert.strictEqual(sceneVisibility({ visibility: 'private' }), 'private');
    });
  });

  describe('canReadScene', () => {
    it('lets anyone read public, unlisted and legacy scenes', () => {
      for (const scene of [
        { author: AUTHOR },
        { author: AUTHOR, visibility: 'public' },
        { author: AUTHOR, visibility: 'unlisted' }
      ]) {
        assert.strictEqual(canReadScene(scene, null), true);
        assert.strictEqual(canReadScene(scene, 'someone'), true);
      }
    });

    it('lets only the author read a private scene', () => {
      const scene = { author: AUTHOR, visibility: 'private' };
      assert.strictEqual(canReadScene(scene, AUTHOR), true);
      assert.strictEqual(canReadScene(scene, 'someone'), false);
      assert.strictEqual(canReadScene(scene, null), false);
    });

    it('lets only org members read a private team scene, not its author', () => {
      const scene = { author: AUTHOR, orgId: 'org1', visibility: 'private' };
      assert.strictEqual(canReadScene(scene, 'member', true), true);
      assert.strictEqual(canReadScene(scene, AUTHOR, false), false);
      assert.strictEqual(canReadScene(scene, null, true), false);
      assert.strictEqual(
        canReadScene({ ...scene, visibility: 'unlisted' }, null),
        true
      );
    });

    it('never matches a private scene that has no author', () => {
      assert.strictEqual(
        canReadScene({ visibility: 'private' }, undefined),
        false
      );
    });
  });

  describe('community posts of AI outputs', () => {
    const job = (extra = {}) => ({
      source: 'editor',
      generationParams: { scene_id: 's1' },
      ...extra
    });
    const noScene = { generationParams: { scene_id: null } };

    it('shows everything from a public scene paid personally', () => {
      for (const scene of [{ visibility: 'public' }, {}]) {
        assert.strictEqual(communityPostLevel(job(), scene), 'full');
      }
    });

    it('shows the minimum from any other scene, or one that cannot be read', () => {
      for (const scene of [
        { visibility: 'unlisted' },
        { visibility: 'private' },
        null
      ]) {
        assert.strictEqual(communityPostLevel(job(), scene), 'minimal');
        assert.strictEqual(
          communityPostLevel(job({ source: 'generator' }), scene),
          'minimal'
        );
      }
    });

    it('without a scene: full in the generator, minimal in the editor', () => {
      assert.strictEqual(
        communityPostLevel(job({ ...noScene, source: 'generator' }), null),
        'full'
      );
      assert.strictEqual(communityPostLevel(job(noScene), null), 'minimal');
      assert.strictEqual(communityPostLevel({}, null), 'minimal');
    });

    it('shows the minimum whenever a team paid', () => {
      const team = { chargedOrgId: 'org1' };
      assert.strictEqual(
        communityPostLevel(job(team), { visibility: 'public' }),
        'minimal'
      );
      assert.strictEqual(
        communityPostLevel(
          job({ ...team, ...noScene, source: 'generator' }),
          null
        ),
        'minimal'
      );
    });

    it('a failed scene read is minimal', async () => {
      for (const sceneId of ['unreadable/path', { a: 1 }]) {
        assert.strictEqual(
          await readCommunityPostLevel(
            job({ generationParams: { scene_id: sceneId } })
          ),
          'minimal'
        );
      }
    });

    it('the minimal message holds only model, app and time', () => {
      assert.deepStrictEqual(
        minimalCommunityMessage({
          kind: 'image',
          modelName: 'Model X',
          source: 'generator',
          at: new Date(0)
        }),
        {
          embeds: [
            {
              title: 'Private AI image generated',
              fields: [
                { name: 'Model', value: 'Model X', inline: true },
                { name: 'App', value: 'Generator', inline: true }
              ],
              timestamp: '1970-01-01T00:00:00.000Z'
            }
          ]
        }
      );
    });
  });

  describe('createRestrictedScene', () => {
    it('refuses public, unknown values and non-Pro users', async () => {
      const isPro = async () => false;
      const create = (visibility) =>
        createRestrictedScene({ uid: AUTHOR, visibility, isPro });
      assert.deepStrictEqual(await create('public'), {
        reason: 'invalid-visibility'
      });
      assert.deepStrictEqual(await create(undefined), {
        reason: 'invalid-visibility'
      });
      assert.deepStrictEqual(await create('private'), {
        reason: 'pro-required'
      });
      assert.deepStrictEqual(await create('unlisted'), {
        reason: 'pro-required'
      });
    });
  });

  describe('visibilityChangeRefusal', () => {
    const scene = { author: AUTHOR, visibility: 'public' };
    const notCalled = () => {
      throw new Error('isPro must not be looked up');
    };

    it('lets the author make a scene less restricted without a Pro lookup', async () => {
      for (const [from, visibility] of [
        ['public', 'public'],
        ['unlisted', 'unlisted'],
        ['unlisted', 'public'],
        ['private', 'unlisted'],
        ['private', 'public']
      ]) {
        assert.strictEqual(
          await visibilityChangeRefusal({
            scene: { author: AUTHOR, visibility: from },
            uid: AUTHOR,
            visibility,
            isPro: notCalled
          }),
          null,
          `${from} -> ${visibility}`
        );
      }
    });

    it('requires Pro to make a scene unlisted or more restricted', async () => {
      for (const [from, visibility] of [
        ['public', 'unlisted'],
        ['public', 'private'],
        ['unlisted', 'private']
      ]) {
        for (const isPro of [true, false]) {
          assert.strictEqual(
            await visibilityChangeRefusal({
              scene: { author: AUTHOR, visibility: from },
              uid: AUTHOR,
              visibility,
              isPro: async () => isPro
            }),
            isPro ? null : 'pro-required',
            `${from} -> ${visibility}`
          );
        }
      }
    });

    it('lets a Pro author make a scene private', async () => {
      assert.strictEqual(
        await visibilityChangeRefusal({
          scene,
          uid: AUTHOR,
          visibility: 'private',
          isPro: async () => true
        }),
        null
      );
    });

    it('refuses private to a non-Pro author', async () => {
      assert.strictEqual(
        await visibilityChangeRefusal({
          scene,
          uid: AUTHOR,
          visibility: 'private',
          isPro: async () => false
        }),
        'pro-required'
      );
    });

    it('refuses anyone but the author, before any Pro lookup', async () => {
      assert.strictEqual(
        await visibilityChangeRefusal({
          scene,
          uid: 'someone',
          visibility: 'private',
          isPro: notCalled
        }),
        'not-author'
      );
    });

    it('on a team scene, lets whoever may edit it change sharing, without a Pro check', async () => {
      const teamScene = {
        author: AUTHOR,
        orgId: 'org1',
        visibility: 'private'
      };
      for (const role of ['owner', 'admin']) {
        assert.strictEqual(
          await visibilityChangeRefusal({
            scene: teamScene,
            uid: 'someone',
            visibility: 'public',
            isPro: notCalled,
            orgRole: async () => role
          }),
          null
        );
      }
      // Members change sharing like they edit: any scene, or only their own
      // when the team limits them to their own.
      const change = (role, uid, org) =>
        visibilityChangeRefusal({
          scene: teamScene,
          uid,
          visibility: 'private',
          isPro: notCalled,
          orgRole: async () => role,
          ...(org && { org: async () => org })
        });
      const ownOnly = { status: 'active', memberEditScope: 'own' };
      assert.strictEqual(await change('member', 'other-member'), null);
      assert.strictEqual(await change('member', AUTHOR, ownOnly), null);
      assert.strictEqual(
        await change('member', 'other-member', ownOnly),
        'not-manager'
      );
      for (const role of ['viewer', null]) {
        assert.strictEqual(await change(role, AUTHOR), 'not-manager');
      }
    });

    it('lets members open a team scene beyond the team only when the team allows it', async () => {
      const scene = { author: AUTHOR, orgId: 'org1', visibility: 'private' };
      const publish = (role, org) =>
        visibilityChangeRefusal({
          scene,
          uid: AUTHOR,
          visibility: 'unlisted',
          isPro: notCalled,
          orgRole: async () => role,
          org: async () => org
        });
      assert.strictEqual(
        await publish('member', { status: 'active' }),
        'members-cannot-publish'
      );
      assert.strictEqual(
        await publish('member', { status: 'active', membersCanPublish: true }),
        null
      );
      assert.strictEqual(await publish('admin', { status: 'active' }), null);
    });

    it('on an inactive team, refuses every change', async () => {
      for (const visibility of ['public', 'private']) {
        assert.strictEqual(
          await visibilityChangeRefusal({
            scene: { author: AUTHOR, orgId: 'org1', visibility: 'private' },
            uid: AUTHOR,
            visibility,
            isPro: notCalled,
            orgRole: async () => 'owner',
            org: async () => ({ status: 'inactive' })
          }),
          'org-inactive'
        );
      }
    });

    it('refuses a missing scene and an unknown value', async () => {
      assert.strictEqual(
        await visibilityChangeRefusal({
          scene: null,
          uid: AUTHOR,
          visibility: 'public',
          isPro: notCalled
        }),
        'not-found'
      );
      assert.strictEqual(
        await visibilityChangeRefusal({
          scene,
          uid: AUTHOR,
          visibility: 'secret',
          isPro: notCalled
        }),
        'invalid-visibility'
      );
    });
  });

  describe('remix controls', () => {
    const scene = { author: AUTHOR, visibility: 'public' };
    const notCalled = () => {
      throw new Error('isPro must not be looked up');
    };

    it('defaults allowRemix to true when omitted', () => {
      assert.strictEqual(sceneAllowsRemix({ author: AUTHOR }), true);
      assert.strictEqual(sceneAllowsRemix({ allowRemix: true }), true);
      assert.strictEqual(sceneAllowsRemix({ allowRemix: false }), false);
    });

    it('requires Pro to turn off remixing on a personal scene; turning back on needs no Pro', async () => {
      assert.strictEqual(
        await remixChangeRefusal({
          scene,
          uid: AUTHOR,
          allowRemix: false,
          isPro: async () => false
        }),
        'pro-required'
      );
      assert.strictEqual(
        await remixChangeRefusal({
          scene,
          uid: AUTHOR,
          allowRemix: false,
          isPro: async () => true
        }),
        null
      );
      assert.strictEqual(
        await remixChangeRefusal({
          scene: { ...scene, allowRemix: false },
          uid: AUTHOR,
          allowRemix: true,
          isPro: notCalled
        }),
        null
      );
      assert.strictEqual(
        await remixChangeRefusal({
          scene: { ...scene, allowRemix: false },
          uid: AUTHOR,
          allowRemix: false,
          isPro: notCalled
        }),
        null
      );
    });

    it('refuses non-authors, invalid values and missing scenes', async () => {
      assert.strictEqual(
        await remixChangeRefusal({
          scene,
          uid: 'someone',
          allowRemix: false,
          isPro: notCalled
        }),
        'not-author'
      );
      assert.strictEqual(
        await remixChangeRefusal({
          scene,
          uid: AUTHOR,
          allowRemix: 'no',
          isPro: notCalled
        }),
        'invalid-remix'
      );
      assert.strictEqual(
        await remixChangeRefusal({
          scene: null,
          uid: AUTHOR,
          allowRemix: false,
          isPro: notCalled
        }),
        'not-found'
      );
    });

    it('lets whoever may edit an active team’s scene toggle remixing without a Pro check', async () => {
      const teamScene = { author: AUTHOR, orgId: 'org1', visibility: 'public' };
      for (const role of ['owner', 'admin']) {
        assert.strictEqual(
          await remixChangeRefusal({
            scene: teamScene,
            uid: 'manager-uid',
            allowRemix: false,
            isPro: notCalled,
            orgRole: async () => role
          }),
          null
        );
      }
      assert.strictEqual(
        await remixChangeRefusal({
          scene: teamScene,
          uid: 'other-member',
          allowRemix: false,
          isPro: notCalled,
          orgRole: async () => 'member',
          org: async () => ({ status: 'active', memberEditScope: 'own' })
        }),
        'not-manager'
      );
      for (const role of ['viewer', null]) {
        assert.strictEqual(
          await remixChangeRefusal({
            scene: teamScene,
            uid: AUTHOR,
            allowRemix: false,
            isPro: notCalled,
            orgRole: async () => role
          }),
          'not-manager'
        );
      }
      assert.strictEqual(
        await remixChangeRefusal({
          scene: teamScene,
          uid: AUTHOR,
          allowRemix: false,
          isPro: notCalled,
          orgRole: async () => 'owner',
          org: async () => ({ status: 'inactive' })
        }),
        'org-inactive'
      );
    });
  });
});
