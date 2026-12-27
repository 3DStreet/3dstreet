/**
 * Team scenes and projects (#1267 Phase 2, docs/team-scenes.md).
 *
 * A team scene has an orgId and an optional projectId; projects are folders
 * of a team's scenes (orgs/{orgId}/projects/{projectId}). Firestore rules
 * let org editors create team scenes and save them while holding the edit
 * lock; these callables do what the rules don't allow from the client:
 * creating, renaming and deleting projects, and moving a scene into a team or between
 * its projects.
 */

const { randomUUID } = require('crypto');
const admin = require('firebase-admin');
const { FieldValue } = require('firebase-admin/firestore');
const { OrgError, callable, requireAuth } = require('./orgs.js');
const {
  normalizeOrgName,
  isValidOrgName,
  canManageOrg,
  takesSeat,
  canEditTeamItem,
  mayPublishTeamScene
} = require('./org-utils.js');

const { isUserProInternal } = require('./token-management.js');
const { copySceneAssetsToTeam } = require('./team-assets.js');
const { repointSceneAssets } = require('./team-assets-utils.js');

const db = () => admin.firestore();
const orgRef = (orgId) => db().collection('orgs').doc(orgId);
const projectRef = (orgId, projectId) => orgRef(orgId).collection('projects').doc(projectId);

/**
 * The actor's role in an active org, and the org's data; refuses non-members
 * and inactive orgs.
 */
async function requireOrgMember(tx, orgId, uid) {
  const org = await tx.get(orgRef(orgId));
  if (!org.exists) throw new OrgError('org-not-found');
  if (org.data().status !== 'active') throw new OrgError('org-inactive');
  const member = await tx.get(orgRef(orgId).collection('members').doc(uid));
  if (!member.exists) throw new OrgError('not-member');
  return { role: member.data().role, org: org.data() };
}

const requireOrgRole = async (tx, orgId, uid) =>
  (await requireOrgMember(tx, orgId, uid)).role;

/** Owners, admins and members (not viewers) create projects. */
async function createProject({ actorUid, orgId, name }) {
  if (!isValidOrgName(name)) throw new OrgError('invalid-name');
  const ref = orgRef(orgId).collection('projects').doc();
  await db().runTransaction(async (tx) => {
    const role = await requireOrgRole(tx, orgId, actorUid);
    if (!takesSeat(role)) throw new OrgError('not-editor');
    tx.set(ref, {
      name: normalizeOrgName(name),
      createdBy: actorUid,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });
  });
  return { orgId, projectId: ref.id, name: normalizeOrgName(name) };
}

/** Managers, or the project's creator, rename it. */
async function renameProject({ actorUid, orgId, projectId, name }) {
  if (!isValidOrgName(name)) throw new OrgError('invalid-name');
  await db().runTransaction(async (tx) => {
    const role = await requireOrgRole(tx, orgId, actorUid);
    const project = await tx.get(projectRef(orgId, projectId));
    if (!project.exists) throw new OrgError('project-not-found');
    if (!canManageOrg(role) && project.data().createdBy !== actorUid) {
      throw new OrgError('not-manager');
    }
    tx.update(projectRef(orgId, projectId), {
      name: normalizeOrgName(name),
      updatedAt: FieldValue.serverTimestamp()
    });
  });
  return { orgId, projectId, name: normalizeOrgName(name) };
}

/**
 * Managers, or the project's creator, delete a project, only once it's
 * empty: a delete never takes a scene with it or leaves one pointing at a
 * missing project. Its scenes are moved out first (to another project or
 * to no project).
 */
async function deleteProject({ actorUid, orgId, projectId }) {
  if (typeof projectId !== 'string' || !projectId) throw new OrgError('invalid-argument');
  await db().runTransaction(async (tx) => {
    const role = await requireOrgRole(tx, orgId, actorUid);
    const project = await tx.get(projectRef(orgId, projectId));
    if (!project.exists) throw new OrgError('project-not-found');
    if (!canManageOrg(role) && project.data().createdBy !== actorUid) {
      throw new OrgError('not-manager');
    }
    const inProject = await tx.get(
      db()
        .collection('scenes')
        .where('orgId', '==', orgId)
        .where('projectId', '==', projectId)
        .limit(1)
    );
    if (!inProject.empty) throw new OrgError('project-not-empty');
    tx.delete(projectRef(orgId, projectId));
  });
  return { orgId, projectId };
}

/**
 * Who may move `scene` into project `projectId` of team `orgId`; returns
 * the actor's role and the org, or throws. Reads only, so it runs both
 * before the asset copies and again in the move's transaction.
 */
