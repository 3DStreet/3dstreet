/**
 * Which library an AI generation is saved to (docs/team-assets.md, "AI
 * generations"): the user's own assets, or the library of the team they were
 * working in when they submitted it.
 *
 * The client sends that team as `library_org_id`. The job records it as
 * `libraryOrgId`, only when the user holds a seat there. It is checked again
 * when the result is saved: if the user left the team or it went inactive in
 * the meantime, the result goes to their own assets, so a paid generation is
 * never lost. Not `chargedOrgId`: that is who paid, and a team pays for its
 * members' personal work too.
 *
 * Like personal AI outputs, the result is saved even when the library is
 * full; it counts toward the team's storage (onTeamAssetWritten).
 */

const admin = require('firebase-admin');
const { OrgError, publicNameOf } = require('./orgs.js');
const { requireTeamRole } = require('./team-assets.js');

/** The team if `userId` may add assets to its library now, else null. */
async function resolveLibraryOrg(userId, orgId) {
  if (typeof orgId !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(orgId)) return null;
  try {
    await requireTeamRole({ uid: userId, orgId, action: 'add' });
    return orgId;
  } catch (error) {
    if (!(error instanceof OrgError)) throw error;
    console.warn(
      `generation-library: ${userId} can't save to team ${orgId} (${error.reason}); using their own assets`
    );
    return null;
  }
}

/**
 * Where a finished job's asset goes: its Storage paths, its doc, and the
 * owner fields of that doc (a team asset has no userId or visibility).
 * `folder` is the personal per-type folder ('images', 'splats', ...).
 */
async function generationDestination({ userId, assetId, folder, job }) {
  const db = admin.firestore();
  const orgId = await resolveLibraryOrg(userId, job.libraryOrgId);
  if (orgId) {
    return {
      orgId,
      pathFor: (name) => `orgs/${orgId}/assets/${assetId}/${name}`,
      ref: db.collection('orgs').doc(orgId).collection('assets').doc(assetId),
      ownerFields: {
        orgId,
        addedBy: userId,
        addedByName: await publicNameOf(userId)
      }
    };
  }
  return {
    orgId: null,
    pathFor: (name) => `users/${userId}/assets/${folder}/${name}`,
    ref: db.collection('users').doc(userId).collection('assets').doc(assetId),
    ownerFields: { userId, visibility: 'unlisted' }
  };
}

/** Owner key of a finished job's asset (src/shared/assets/assetOwner.js). */
const jobAssetOwner = (userId, job) =>
  job.libraryOrgId ? `org:${job.libraryOrgId}` : userId;

module.exports = { resolveLibraryOrg, generationDestination, jobAssetOwner };
