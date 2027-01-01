import { beforeEach, describe, expect, it } from 'vitest';
import {
  rememberScenesTab,
  startingScenesTab
} from '../../../src/editor/lib/scenesTab.js';

const user = (over = {}) => ({
  uid: 'u1',
  activeOrgId: 'a',
  orgs: [{ orgId: 'a' }, { orgId: 'b' }],
  ...over
});

describe('the Open dialog’s starting tab', () => {
  beforeEach(() => localStorage.clear());

  it('is the active team, or My scenes under Personal or signed out', () => {
    expect(startingScenesTab(user({ uid: 'new' }))).toBe('team:a');
    expect(startingScenesTab(user({ uid: 'new', activeOrgId: null }))).toBe(
      'owner'
    );
    expect(startingScenesTab(null)).toBe('owner');
  });

  it('is the tab picked last', () => {
    for (const tab of ['team:b', 'owner', 'community']) {
      rememberScenesTab(user(), tab);
      expect(startingScenesTab(user())).toBe(tab);
    }
  });

  it('goes back to the active team after switching teams', () => {
    rememberScenesTab(user(), 'owner');
    expect(startingScenesTab(user({ activeOrgId: 'b' }))).toBe('team:b');
  });

  it('ignores a team the user left, and another account’s choice', () => {
    rememberScenesTab(user(), 'team:b');
    expect(startingScenesTab(user({ orgs: [{ orgId: 'a' }] }))).toBe('team:a');
    expect(startingScenesTab(user({ uid: 'u2' }))).toBe('team:a');
  });
});
