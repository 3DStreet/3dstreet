/**
 * Email-link sign-in (#2193): noticing that this page was opened from a
 * sign-in email. Imported FIRST by every app's entry file, before anything
 * that reports the page's URL (Sentry, PostHog) or reads its hash: the link
 * holds a sign-in code, so it is taken out of the address bar at once, and the
 * hash the user started from (e.g. an #invite= link) is put back.
 *
 * Keep this file free of imports. Design: docs/email-link-sign-in.md.
 */

/** Ours, on the page Firebase sends the user back to. */
const MARKER_PARAM = 'emailSignIn';
const HASH_PARAM = 'emailSignInHash';
/** Added by Firebase. */
const FIREBASE_PARAMS = ['apiKey', 'oobCode', 'mode', 'lang', 'tenantId'];
/** A hash can hold a whole street as JSON, too long to send through an email. */
const MAX_HASH_LENGTH = 500;

const PENDING_KEY = '3dstreet.emailSignInPending';
const PENDING_MAX_AGE_MS = 60 * 60 * 1000;

/** On only where the build sets EMAIL_LINK_SIGN_IN=true (config/.env.*). */
export const isEmailLinkEnabled = () =>
  process.env.EMAIL_LINK_SIGN_IN === 'true';

/** The page's own URL, without anything a sign-in link added to it. */
function stripLinkParams(href) {
  const url = new URL(href);
  if (!url.searchParams.has(MARKER_PARAM)) return url;
  const hash = url.searchParams.get(HASH_PARAM);
  [MARKER_PARAM, HASH_PARAM, ...FIREBASE_PARAMS].forEach((param) =>
    url.searchParams.delete(param)
  );
  if (hash) url.hash = hash;
  return url;
}

/** Where the emailed link should bring the user: the page they are on now. */
export function emailLinkReturnUrl(href = window.location.href) {
  const url = stripLinkParams(href);
  // In the query, as a redirect may drop or misplace the hash.
  if (url.hash.length > 1 && url.hash.length <= MAX_HASH_LENGTH) {
    url.searchParams.set(HASH_PARAM, url.hash);
  }
  url.hash = '';
  url.searchParams.set(MARKER_PARAM, '1');
  return url.href;
}

let landedLink = null;

/** Keeps the sign-in link this page was opened from, and cleans the URL. */
export function captureEmailLink() {
  landedLink = null;
  if (!isEmailLinkEnabled()) return;
  const { href } = window.location;
  const params = new URL(href).searchParams;
  if (!params.has(MARKER_PARAM)) return;
  if (params.get('mode') === 'signIn' && params.get('oobCode')) {
    landedLink = href;
  }
  window.history.replaceState(
    window.history.state,
    '',
    stripLinkParams(href).href
  );
}

/** The sign-in link this page was opened from, or null. */
export const getLandedEmailLink = () => landedLink;

export const clearLandedEmailLink = () => {
  landedLink = null;
};

/**
 * The address a link was sent to, which Firebase needs to finish sign-in.
 * Kept only until then, and never used after an hour: shared machines must not
 * collect people's addresses.
 */
export function setPendingEmail(email) {
  try {
    localStorage.setItem(
      PENDING_KEY,
      JSON.stringify({ email, sentAt: Date.now() })
    );
  } catch {
    // storage unavailable: the link asks for the address again
  }
}

export function clearPendingEmail() {
  try {
    localStorage.removeItem(PENDING_KEY);
  } catch {
    // storage unavailable: nothing was stored
  }
}

/** @returns {string|null} */
export function getPendingEmail() {
  try {
    const stored = localStorage.getItem(PENDING_KEY);
    if (!stored) return null;
    const { email, sentAt } = JSON.parse(stored);
    if (email && Date.now() - sentAt < PENDING_MAX_AGE_MS) return email;
  } catch {
    // unreadable: dropped below
  }
  clearPendingEmail();
  return null;
}

captureEmailLink();
// Drops an address that was never used and is now too old.
getPendingEmail();
