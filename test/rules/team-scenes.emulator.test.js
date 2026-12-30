/**
 * Emulator-backed tests for team scenes (#1267 Phase 2, team-scenes.js and
 * scene-visibility.js): projects, moving scenes into a team, and who reads a
 * team-only scene.
 *
 * Runs under `npm run test:rules`. firebase-admin must be the instance
 * public/functions sees — hence createRequire anchored there.
 */

import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const functionsRequire = createRequire(
  resolve(__dirname, '../../public/functions/index.js')
);
const admin = functionsRequire('firebase-admin');

let db;
let teamScenes;
let visibility;
let seq = 0;
const uniq = () => `${Date.now().toString(36)}${++seq}`;

const expectReason = (promise, reason) =>
  expect(promise).rejects.toMatchObject({ reason });

async function setupOrg({ status = 'active' } = {}) {
  const orgId = `org-${uniq()}`;
  const uids = {
    owner: `owner-${uniq()}`,
    member: `member-${uniq()}`,
    viewer: `viewer-${uniq()}`,
    outsider: `outsider-${uniq()}`
  };
  await db
    .doc(`orgs/${orgId}`)
    .set({ name: 'Team', plan: 'PRO', seats: 5, status });
  for (const role of ['owner', 'member', 'viewer']) {
    await db
      .doc(`orgs/${orgId}/members/${uids[role]}`)
      .set({ uid: uids[role], role });
  }
  return { orgId, ...uids };
}

async function scene(data) {
  const ref = db.collection('scenes').doc();
  await ref.set({ data: [], updateTimestamp: new Date('2026-11-01'), ...data });
  return ref.id;
}

const sceneDoc = async (id) => (await db.doc(`scenes/${id}`).get()).data();

