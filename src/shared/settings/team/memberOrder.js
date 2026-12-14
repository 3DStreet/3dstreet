/**
 * The order of a team's member list: by role (`roles`, highest first), then
 * by the name shown (`nameOf`). A member's email and account name are
 * often missing (members see only @usernames unless the team shows emails,
 * docs/orgs.md), so the key never assumes them.
 */
export const sortMembers = (members, roles, nameOf) => {
  const key = (m) => String(nameOf(m) || m.uid || '');
  return members
    .slice()
    .sort(
      (a, b) =>
        roles.indexOf(a.role) - roles.indexOf(b.role) ||
        key(a).localeCompare(key(b))
    );
};
