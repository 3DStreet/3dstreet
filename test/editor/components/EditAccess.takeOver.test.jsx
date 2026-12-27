/**
 * Taking a scene over from the viewer, with the real lock, store and
 * EditAccess: the lock must survive the switch to the editor (#2196).
 */
import { act, cleanup, render } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { afterEach, expect, it, vi } from 'vitest';

const fire = vi.hoisted(() => ({
  updateDoc: vi.fn(async () => {}),
  lock: {
    uid: 'alex',
    name: 'alex',
    expiresAt: { toMillis: () => Date.now() + 60_000 }
  }
}));
vi.mock('firebase/firestore', async (original) => ({
  ...(await original()),
  doc: () => ({}),
  updateDoc: fire.updateDoc,
  onSnapshot: (_ref, next) => {
    next({ data: () => ({ editLock: fire.lock }) });
    return () => {};
  },
  runTransaction: async (_db, fn) =>
    fn({
      get: async () => ({
        exists: () => true,
        data: () => ({ editLock: fire.lock, revision: 0 })
      }),
      update: () => {}
    })
}));
vi.mock('@shared/utils/username', () => ({ publicNameOf: async () => 'me' }));
vi.mock('@/editor/lib/SceneUtils', () => ({
  createElementsForScenesFromJSON: vi.fn()
}));
const auth = vi.hoisted(() => ({
  isLoading: false,
  currentUser: {
    uid: 'me',
    orgs: [
      { orgId: 'org1', role: 'admin', status: 'active', memberEditScope: 'all' }
    ]
  }
}));
vi.mock('@/editor/contexts', () => ({ useAuthContext: () => auth }));

const { EditAccess } = await import('@/editor/components/elements/EditAccess');
const { takeOverEditLock } = await import('@/editor/lib/editLock');
const { default: useStore } = await import('@/store');

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('keeps the lock while the editor opens', async () => {
  vi.stubGlobal('AFRAME', { INSPECTOR: { open: vi.fn(), close: vi.fn() } });
  vi.stubGlobal('STREET', {
    notify: { successMessage: vi.fn(), warningMessage: vi.fn() },
    utils: { getCurrentSceneId: () => 's1', getAuthorId: () => 'other' }
  });
  useStore.setState({
    sceneId: 's1',
    authorId: 'other',
    sceneOrgId: 'org1',
    sceneRevision: 0,
    isInspectorEnabled: true,
    editLock: { status: 'none' }
  });
  render(
    <IntlProvider locale="en">
      <EditAccess />
    </IntlProvider>
  );
  // The editor asks for the lock, and learns that alex has it.
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(useStore.getState().viewOnly).toBe('locked');
  expect(useStore.getState().isInspectorEnabled).toBe(false);

  // Not in act(): React renders between the steps, as in the app.
  await takeOverEditLock('s1', auth.currentUser);
  await act(async () => {});

  expect(useStore.getState().isInspectorEnabled).toBe(true);
  expect(useStore.getState().editLock.status).toBe('mine');
  expect(useStore.getState().viewOnly).toBeNull();
  expect(fire.updateDoc).not.toHaveBeenCalled();
});
