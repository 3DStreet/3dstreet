/**
 * Who sees the basics tutorial without asking for it: half of the devices
 * that never opened 3DStreet before. The other half are the control group, so
 * PostHog can tell whether it helps. Anyone can start any tutorial from the
 * Help menu.
 *
 * The group is picked once per device, on its first visit after this shipped,
 * and sent with every event as `tutorial_group`.
 */
const GROUP_KEY = '3dstreet.tutorialGroup';
const OFFERED_KEY = '3dstreet.tutorialOffered';
export const TUTORIAL_SHARE = 0.5;

const DAY_MS = 24 * 60 * 60 * 1000;

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Traces an earlier visit leaves: PostHog's own record, or a sign-in. */
function visitedBefore() {
  try {
    return Object.keys(localStorage).some(
      (key) => /^ph_.+_posthog$/.test(key) || key === 'token'
    );
  } catch {
    return true;
  }
}

/**
 * 'tutorial' | 'control' | 'returning'. Call once before PostHog starts,
 * which leaves the trace that marks a device as returning.
 */
export function assignTutorialGroup(random = Math.random) {
  const existing = read(GROUP_KEY);
  if (existing) return existing;
  const group = visitedBefore()
    ? 'returning'
    : random() < TUTORIAL_SHARE
      ? 'tutorial'
      : 'control';
  // Without storage it would come back on every visit.
  return write(GROUP_KEY, group) ? group : 'returning';
}

/** A new device whose tutorial moment hasn't come yet. */
export const isAwaitingOffer = () =>
  ['tutorial', 'control'].includes(read(GROUP_KEY)) && !read(OFFERED_KEY);

export const markOffered = () => write(OFFERED_KEY, '1');

/** A new device, but someone who has had an account for a while. */
export function isEstablishedAccount(firebaseUser, now = Date.now()) {
  const created = Date.parse(firebaseUser?.metadata?.creationTime);
  return Number.isFinite(created) && now - created > DAY_MS;
}
