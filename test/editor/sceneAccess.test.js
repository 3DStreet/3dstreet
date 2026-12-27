/**
 * sceneSaveMode (#1267, src/editor/lib/sceneAccess.js): how the signed-in
 * user can save the open scene — personal scenes by authorship, team scenes
 * by team role and the edit lock.
 */
import { beforeEach, describe, it, expect } from 'vitest';
import useStore from '@/store';
import {
  canCopyScene,
  canSaveInPlace,
  sceneSaveMode,
  viewOnlyReason
} from '@/editor/lib/sceneAccess';

const user = (orgs = []) => ({ uid: 'me', orgs });
const team = (role, memberEditScope) => [
  { orgId: 'org1', role, status: 'active', memberEditScope }
];

function openScene({
  sceneId = 'scene-1',
  authorId = 'me',
  orgId = null,
  lock = 'none'
} = {}) {
  globalThis.STREET = {
    ...(globalThis.STREET || {}),
    utils: { getCurrentSceneId: () => sceneId, getAuthorId: () => authorId }
  };
  useStore.setState({ sceneOrgId: orgId, editLock: { status: lock } });
}

describe('sceneSaveMode', () => {
  beforeEach(() => openScene());

  it('is new before the first save', () => {
    openScene({ sceneId: '' });
    expect(sceneSaveMode(user())).toBe('new');
  });

  it('saves your own personal scene in place, someone else’s as a copy', () => {
    expect(sceneSaveMode(user())).toBe('own');
    openScene({ authorId: 'other' });
    expect(sceneSaveMode(user())).toBe('copy');
  });

  it('saves a team scene in place only while holding the lock', () => {
    openScene({ authorId: 'other', orgId: 'org1', lock: 'mine' });
    expect(sceneSaveMode(user(team('member')))).toBe('team');
    expect(canSaveInPlace(user(team('member')))).toBe(true);
    for (const lock of ['other', 'acquiring', 'none']) {
      openScene({ authorId: 'other', orgId: 'org1', lock });
      expect(sceneSaveMode(user(team('admin')))).toBe('team-locked');
    }
  });

  it('never saves a team scene for its viewers', () => {
    openScene({ orgId: 'org1', lock: 'mine' });
    expect(sceneSaveMode(user(team('viewer')))).toBe('team-viewer');
    expect(canSaveInPlace(user(team('viewer')))).toBe(false);
  });

  it('saves nothing in an inactive team, even for its owner', () => {
    openScene({ orgId: 'org1', lock: 'mine' });
    const inactive = [{ ...team('owner')[0], status: 'inactive' }];
    expect(sceneSaveMode(user(inactive))).toBe('team-inactive');
    expect(canSaveInPlace(user(inactive))).toBe(false);
  });

  it('treats a team scene of a team you are not in as someone else’s, even as its author', () => {
    openScene({ authorId: 'me', orgId: 'org1', lock: 'mine' });
    expect(sceneSaveMode(user())).toBe('copy');
  });

  it('copies another member’s scene when the team lets members edit only their own', () => {
    openScene({ authorId: 'other', orgId: 'org1', lock: 'none' });
    expect(sceneSaveMode(user(team('member', 'own')))).toBe('copy');
    expect(canSaveInPlace(user(team('member', 'own')))).toBe(false);
    // Owners and admins still edit it; a member edits their own.
    expect(sceneSaveMode(user(team('admin', 'own')))).toBe('team-locked');
    openScene({ authorId: 'me', orgId: 'org1', lock: 'mine' });
    expect(sceneSaveMode(user(team('member', 'own')))).toBe('team');
  });
});

