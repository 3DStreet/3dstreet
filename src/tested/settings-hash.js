/**
 * Deep links into Settings (src/shared/settings, docs/settings.md):
 *   #/modal/settings/account            Account (sign-in, plan, tokens)
 *   #/modal/settings/profile            Profile (public: @username, ...)
 *   #/modal/settings/team/<orgId>       a team's page
 * Older links still open the right place:
 *   #/modal/settings/billing            Account (the Stripe portal returns here)
 *   #/modal/settings/billing/<orgId>    the team's page
 *   #/modal/profile, anything unknown   Account
 * Used by the editor and the generator, by emails and by the Stripe portal's
 * return URL.
 */

const PREFIX = '#/modal/settings';

/** The Settings section a hash opens ({ id, orgId? }), or null. */
export function parseSettingsHash(hash = '') {
  if (hash === '#/modal/profile' || hash.startsWith('#/modal/profile?')) {
    return { id: 'account' };
  }
  if (hash !== PREFIX && !hash.startsWith(`${PREFIX}/`)) return null;
  const [id, orgId] = hash
    .slice(PREFIX.length + 1)
    .split(/[?&]/)[0]
    .split('/')
    .map(decodeURIComponent);
  if ((id === 'team' || id === 'billing') && orgId) {
    return { id: 'team', orgId };
  }
  if (id === 'profile') return { id: 'profile' };
  return { id: 'account' };
}

/** The hash of a Settings section. */
export function settingsHash(section = { id: 'account' }) {
  const { id = 'account', orgId } = section;
  if ((id === 'team' || id === 'billing') && orgId) {
    return `${PREFIX}/team/${encodeURIComponent(orgId)}`;
  }
  return `${PREFIX}/${id === 'profile' ? 'profile' : 'account'}`;
}