async function checkMove(tx, { actorUid, sceneRef, orgId, projectId }) {
  const snapshot = await tx.get(sceneRef);
  if (!snapshot.exists) throw new OrgError('scene-not-found');
  const scene = snapshot.data();
  const { role, org } = await requireOrgMember(tx, orgId, actorUid);
  if (!takesSeat(role)) throw new OrgError('not-editor');
  if (scene.orgId) {
    if (scene.orgId !== orgId) throw new OrgError('invalid-move');
    // A team set to "members edit only their own" (docs/team-scenes.md).
    if (!canEditTeamItem({ role, org, creatorUid: scene.author, uid: actorUid })) {
      throw new OrgError('own-only');
    }
    // The move drops the lock: not under a teammate who is editing.
    const lock = scene.editLock;
    if (lock && lock.uid !== actorUid && lock.expiresAt?.toMillis() > Date.now()) {
      throw new OrgError('scene-locked');
    }
  } else if (scene.author !== actorUid) {
    throw new OrgError('not-author');
  }
  if (projectId) {
    const project = await tx.get(projectRef(orgId, projectId));
    if (!project.exists) throw new OrgError('project-not-found');
  }
  return { scene, role, org };
}

/** What a client needs to point its open scene at the team's copies. */
const carriedAssetsOf = ({ replacements, copied, reused, skipped }, ownerUid) => ({
  assets: [...replacements].map(([fromAssetId, { assetId, url, type }]) => ({
    fromAssetId,
    fromOwnerUid: ownerUid,
    assetId,
    url,
    type
  })),
  copied,
  reused,
  skipped
});

/**
 * Move a scene into a team project, or between projects of its team
 * (projectId null = no project).
 *   personal → team: by its author, an editor of the target org. A private
 *     scene stays private, which now means team-only; so does any scene a
 *     member moves into a team that doesn't let members publish. The
 *     author's own assets in it are copied into the team's library and the
 *     scene points at the copies (docs/team-assets.md): a team scene uses
 *     only its team's assets.
 *   team → team: by an editor of its org, within that org, unless someone
 *     else is editing the scene (holds a live edit lock).
 * Leaving a team (team → personal or another team) isn't supported.
 */
async function moveScene({ actorUid, sceneId, orgId, projectId = null }) {
  if (typeof sceneId !== 'string' || !sceneId || typeof orgId !== 'string' || !orgId) {
    throw new OrgError('invalid-argument');
  }
  const sceneRef = db().collection('scenes').doc(sceneId);
  const args = { actorUid, sceneRef, orgId, projectId };
  // Checked before anything is copied: a refused move copies nothing.
  const before = await db().runTransaction((tx) => checkMove(tx, args));
  // Copied outside the transaction (Storage), before the move: a failed
  // copy leaves the scene where it was, and a retry reuses what was copied.
  const carried = before.scene.orgId
    ? null
    : await copySceneAssetsToTeam({
        org: before.org,
        orgId,
        ownerUid: actorUid,
        data: before.scene.data,
        addedBy: actorUid,
        sceneId
      });
  return db().runTransaction(async (tx) => {
    const { scene, role, org } = await checkMove(tx, args);
    // A member can't bring a public or unlisted scene into a team that
    // keeps publishing to its managers: it becomes team-only.
    const visibility =
      !scene.orgId && !mayPublishTeamScene(role, org) ? 'private' : undefined;
    const repointed =
      carried && carried.replacements.size
        ? repointSceneAssets(scene.data, {
            ownerUid: actorUid,
            orgId,
            replacements: carried.replacements
          })
        : null;
    // A move is not a content change: updateTimestamp (the lists' sort
    // key) is left alone, and any edit lock is dropped.
    tx.update(sceneRef, {
      orgId,
      projectId: projectId || null,
      editLock: null,
      ...(visibility && { visibility }),
      ...(repointed?.count && { data: repointed.data })
    });
    return {
      sceneId,
      orgId,
      projectId: projectId || null,
      visibility: visibility || scene.visibility || 'public',
      ...(carried && carriedAssetsOf(carried, actorUid))
    };
  });
}

/**
 * For a team scene that still places personal assets of the caller (moved in
 * before moves carried them): copy the caller's own personal assets that the
 * saved scene places into the team's library. Never copies another user's
 * personal assets: `scene.data` is writable by any editor of the scene, so
 * copying another member's assets from it would bypass private asset rules.
 * Doesn't change the scene: the caller's editor, which holds the edit lock,
 * points it at the copies and saves (carriedAssetsOf's `assets`).
 */
