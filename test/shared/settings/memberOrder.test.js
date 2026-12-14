/**
 * The team member list's order (src/shared/settings/team/memberOrder.js):
 * it must not throw when members have no email or account name, as members
 * see others when the team doesn't show emails.
 */
import { describe, it, expect } from 'vitest';
import { sortMembers } from '@shared/settings/team/memberOrder';

const ROLES = ['owner', 'admin', 'member', 'viewer'];
const nameOf = (m) => m.displayName || m.email || m.username || null;

describe('sortMembers', () => {
  it('orders by role, then by the name shown', () => {
    const members = [
      { uid: 'c', role: 'member', username: '@cy' },
      { uid: 'a', role: 'owner', email: 'zed@example.edu' },
      { uid: 'b', role: 'member', displayName: 'Ana' }
    ];
    expect(sortMembers(members, ROLES, nameOf).map((m) => m.uid)).toEqual([
      'a',
      'c',
      'b'
    ]);
  });

  it('never throws on members with no email, name or username', () => {
    const members = [
      { uid: 'x', role: 'member', email: null, displayName: null },
      { uid: 'y', role: 'member', email: null, displayName: null },
      { uid: 'z', role: 'member' }
    ];
    expect(() => sortMembers(members, ROLES, nameOf)).not.toThrow();
    expect(sortMembers(members, ROLES, nameOf)).toHaveLength(3);
  });
});