describe('canCopyScene (#2196)', () => {
  const sharing = (sceneAllowRemix, sceneVisibility = 'public') =>
    useStore.setState({ sceneAllowRemix, sceneVisibility });
  beforeEach(() => {
    openScene();
    sharing(true);
  });

  it('copies your own scenes and team scenes you edit, remixing aside', () => {
    sharing(false);
    expect(canCopyScene(user())).toBe(true);
    openScene({ authorId: 'other', orgId: 'org1', lock: 'other' });
    expect(canCopyScene(user(team('member')))).toBe(true);
  });

  it("copies someone else's scene only while remixing is on", () => {
    openScene({ authorId: 'other' });
    expect(canCopyScene(user())).toBe(true);
    expect(canCopyScene(null)).toBe(true);
    sharing(false);
    expect(canCopyScene(user())).toBe(false);
  });

  it('never copies a team-only scene for a viewer, nor out of an inactive team', () => {
    openScene({ authorId: 'other', orgId: 'org1' });
    expect(canCopyScene(user(team('viewer')))).toBe(true);
    sharing(true, 'private');
    expect(canCopyScene(user(team('viewer')))).toBe(false);
    sharing(true, 'public');
    const inactive = [{ ...team('owner')[0], status: 'inactive' }];
    expect(canCopyScene(user(inactive))).toBe(false);
  });
});

describe('viewOnlyReason (#2196)', () => {
  beforeEach(() => {
    openScene();
    useStore.setState({ lockExpectedFor: null, isInspectorEnabled: true });
  });

  it('is null for a new scene, your own, and a team scene you hold the lock of', () => {
    openScene({ sceneId: '', authorId: '' });
    expect(viewOnlyReason(null)).toBeNull();
    openScene();
    expect(viewOnlyReason(user())).toBeNull();
    openScene({ authorId: 'other', orgId: 'org1', lock: 'mine' });
    expect(viewOnlyReason(user(team('member')))).toBeNull();
  });

  it('is null while the scene loads, when only its id is known', () => {
    openScene({ authorId: '' });
    expect(viewOnlyReason(user())).toBeNull();
  });

  it('names each way a scene can’t be edited', () => {
    openScene({ authorId: 'other' });
    expect(viewOnlyReason(null)).toBe('signed-out');
    expect(viewOnlyReason(user())).toBe('other-scene');
    openScene({ authorId: 'other', orgId: 'org1' });
    expect(viewOnlyReason(user())).toBe('other-scene');
    expect(viewOnlyReason(user(team('viewer')))).toBe('team-viewer');
    expect(viewOnlyReason(user(team('member', 'own')))).toBe('own-only');
    expect(
      viewOnlyReason(user([{ ...team('owner')[0], status: 'inactive' }]))
    ).toBe('team-inactive');
    openScene({ authorId: 'other', orgId: 'org1', lock: 'other' });
    expect(viewOnlyReason(user(team('member')))).toBe('locked');
  });

  it('waits for the lock, except on a scene this tab just put in the team', () => {
    openScene({ orgId: 'org1', lock: 'acquiring' });
    expect(viewOnlyReason(user(team('member')))).toBe('acquiring');
    useStore.setState({ lockExpectedFor: 'scene-1' });
    expect(viewOnlyReason(user(team('member')))).toBeNull();
    // Someone else has it after all.
    openScene({ orgId: 'org1', lock: 'other' });
    expect(viewOnlyReason(user(team('member')))).toBe('locked');
  });

  it('needs no lock in the viewer, unless a teammate has it', () => {
    useStore.setState({ isInspectorEnabled: false });
    openScene({ orgId: 'org1', lock: 'none' });
    expect(viewOnlyReason(user(team('member')))).toBeNull();
    openScene({ orgId: 'org1', lock: 'other' });
    expect(viewOnlyReason(user(team('member')))).toBe('locked');
  });

  it('stops expecting the lock once it is known who has it', () => {
    useStore.getState().setSceneTeam({ orgId: 'org1', lockExpectedFor: 's' });
    useStore.getState().setEditLock({ status: 'acquiring' });
    expect(useStore.getState().lockExpectedFor).toBe('s');
    useStore.getState().setEditLock({ status: 'mine' });
    expect(useStore.getState().lockExpectedFor).toBeNull();
  });
});