async function copySceneAssets({ actorUid, sceneId }) {
  if (typeof sceneId !== 'string' || !sceneId) throw new OrgError('invalid-argument');
  const snapshot = await db().collection('scenes').doc(sceneId).get();
  if (!snapshot.exists) throw new OrgError('scene-not-found');
  const scene = snapshot.data();
  if (!scene.orgId || !scene.author) throw new OrgError('invalid-argument');
  const { role, org } = await db().runTransaction((tx) =>
    requireOrgMember(tx, scene.orgId, actorUid)
  );
  if (!takesSeat(role)) throw new OrgError('not-editor');
  if (!canEditTeamItem({ role, org, creatorUid: scene.author, uid: actorUid })) {
    throw new OrgError('own-only');
  }
  const carried = await copySceneAssetsToTeam({
    org,
    orgId: scene.orgId,
    ownerUid: actorUid,
    data: scene.data,
    addedBy: actorUid,
    sceneId
  });
  return { sceneId, orgId: scene.orgId, ...carriedAssetsOf(carried, actorUid) };
}

/**
 * Copy a team scene to its creator's own scenes; the team keeps the
 * original. Its creator only, still in the team (any role), when the team
 * allows it (`memberCopyToPersonal`) or they manage it. Works while the team
 * is inactive. The copy is private with Pro, else public, and then only
 * when the caller accepted that (`acceptPublic`).
 */
async function copySceneToPersonal({ uid, sceneId, acceptPublic = false, isPro }) {
  if (typeof sceneId !== 'string' || !sceneId) throw new OrgError('invalid-argument');
  const snapshot = await db().collection('scenes').doc(sceneId).get();
  if (!snapshot.exists) throw new OrgError('scene-not-found');
  const scene = snapshot.data();
  if (!scene.orgId) throw new OrgError('invalid-argument');
  const [org, member] = await Promise.all([
    orgRef(scene.orgId).get(),
    orgRef(scene.orgId).collection('members').doc(uid).get()
  ]);
  if (!org.exists || !member.exists) throw new OrgError('not-member');
  const allowed = canManageOrg(member.data().role) || org.data().memberCopyToPersonal === true;
  if (scene.author !== uid || !allowed) throw new OrgError('copy-not-allowed');
  const visibility = (await isPro()) ? 'private' : 'public';
  if (visibility === 'public' && acceptPublic !== true) throw new OrgError('would-be-public');
  const copyId = randomUUID();
  const now = FieldValue.serverTimestamp();
  await db().collection('scenes').doc(copyId).set({
    author: uid,
    orgId: null,
    visibility,
    title: scene.title || null,
    version: scene.version || null,
    data: scene.data || null,
    memory: scene.memory || null,
    copiedFrom: sceneId,
    createTimestamp: now,
    updateTimestamp: now
  });
  return { sceneId: copyId, visibility };
}

const orgCopySceneToPersonal = callable(
  (data, context) => {
    const uid = requireAuth(context);
    return copySceneToPersonal({
      uid,
      sceneId: data.sceneId,
      acceptPublic: data.acceptPublic,
      isPro: () => isUserProInternal(uid)
    });
  },
  { secrets: ['ALLOWED_PRO_TEAM_DOMAINS'] }
);

const orgCreateProject = callable((data, context) =>
  createProject({ actorUid: requireAuth(context), orgId: data.orgId, name: data.name })
);

const orgRenameProject = callable((data, context) =>
  renameProject({
    actorUid: requireAuth(context),
    orgId: data.orgId,
    projectId: data.projectId,
    name: data.name
  })
);

const orgDeleteProject = callable((data, context) =>
  deleteProject({
    actorUid: requireAuth(context),
    orgId: data.orgId,
    projectId: data.projectId
  })
);

// Both copy a scene's asset files (up to gigabytes each): more than the
// default 60 s.
const ASSET_COPY_TIMEOUT_SECONDS = 300;

const orgCopySceneAssets = callable(
  (data, context) =>
    copySceneAssets({ actorUid: requireAuth(context), sceneId: data.sceneId }),
  { timeoutSeconds: ASSET_COPY_TIMEOUT_SECONDS }
);

const orgMoveScene = callable(
  (data, context) =>
    moveScene({
      actorUid: requireAuth(context),
      sceneId: data.sceneId,
      orgId: data.orgId,
      projectId: data.projectId || null
    }),
  { timeoutSeconds: ASSET_COPY_TIMEOUT_SECONDS }
);

module.exports = {
  createProject,
  renameProject,
  deleteProject,
  moveScene,
  copySceneAssets,
  orgCopySceneAssets,
  orgCreateProject,
  orgRenameProject,
  orgDeleteProject,
  orgMoveScene,
  copySceneToPersonal,
  orgCopySceneToPersonal
};
