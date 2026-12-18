import { describe, it, expect } from 'vitest';
import { generationLibraryOrgId } from '@shared/utils/generationLibrary.js';

const org = (orgId, role = 'member', status = 'active') => ({
  orgId,
  role,
  status
});

describe('generationLibraryOrgId', () => {
  it('is null for Personal, signed out, or a team the user is not in', () => {
    expect(generationLibraryOrgId(null)).toBe(null);
    expect(
      generationLibraryOrgId({ orgs: [org('a')], activeOrgId: null })
    ).toBe(null);
    expect(generationLibraryOrgId({ orgs: [], activeOrgId: 'a' })).toBe(null);
  });

  it('is the active team where the user holds a seat', () => {
    for (const role of ['owner', 'admin', 'member']) {
      expect(
        generationLibraryOrgId({ orgs: [org('a', role)], activeOrgId: 'a' })
      ).toBe('a');
    }
  });

  it('is null for a viewer and for an inactive team', () => {
    expect(
      generationLibraryOrgId({ orgs: [org('a', 'viewer')], activeOrgId: 'a' })
    ).toBe(null);
    expect(
      generationLibraryOrgId({
        orgs: [org('a', 'owner', 'inactive')],
        activeOrgId: 'a'
      })
    ).toBe(null);
  });

  it("prefers the open scene's team, if the user holds a seat there", () => {
    const orgs = [org('a'), org('b'), org('c', 'viewer')];
    expect(generationLibraryOrgId({ orgs, activeOrgId: 'a' }, 'b')).toBe('b');
    expect(generationLibraryOrgId({ orgs, activeOrgId: null }, 'b')).toBe('b');
    expect(generationLibraryOrgId({ orgs, activeOrgId: 'a' }, 'c')).toBe('a');
  });
});
