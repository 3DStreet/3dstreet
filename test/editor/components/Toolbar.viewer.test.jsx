/** The viewer's header and its one next step, top right (#2196). */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen
} from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ currentUser: null, isLoading: false }));
vi.mock('@/editor/contexts', () => ({ useAuthContext: () => auth }));
const lock = vi.hoisted(() => ({ takeOverEditLock: vi.fn(async () => {}) }));
vi.mock('@/editor/lib/editLock', () => lock);
const copy = vi.hoisted(() => ({ makeSceneCopy: vi.fn(), endPlay: vi.fn() }));
vi.mock('@/editor/lib/copyScene', () => copy);
vi.mock('@/editor/api/user', () => ({ getUserProfile: async () => null }));
vi.mock('@shared/utils/username', () => ({
  getUserProfile: async () => null,
  publicNameOf: async () => null
}));
vi.mock('@/editor/components/scenegraph/SceneHeader', () => ({
  default: ({ note }) => <div>{note}</div>
}));
vi.mock('@/editor/components/elements/AccountButton', () => ({
  AccountButton: () => null
}));
vi.mock('@/editor/components/elements/ViewerSnapshot', () => ({
  ViewerSnapshot: () => null
}));

const { default: Toolbar } =
  await import('@/editor/components/scenegraph/Toolbar');
const { default: useStore } = await import('@/store');

const button = (name) => screen.queryByRole('button', { name });
const open = (state = {}) => {
  useStore.setState({
    isInspectorEnabled: false,
    sceneId: 's1',
    authorId: 'other',
    sceneOrgId: null,
    sceneAllowRemix: true,
    editLock: { status: 'none' },
    ...state
  });
  render(
    <IntlProvider locale="en">
      <Toolbar />
    </IntlProvider>
  );
};
const locked = (role) => {
  auth.currentUser = {
    uid: 'me',
    orgs: [{ orgId: 'org1', role, status: 'active', memberEditScope: 'all' }]
  };
  open({
    sceneOrgId: 'org1',
    editLock: { status: 'other', holderName: 'alex' }
  });
};

beforeEach(() => {
  vi.stubGlobal('AFRAME', {
    scenes: [],
    INSPECTOR: { open: vi.fn(), close: vi.fn() }
  });
  vi.stubGlobal('STREET', {
    notify: { errorMessage: vi.fn() },
    utils: {
      getCurrentSceneId: () => useStore.getState().sceneId,
      getAuthorId: () => useStore.getState().authorId
    }
  });
  auth.currentUser = { uid: 'me', orgs: [] };
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('viewer top bar', () => {
  it('offers Edit on your own scene', () => {
    open({ authorId: 'me' });
    fireEvent.click(button('Edit'));
    expect(useStore.getState().isInspectorEnabled).toBe(true);
  });

  it('offers a copy of someone else’s scene, or says copies are off', () => {
    open();
    expect(button('Edit')).toBeNull();
    fireEvent.click(button('Make a copy'));
    expect(copy.makeSceneCopy).toHaveBeenCalled();
    act(() => useStore.setState({ sceneAllowRemix: false }));
    expect(button('Make a copy')).toBeNull();
    expect(screen.getByTestId('viewer-view-only-reason').textContent).toContain(
      'The author has turned off copies.'
    );
  });

  it('keeps Edit off while a teammate edits, and on once they are done', () => {
    locked('member');
    expect(button('Edit').disabled).toBe(true);
    expect(button('Take over')).toBeNull();
    expect(screen.getByTestId('viewer-view-only-reason').textContent).toContain(
      'alex is editing'
    );
    act(() => useStore.setState({ editLock: { status: 'none', freed: true } }));
    expect(button('Edit').disabled).toBe(false);
  });

  it('lets a manager take over', async () => {
    locked('admin');
    await act(async () => fireEvent.click(button('Take over')));
    expect(lock.takeOverEditLock).toHaveBeenCalledWith('s1', auth.currentUser);
  });
});
