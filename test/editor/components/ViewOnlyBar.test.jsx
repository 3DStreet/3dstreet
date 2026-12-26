/**
 * Who gets the editor and who the viewer (#2196), the store's `viewOnly` every
 * other control follows, and the bar on a scene a teammate is editing.
 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen
} from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useStore from '@/store';
import { ViewOnlyBar } from '@/editor/components/elements/ViewOnlyBar';

const auth = vi.hoisted(() => ({ currentUser: null, isLoading: false }));
vi.mock('@/editor/contexts', () => ({ useAuthContext: () => auth }));
const lock = vi.hoisted(() => ({
  startEditLock: vi.fn(),
  stopEditLock: vi.fn(),
  takeOverEditLock: vi.fn(async () => {})
}));
vi.mock('@/editor/lib/editLock', () => lock);

let scene;
const team = (role, extra) => ({
  uid: 'me',
  orgs: [{ orgId: 'org1', role, status: 'active', ...extra }]
});

const ui = () => (
  <IntlProvider locale="en">
    <ViewOnlyBar />
  </IntlProvider>
);
const mount = () => render(ui());
const inEditor = () => useStore.getState().isInspectorEnabled;
const bar = () => screen.queryByTestId('view-only-bar');
const button = (name) => screen.queryByRole('button', { name });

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
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ViewOnlyBar', () => {
  it('says nothing about your own scene', () => {
    scene.authorId = 'me';
    mount();
    expect(bar()).toBeNull();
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
  ])('shows the viewer, without the bar: %s', (reason, setUp) => {
    setUp();
    mount();
    expect(useStore.getState()).toMatchObject({
      viewOnly: reason,
      isInspectorEnabled: false
    });
    expect(bar()).toBeNull();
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

  it('names who is editing, and edits by itself when they are done', () => {
    auth.currentUser = team('member');
    useStore.setState({
      sceneOrgId: 'org1',
      editLock: { status: 'other', holderName: 'alex' }
    });
    mount();
    expect(lock.startEditLock).toHaveBeenCalledWith('s1', auth.currentUser);
    expect(bar().textContent).toContain('alex is editing this scene');
    expect(inEditor()).toBe(true);
    expect(button('Make a copy')).not.toBeNull();
    expect(button('Take over')).toBeNull();
    act(() => useStore.getState().setEditLock({ status: 'mine' }));
    expect(bar()).toBeNull();
    expect(useStore.getState().viewOnly).toBeNull();
    expect(globalThis.STREET.notify.successMessage).toHaveBeenCalled();
  });

  it('lets a manager take over', async () => {
    auth.currentUser = team('admin');
    useStore.setState({ sceneOrgId: 'org1', editLock: { status: 'other' } });
    mount();
    expect(bar().textContent).toContain('Someone is editing');
    await act(async () => fireEvent.click(button('Take over')));
    expect(lock.takeOverEditLock).toHaveBeenCalled();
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
