/**
 * Which tab the Open dialog starts on: the one the user last picked there,
 * until they switch teams (the active team's scenes come first again then,
 * docs/settings.md). Kept per browser, for one account at a time.
 */
const STORAGE_KEY = '3dstreet.scenesTab';

// Holds the choice for this page when localStorage is unavailable.
let remembered = null;

const userTeams = (user) => user?.orgs || [];

/** The active team's id, or null under Personal. */
export const activeTeamIdOf = (user) =>
  userTeams(user).some((org) => org.orgId === user.activeOrgId)
    ? user.activeOrgId
    : null;

export const teamTab = (orgId) => `team:${orgId}`;

export function rememberScenesTab(user, tab) {
  if (!user?.uid) return;
  remembered = { uid: user.uid, activeTeamId: activeTeamIdOf(user), tab };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(remembered));
  } catch {
    // Storage blocked or full: remembered until the page reloads.
  }
}

function readRemembered() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || remembered;
  } catch {
    return remembered;
  }
}

export function startingScenesTab(user) {
  const activeTeamId = activeTeamIdOf(user);
  const last = readRemembered();
  if (
    user?.uid &&
    last?.uid === user.uid &&
    last.activeTeamId === activeTeamId &&
    (last.tab === 'owner' ||
      last.tab === 'community' ||
      // Not a team they have since left.
      userTeams(user).some((org) => teamTab(org.orgId) === last.tab))
  ) {
    return last.tab;
  }
  return activeTeamId ? teamTab(activeTeamId) : 'owner';
}
