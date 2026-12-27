/**
 * How the signed-in user can save the open scene (#1267, docs/team-scenes.md).
 * The one place that answers "is this my scene to save?": personal scenes go
 * by authorship, team scenes by the user's team role and the edit lock.
 */
import useStore from '@/store';
import { canEditTeamItem } from '@shared/utils/teamPermissions';

const EDITOR_ROLES = ['owner', 'admin', 'member'];

/** The user's role in a team, from currentUser.orgs, or null. */
export const teamRoleOf = (currentUser, orgId) =>
  (currentUser?.orgs || []).find((org) => org.orgId === orgId)?.role || null;

export const isTeamEditorRole = (role) => EDITOR_ROLES.includes(role);
export const isTeamManagerRole = (role) => role === 'owner' || role === 'admin';

/** Is the team inactive (read-only), for a member of it? */
export const isTeamInactive = (currentUser, orgId) => {
  const org = (currentUser?.orgs || []).find((o) => o.orgId === orgId);
  return !!org && org.status !== 'active';
};

/**
 * Can the user edit this team scene in place? A seat of the team, and, when
 * the team lets members edit only their own scenes, its author (owners and
 * admins edit all). `authorId` is the scene's author.
 */
export const canEditTeamScene = (currentUser, orgId, authorId) =>
  canEditTeamItem(
    (currentUser?.orgs || []).find((org) => org.orgId === orgId),
    authorId,
    currentUser?.uid
  );

/**
 * Where a brand-new scene goes when nothing else says (the team switcher,
 * docs/settings.md): the user's active team, in no project, when they can
 * edit there; else null (a personal scene).
 */
export const activeTeamTarget = (currentUser) => {
  const orgId = currentUser?.activeOrgId;
  const org = (currentUser?.orgs || []).find((o) => o.orgId === orgId);
  return org && org.status === 'active' && isTeamEditorRole(org.role)
    ? { orgId, projectId: null }
    : null;
};

/**
 * 'new'         no cloud scene yet: the first save creates one
 * 'own'         a personal scene the user wrote: saves in place
 * 'team'        a team scene, and this tab holds the edit lock: saves in place
 * 'team-locked' a team scene the user may edit, but someone else holds the
 *               lock (or this tab hasn't got it yet): nothing is saved
 * 'team-viewer' a team scene the user may only view: nothing is saved
 * 'team-inactive' a scene of an inactive team: nothing is saved
 * 'copy'        someone else's scene: saving makes a personal copy (a copy in
 *               the team for its members: another member's scene when the
 *               team lets members edit only their own)
 */
export function sceneSaveMode(currentUser) {
  if (!STREET.utils.getCurrentSceneId()) return 'new';
  const { sceneOrgId, editLock } = useStore.getState();
  if (sceneOrgId) {
    const role = teamRoleOf(currentUser, sceneOrgId);
    if (!role) return 'copy';
    if (isTeamInactive(currentUser, sceneOrgId)) return 'team-inactive';
    if (!isTeamEditorRole(role)) return 'team-viewer';
    if (
      !canEditTeamScene(currentUser, sceneOrgId, STREET.utils.getAuthorId())
    ) {
      return 'copy';
    }
    return editLock.status === 'mine' ? 'team' : 'team-locked';
  }
  return currentUser && STREET.utils.getAuthorId() === currentUser.uid
    ? 'own'
    : 'copy';
}

/**
 * May the user take a copy of the open scene: Save As, the copy a Save of
 * someone else's scene makes, Export, and the viewer's way into the editor
 * (#2196)? Their own scenes and team scenes they edit, yes. Otherwise only
 * when remixing is on (shareModal: "Others can open a copy in the
 * editor"), and never out of an inactive team or, for a viewer, out of a
 * team-only scene (the copy would publish it).
 */
export function canCopyScene(currentUser) {
  const mode = sceneSaveMode(currentUser);
  if (['new', 'own', 'team', 'team-locked'].includes(mode)) return true;
  if (mode === 'team-inactive') return false;
  const { sceneAllowRemix, sceneVisibility } = useStore.getState();
  if (sceneAllowRemix === false) return false;
  return !(mode === 'team-viewer' && sceneVisibility === 'private');
}

/** Saving overwrites the open scene (rather than creating a scene). */
export const canSaveInPlace = (currentUser) =>
  ['own', 'team'].includes(sceneSaveMode(currentUser));

/**
 * Why the user can't edit the open scene (#2196), or null when they can.
 * Except for 'acquiring', which passes in a moment, they are then in the
 * viewer, never in the editor (mustView). Follows sceneSaveMode: 'new',
 * 'own' and 'team' are editable, anything else is not.
 *
 * 'signed-out'    a saved scene, and nobody is signed in
 * 'other-scene'   someone else's scene
 * 'own-only'      the team lets members edit only the scenes they created
 * 'team-viewer'   the user is a viewer in the scene's team
 * 'team-inactive' the scene's team has no active plan
 * 'locked'        someone else is editing the team scene
 * 'acquiring'     this tab is still asking for the edit lock; getting it can
 *                 reload the scene, which would drop an edit made meanwhile
 *
 * Read it from the store (`viewOnly`, set by EditAccess), not from here.
 */
export function viewOnlyReason(currentUser) {
  // No author yet: the scene is still loading (its id is in the URL first).
  if (!STREET.utils.getAuthorId()) return null;
  const { sceneOrgId, editLock, lockExpectedFor, isInspectorEnabled } =
    useStore.getState();
  switch (sceneSaveMode(currentUser)) {
    case 'copy':
      if (!currentUser) return 'signed-out';
      return sceneOrgId && teamRoleOf(currentUser, sceneOrgId)
        ? 'own-only'
        : 'other-scene';
    case 'team-viewer':
      return 'team-viewer';
    case 'team-inactive':
      return 'team-inactive';
    case 'team-locked':
      if (editLock.status === 'other') return 'locked';
      // In the viewer nobody asks for the lock: opening the editor does.
      if (!isInspectorEnabled) return null;
      // This tab just created the scene, or moved its own into the team:
      // nobody else can be editing it, so the author keeps working.
      return lockExpectedFor === STREET.utils.getCurrentSceneId()
        ? null
        : 'acquiring';
    default:
      return null;
  }
}

/**
 * Does this reason keep the user out of the editor? Getting the edit lock
 * takes a moment, with the editor already open.
 */
export const mustView = (reason) => !!reason && reason !== 'acquiring';
