/**
 * The view-only bar (#2196): why the open scene can't be edited, the next
 * step, and the store's `viewOnly` every other control follows.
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

const mount = () =>
  render(
    <IntlProvider locale="en">
      <ViewOnlyBar />
    </IntlProvider>
  );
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
  auth.currentUser = { uid: 'me', orgs: [] };
  auth.isLoading = false;
  useStore.setState({
    modal: null,
    viewOnly: null,
    isInspectorEnabled: true,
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

  it('offers a copy of someone else’s scene', () => {
    mount();
    expect(bar().textContent).toContain("this is someone else's scene");
    expect(useStore.getState().viewOnly).toBe('other-scene');
    fireEvent.click(button('Make a copy'));
    expect(useStore.getState()).toMatchObject({
      isSavingScene: true,
      doSaveAs: true,
      doPromptTitle: true
    });
  });

  it('signs in first when signed out', () => {
    auth.currentUser = null;
    mount();
    fireEvent.click(button('Make a copy'));
    expect(useStore.getState()).toMatchObject({
      modal: 'signin',
      saveAfterSignIn: true
    });
  });

  it('offers no copy where remixing is off', () => {
    useStore.setState({ sceneAllowRemix: false });
    mount();
    expect(button('Make a copy')).toBeNull();
    fireEvent.click(button('Open another scene'));
    expect(useStore.getState().modal).toBe('scenes');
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

  it('ends once the copy is made', () => {
    mount();
    act(() => {
      scene = { sceneId: 'copy', authorId: 'me' };
      useStore.setState(scene);
    });
    expect(bar()).toBeNull();
    expect(useStore.getState().viewOnly).toBeNull();
  });

  it('closes the location picker the scene offered while loading', () => {
    useStore.setState({ modal: 'geo' });
    mount();
    expect(useStore.getState().modal).toBeNull();
  });
});
