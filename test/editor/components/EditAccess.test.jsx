/**
 * Who gets the editor and who the viewer (#2196), the store's `viewOnly`, and
 * waiting for a teammate who is editing.
 */
import { act, cleanup, render } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useStore from '@/store';
import { EditAccess } from '@/editor/components/elements/EditAccess';

const auth = vi.hoisted(() => ({ currentUser: null, isLoading: false }));
vi.mock('@/editor/contexts', () => ({ useAuthContext: () => auth }));
const lock = vi.hoisted(() => ({
  startEditLock: vi.fn(),
  stopEditLock: vi.fn(),
  watchEditLock: vi.fn()
}));
vi.mock('@/editor/lib/editLock', () => lock);

let scene;
const team = (role, extra) => ({
  uid: 'me',
  orgs: [{ orgId: 'org1', role, status: 'active', ...extra }]
});

const ui = () => (
  <IntlProvider locale="en">
    <EditAccess />
  </IntlProvider>
);
const mount = () => render(ui());
const inEditor = () => useStore.getState().isInspectorEnabled;

beforeEach(() => {
  scene = { sceneId: 's1', authorId: 'other' };
  vi.stubGlobal('STREET', {
    utils: {
      getCurrentSceneId: () => scene.sceneId,
      getAuthorId: () => scene.authorId
    },
    notify: { successMessage: vi.fn(), warningMessage: vi.fn() }
  });
  vi.stubGlobal('AFRAME', { INSPECTOR: { open: vi.fn(), close: vi.fn() } });
  auth.currentUser = { uid: 'me', orgs: [] };
  auth.isLoading = false;
  useStore.setState({
    modal: null,
    viewOnly: null,
    isInspectorEnabled: true,
    isEmbed: false,
    isLoadingScene: false,
    isSavingScene: false,
    sceneOrgId: null,
    sceneAllowRemix: true,
    sceneVisibility: 'public',
    lockExpectedFor: null,
    editLock: { status: 'none', holderName: null }
  });
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('EditAccess', () => {
  it('leaves your own scene in the editor', () => {
    scene.authorId = 'me';
    mount();
    expect(inEditor()).toBe(true);
    expect(useStore.getState().viewOnly).toBeNull();
  });

  it.each([
    ['other-scene', () => {}],
    ['signed-out', () => (auth.currentUser = null)],
    [
      'team-viewer',
      () => {
        auth.currentUser = team('viewer');
        useStore.setState({ sceneOrgId: 'org1' });
      }
    ],
    [
      'team-inactive',
      () => {
        auth.currentUser = team('member', { status: 'inactive' });
        useStore.setState({ sceneOrgId: 'org1' });
      }
    ]
  ])('shows the viewer: %s', (reason, setUp) => {
    setUp();
    mount();
    expect(useStore.getState()).toMatchObject({
      viewOnly: reason,
      isInspectorEnabled: false
    });
  });

  it('opens the editor once the copy is made', () => {
    mount();
    expect(inEditor()).toBe(false);
    act(() => {
      scene = { sceneId: 'copy', authorId: 'me' };
      useStore.setState(scene);
    });
    expect(inEditor()).toBe(true);
    expect(useStore.getState().viewOnly).toBeNull();
  });

  it('opens the editor when the visitor signs in as the author', () => {
    auth.currentUser = null;
    const { rerender } = mount();
    expect(inEditor()).toBe(false);
    auth.currentUser = { uid: 'other', orgs: [] };
    rerender(ui());
    expect(inEditor()).toBe(true);
  });

  it('waits for the next scene to finish loading', () => {
    mount();
    act(() => {
      scene = { sceneId: null, authorId: null };
      useStore.setState({ ...scene, isLoadingScene: true });
    });
    expect(inEditor()).toBe(false);
    act(() => {
      scene = { sceneId: 's2', authorId: 'third' };
      useStore.setState({ ...scene, isLoadingScene: false });
    });
    expect(inEditor()).toBe(false);
  });

  it('leaves an author who chose the viewer there', () => {
    scene.authorId = 'me';
    useStore.setState({ isInspectorEnabled: false });
    mount();
    expect(inEditor()).toBe(false);
  });

  it('never opens the editor in an embed', () => {
    useStore.setState({ isEmbed: true });
    mount();
    act(() => {
      scene = { sceneId: 's1', authorId: 'me' };
      useStore.setState(scene);
    });
    expect(inEditor()).toBe(false);
  });

  it('waits for auth before deciding', () => {
    auth.isLoading = true;
    mount();
    expect(useStore.getState().viewOnly).toBeNull();
  });

  const lockedTeamScene = (role = 'member') => {
    auth.currentUser = team(role);
    useStore.setState({
      sceneOrgId: 'org1',
      editLock: { status: 'other', holderName: 'alex' }
    });
  };

  it('holds the lock while a team scene is open in the editor', () => {
    lockedTeamScene();
    useStore.setState({ editLock: { status: 'none' } });
    mount();
    expect(lock.startEditLock).toHaveBeenCalledWith('s1', auth.currentUser);
    expect(useStore.getState().viewOnly).toBe('acquiring');
    // Getting it takes a moment: the editor stays open.
    expect(inEditor()).toBe(true);
    act(() => useStore.getState().setEditLock({ status: 'mine' }));
    expect(useStore.getState().viewOnly).toBeNull();
    expect(inEditor()).toBe(true);
  });

  it('waits in the viewer while a teammate edits, and leaves opening the editor to the user', () => {
    lockedTeamScene();
    mount();
    expect(inEditor()).toBe(false);
    expect(useStore.getState().viewOnly).toBe('locked');
    expect(lock.watchEditLock).toHaveBeenCalledWith('s1');
    act(() => useStore.getState().setEditLock({ status: 'none', freed: true }));
    expect(useStore.getState().viewOnly).toBeNull();
    expect(inEditor()).toBe(false);
    expect(globalThis.STREET.notify.successMessage).toHaveBeenCalledWith(
      'You can edit this scene now.'
    );
    lock.startEditLock.mockClear();
    act(() => useStore.getState().setIsInspectorEnabled(true));
    expect(lock.startEditLock).toHaveBeenCalledWith('s1', auth.currentUser);
    expect(inEditor()).toBe(true);
  });

  it('sends the user to the viewer when someone takes the scene over', () => {
    lockedTeamScene();
    useStore.setState({ editLock: { status: 'mine' } });
    mount();
    expect(inEditor()).toBe(true);
    act(() =>
      useStore.getState().setEditLock({ status: 'other', holderName: 'alex' })
    );
    expect(inEditor()).toBe(false);
    expect(globalThis.STREET.notify.warningMessage).toHaveBeenCalledWith(
      expect.stringContaining('alex took over')
    );
  });

  it('opens the editor on a scene of their own opened while waiting', () => {
    lockedTeamScene();
    mount();
    act(() => {
      scene = { sceneId: 'mine', authorId: 'me' };
      useStore.setState({
        ...scene,
        sceneOrgId: null,
        editLock: { status: 'none' }
      });
    });
    expect(inEditor()).toBe(true);
  });

  it('is set again when one view-only scene replaces another', () => {
    mount();
    act(() => {
      useStore.getState().newScene();
      scene = { sceneId: 's2', authorId: 'third' };
      useStore.setState(scene);
    });
    expect(useStore.getState().viewOnly).toBe('other-scene');
  });

  it('closes the location picker the scene offered while loading', () => {
    useStore.setState({ modal: 'geo' });
    mount();
    expect(useStore.getState().modal).toBeNull();
  });
});