describe('team scenes (emulator)', () => {
  beforeAll(() => {
    expect(process.env.FIRESTORE_EMULATOR_HOST).toBeTruthy();
    if (!admin.apps.length) {
      admin.initializeApp({ projectId: 'demo-3dstreet-rules' });
    }
    db = admin.firestore();
    teamScenes = functionsRequire('./team-scenes.js');
    visibility = functionsRequire('./scene-visibility.js');
  });

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  describe('projects', () => {
    it('editors create projects; viewers and outsiders cannot', async () => {
      const t = await setupOrg();
      const created = await teamScenes.createProject({
        actorUid: t.member,
        orgId: t.orgId,
        name: '  2026  TOD Visuals '
      });
      const project = (
        await db.doc(`orgs/${t.orgId}/projects/${created.projectId}`).get()
      ).data();
      expect(project).toMatchObject({
        name: '2026 TOD Visuals',
        createdBy: t.member
      });
      await expectReason(
        teamScenes.createProject({
          actorUid: t.viewer,
          orgId: t.orgId,
          name: 'X'
        }),
        'not-editor'
      );
      await expectReason(
        teamScenes.createProject({
          actorUid: t.outsider,
          orgId: t.orgId,
          name: 'X'
        }),
        'not-member'
      );
    });

    it('an inactive team creates nothing', async () => {
      const t = await setupOrg({ status: 'inactive' });
      await expectReason(
        teamScenes.createProject({
          actorUid: t.owner,
          orgId: t.orgId,
          name: 'X'
        }),
        'org-inactive'
      );
    });

    it('the creator or a manager renames a project', async () => {
      const t = await setupOrg();
      const member2 = `member2-${uniq()}`;
      await db
        .doc(`orgs/${t.orgId}/members/${member2}`)
        .set({ uid: member2, role: 'member' });
      const { projectId } = await teamScenes.createProject({
        actorUid: t.member,
        orgId: t.orgId,
        name: 'Draft'
      });
      await expectReason(
        teamScenes.renameProject({
          actorUid: member2,
          orgId: t.orgId,
          projectId,
          name: 'Nope'
        }),
        'not-manager'
      );
      await teamScenes.renameProject({
        actorUid: t.member,
        orgId: t.orgId,
        projectId,
        name: 'Mine'
      });
      await teamScenes.renameProject({
        actorUid: t.owner,
        orgId: t.orgId,
        projectId,
        name: 'Final'
      });
      expect(
        (await db.doc(`orgs/${t.orgId}/projects/${projectId}`).get()).data()
          .name
      ).toBe('Final');
    });

    it('the creator or a manager deletes a project, only once empty', async () => {
      const t = await setupOrg();
      const member2 = `member2-${uniq()}`;
      await db
        .doc(`orgs/${t.orgId}/members/${member2}`)
        .set({ uid: member2, role: 'member' });
      const { projectId } = await teamScenes.createProject({
        actorUid: t.member,
        orgId: t.orgId,
        name: 'Draft'
      });
      const id = await scene({ author: t.member, orgId: t.orgId, projectId });
      await expectReason(
        teamScenes.deleteProject({
          actorUid: member2,
          orgId: t.orgId,
          projectId
        }),
        'not-manager'
      );
      await expectReason(
        teamScenes.deleteProject({
          actorUid: t.member,
          orgId: t.orgId,
          projectId
        }),
        'project-not-empty'
      );
      await teamScenes.moveScene({
        actorUid: t.member,
        sceneId: id,
        orgId: t.orgId,
        projectId: null
      });
      await teamScenes.deleteProject({
        actorUid: t.owner,
        orgId: t.orgId,
        projectId
      });
      expect(
        (await db.doc(`orgs/${t.orgId}/projects/${projectId}`).get()).exists
      ).toBe(false);
      expect((await sceneDoc(id)).orgId).toBe(t.orgId);
    });
  });

  describe('moveScene', () => {
    it('refuses to move a scene from under a teammate who is editing it', async () => {
      const t = await setupOrg();
      const lockedBy = (uid, ms) =>
        scene({
          author: t.member,
          orgId: t.orgId,
          editLock: { uid, name: '@x', expiresAt: new Date(Date.now() + ms) }
        });
      const move = (sceneId) =>
        teamScenes.moveScene({
          actorUid: t.member,
          sceneId,
          orgId: t.orgId,
          projectId: null
        });
      const held = await lockedBy(t.owner, 60_000);
      await expectReason(move(held), 'scene-locked');
      expect((await sceneDoc(held)).editLock.uid).toBe(t.owner);
      // Their own lock, and one that expired, don't count.
      await move(await lockedBy(t.member, 60_000));
      await move(await lockedBy(t.owner, -1000));
    });

    it("moves the author's personal scene into a team project, keeping its date", async () => {
      const t = await setupOrg();
      const { projectId } = await teamScenes.createProject({
        actorUid: t.owner,
        orgId: t.orgId,
        name: 'P'
      });
      const id = await scene({
        author: t.member,
        orgId: null,
        visibility: 'private'
      });
      await teamScenes.moveScene({
        actorUid: t.member,
        sceneId: id,
        orgId: t.orgId,
        projectId
      });
      const moved = await sceneDoc(id);
      expect(moved).toMatchObject({
        orgId: t.orgId,
        projectId,
        visibility: 'private',
        editLock: null
      });
      expect(moved.updateTimestamp.toDate().toISOString()).toBe(
        '2026-11-01T00:00:00.000Z'
      );
    });

    it('makes a public scene team-only when a member moves it into a team that keeps publishing to its managers', async () => {
      const t = await setupOrg();
      const fromMember = await scene({
        author: t.member,
        orgId: null,
        visibility: 'public'
      });
      const result = await teamScenes.moveScene({
        actorUid: t.member,
        sceneId: fromMember,
        orgId: t.orgId
      });
      expect(result.visibility).toBe('private');
      expect((await sceneDoc(fromMember)).visibility).toBe('private');

      const fromOwner = await scene({
        author: t.owner,
        orgId: null,
        visibility: 'public'
      });
      await teamScenes.moveScene({
        actorUid: t.owner,
        sceneId: fromOwner,
        orgId: t.orgId
      });
      expect((await sceneDoc(fromOwner)).visibility).toBe('public');

      await db.doc(`orgs/${t.orgId}`).update({ membersCanPublish: true });
      const allowed = await scene({
        author: t.member,
        orgId: null,
        visibility: 'unlisted'
      });
      await teamScenes.moveScene({
        actorUid: t.member,
        sceneId: allowed,
        orgId: t.orgId
      });
      expect((await sceneDoc(allowed)).visibility).toBe('unlisted');
    });

    it("refuses someone else's personal scene, viewers and unknown projects", async () => {
      const t = await setupOrg();
      const id = await scene({
        author: t.owner,
        orgId: null,
        visibility: 'public'
      });
      await expectReason(
        teamScenes.moveScene({
          actorUid: t.member,
          sceneId: id,
          orgId: t.orgId
        }),
        'not-author'
      );
      const viewerScene = await scene({ author: t.viewer, orgId: null });
      await expectReason(
        teamScenes.moveScene({
          actorUid: t.viewer,
          sceneId: viewerScene,
          orgId: t.orgId
        }),
        'not-editor'
      );
      await expectReason(
        teamScenes.moveScene({
          actorUid: t.owner,
          sceneId: id,
          orgId: t.orgId,
          projectId: 'nope'
        }),
        'project-not-found'
      );
    });

    it('moves a team scene between its projects, never to another team', async () => {
      const t = await setupOrg();
      const other = await setupOrg();
      const { projectId } = await teamScenes.createProject({
        actorUid: t.owner,
        orgId: t.orgId,
        name: 'P'
      });
      const id = await scene({
        author: t.owner,
        orgId: t.orgId,
        projectId: null
      });
      await teamScenes.moveScene({
        actorUid: t.member,
        sceneId: id,
        orgId: t.orgId,
        projectId
      });
      expect((await sceneDoc(id)).projectId).toBe(projectId);
      await db
        .doc(`orgs/${other.orgId}/members/${t.member}`)
        .set({ uid: t.member, role: 'member' });
      await expectReason(
        teamScenes.moveScene({
          actorUid: t.member,
          sceneId: id,
          orgId: other.orgId
        }),
        'invalid-move'
      );
    });
  });

  describe('moveScene, members editing only their own', () => {
    it("refuses another member's scene; their own and a manager's moves pass", async () => {
      const t = await setupOrg();
      await db.doc(`orgs/${t.orgId}`).update({ memberEditScope: 'own' });
      const { projectId } = await teamScenes.createProject({
        actorUid: t.owner,
        orgId: t.orgId,
        name: 'P'
      });
      const byOwner = await scene({ author: t.owner, orgId: t.orgId });
      const byMember = await scene({ author: t.member, orgId: t.orgId });
      await expectReason(
        teamScenes.moveScene({
          actorUid: t.member,
          sceneId: byOwner,
          orgId: t.orgId,
          projectId
        }),
        'own-only'
      );
      await teamScenes.moveScene({
        actorUid: t.member,
        sceneId: byMember,
        orgId: t.orgId,
        projectId
      });
      await teamScenes.moveScene({
        actorUid: t.owner,
        sceneId: byMember,
        orgId: t.orgId,
        projectId: null
      });
      expect((await sceneDoc(byMember)).projectId).toBe(null);
    });
  });

  describe('readSceneAccess (getScene)', () => {
    it('serves a team-only scene to its members, not to its author once gone', async () => {
      const t = await setupOrg();
      const id = await scene({
        author: 'former',
        orgId: t.orgId,
        visibility: 'private'
      });
      const data = await sceneDoc(id);
      expect(await visibility.readSceneAccess(data, t.viewer)).toBe(true);
      expect(await visibility.readSceneAccess(data, t.outsider)).toBe(false);
      expect(await visibility.readSceneAccess(data, 'former')).toBe(false);
      expect(await visibility.readSceneAccess(data, null)).toBe(false);
    });
  });

  describe('copySceneToPersonal', () => {
    const copy = (uid, sceneId, { isPro = false, acceptPublic } = {}) =>
      teamScenes.copySceneToPersonal({
        uid,
        sceneId,
        acceptPublic,
        isPro: async () => isPro
      });
    const allow = (orgId) =>
      db.doc(`orgs/${orgId}`).update({ memberCopyToPersonal: true });

    it('is for the creator, in the team, when the team allows it', async () => {
      const t = await setupOrg();
      const id = await scene({
        author: t.member,
        orgId: t.orgId,
        visibility: 'private'
      });
      await expectReason(
        copy(t.member, id, { isPro: true }),
        'copy-not-allowed'
      );
      await allow(t.orgId);
      await expectReason(
        copy(t.owner, id, { isPro: true }),
        'copy-not-allowed'
      );
      await expectReason(copy(t.outsider, id, { isPro: true }), 'not-member');
      const result = await copy(t.member, id, { isPro: true });
      expect(result.visibility).toBe('private');
      expect(await sceneDoc(result.sceneId)).toMatchObject({
        author: t.member,
        orgId: null,
        visibility: 'private',
        copiedFrom: id
      });
      // The team keeps the original.
      expect(await sceneDoc(id)).toMatchObject({
        orgId: t.orgId,
        visibility: 'private'
      });
    });

    it('is public without Pro, only when accepted, also in an inactive team', async () => {
      const t = await setupOrg({ status: 'inactive' });
      await allow(t.orgId);
      const id = await scene({
        author: t.viewer,
        orgId: t.orgId,
        visibility: 'private'
      });
      await expectReason(copy(t.viewer, id), 'would-be-public');
      await expectReason(
        copy(t.viewer, id, { acceptPublic: 'yes' }),
        'would-be-public'
      );
      const { sceneId } = await copy(t.viewer, id, { acceptPublic: true });
      expect((await sceneDoc(sceneId)).visibility).toBe('public');
    });

    it('managers copy their own scenes without the setting; a removed creator cannot', async () => {
      const t = await setupOrg();
      const id = await scene({ author: t.owner, orgId: t.orgId });
      expect((await copy(t.owner, id, { isPro: true })).visibility).toBe(
        'private'
      );
      await allow(t.orgId);
      const gone = await scene({ author: t.outsider, orgId: t.orgId });
      await expectReason(copy(t.outsider, gone, { isPro: true }), 'not-member');
      const personal = await scene({ author: t.owner });
      await expectReason(copy(t.owner, personal), 'invalid-argument');
    });
  });

  describe('onSceneCreated', () => {
    // Runs the trigger with the scene as created, then `now` applied.
    const created = async (data, now = {}) => {
      const id = await scene(data);
      const ref = db.doc(`scenes/${id}`);
      const snapshot = await ref.get();
      if (Object.keys(now).length) await ref.update(now);
      await visibility.onSceneCreated.run(snapshot, {
        params: { sceneId: id }
      });
      return sceneDoc(id);
    };

    it('fills in visibility and orgId, so My scenes and the feed list the scene', async () => {
      const author = `author-${uniq()}`;
      const saved = await created({ author });
      expect(saved).toMatchObject({ visibility: 'public', orgId: null });
      // The lists' sort key is untouched.
      expect(saved.updateTimestamp.toDate()).toEqual(new Date('2026-11-01'));
      const mine = await db
        .collection('scenes')
        .where('author', '==', author)
        .where('orgId', '==', null)
        .get();
      expect(mine.size).toBe(1);
    });

    it('never changes a visibility or team the scene already has', async () => {
      const author = `author-${uniq()}`;
      const team = { visibility: 'private', orgId: 'some-org' };
      expect(await created({ author, ...team })).toMatchObject(team);
      // Set after the scene was created, before the trigger ran.
      expect(await created({ author }, team)).toMatchObject(team);
      expect(
        await created({ author }, { visibility: 'unlisted' })
      ).toMatchObject({ visibility: 'unlisted', orgId: null });
    });

    it('leaves a scene deleted in the meantime deleted', async () => {
      const id = await scene({ author: 'a' });
      const ref = db.doc(`scenes/${id}`);
      const snapshot = await ref.get();
      await ref.delete();
      await visibility.onSceneCreated.run(snapshot, {
        params: { sceneId: id }
      });
      expect((await ref.get()).exists).toBe(false);
    });
  });

  describe('createRestrictedScene', () => {
    it('creates an empty personal scene, restricted from the start', async () => {
      for (const value of ['unlisted', 'private']) {
        const { sceneId } = await visibility.createRestrictedScene({
          uid: 'pro',
          visibility: value,
          isPro: async () => true
        });
        expect(await sceneDoc(sceneId)).toMatchObject({
          author: 'pro',
          orgId: null,
          visibility: value
        });
      }
    });
  });
});
