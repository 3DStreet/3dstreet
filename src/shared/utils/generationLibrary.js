/**
 * The team whose asset library an AI generation is saved to
 * (docs/team-assets.md, "AI generations"), or null for the user's own assets.
 * Sent with every submit as `library_org_id`; the server checks the seat
 * again (public/functions/generation-library.js).
 *
 * The open scene's team when it has one (a team scene uses only its team's
 * assets), else the active team (the team switcher). Only where the user
 * holds a seat in an active team: viewers can't add to a library.
 */
const SEAT_ROLES = ['owner', 'admin', 'member'];

export const generationLibraryOrgId = (currentUser, sceneOrgId = null) => {
  const hasSeat = (orgId) =>
    !!orgId &&
    (currentUser?.orgs || []).some(
      (org) =>
        org.orgId === orgId &&
        org.status === 'active' &&
        SEAT_ROLES.includes(org.role)
    );
  return (
    [sceneOrgId, currentUser?.activeOrgId].find((orgId) => hasSeat(orgId)) ||
    null
  );
};
