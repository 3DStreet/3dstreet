import { afterEach, describe, it, expect, beforeEach, vi } from 'vitest';

// Closing the tab releases the team scene's edit lock with a keepalive
// request (one the browser finishes after the page is gone), not only
// through the Firestore SDK, whose write rarely lands during unload.

const updateDoc = vi.fn(() => Promise.resolve());
let lockInDoc = null;
let snapshotListener = null;
const unsubscribe = vi.fn();
const emitLock = (editLock) => snapshotListener({ data: () => ({ editLock }) });
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...path) => ({ path: path.join('/') }),
  Timestamp: { fromMillis: (ms) => ({ toMillis: () => ms }) },
  updateDoc: (...a) => updateDoc(...a),
  onSnapshot: (_ref, next) => {
    snapshotListener = next;
    return unsubscribe;
  },
  runTransaction: async (_db, fn) =>
    fn({
      get: async () => ({
        exists: () => true,
        data: () => ({ editLock: lockInDoc, revision: 0 })
      }),
      update: vi.fn()
    })
}));

const getIdToken = vi.fn(() => Promise.resolve('id-token'));
vi.mock('@shared/services/firebase', () => ({
  auth: { currentUser: { getIdToken: () => getIdToken() } },
  currentAppCheckToken: () => Promise.resolve('app-check-token'),
  db: {},
  firebaseConfig: { projectId: 'demo-project' }
}));
let emulator = false;
vi.mock('@shared/utils/emulators', () => ({ isEmulatorMode: () => emulator }));
vi.mock('@shared/utils/username', () => ({
  publicNameOf: () => Promise.resolve('@ana')
}));
vi.mock('@shared/i18n/sharedMessages', () => ({
  formatSharedMessage: (key) => key
}));
vi.mock('@/editor/lib/SceneUtils', () => ({
  createElementsForScenesFromJSON: vi.fn()
}));

const state = {
  editLock: { status: 'none' },
  sceneRevision: 0,
  setIsInspectorEnabled: vi.fn(),
  setEditLock: (lock) => {
    state.editLock = lock;
  }
};
vi.mock('@/store', () => ({ default: { getState: () => state } }));

const {
  startEditLock,
  stopEditLock,
  sendReleaseOnClose,
  takeOverEditLock,
  watchEditLock
} = await import('@/editor/lib/editLock');

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('releasing the edit lock when the tab closes', () => {
  let fetchSpy;

  beforeEach(() => {
    stopEditLock();
    state.editLock = { status: 'none' };
    lockInDoc = null;
    emulator = false;
    updateDoc.mockClear();
    fetchSpy = vi.fn(() => Promise.resolve({ ok: true }));
    globalThis.fetch = fetchSpy;
  });

  it('sends a keepalive release with the cached tokens, and the SDK one too', async () => {
    startEditLock('scene-1', { uid: 'ana' });
    await flush();
    await flush();
    expect(state.editLock.status).toBe('mine');

    window.dispatchEvent(new Event('pagehide'));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe(
      'https://firestore.googleapis.com/v1/projects/demo-project/databases/(default)/documents/scenes/scene-1?updateMask.fieldPaths=editLock'
    );
    expect(init).toMatchObject({
      method: 'PATCH',
      keepalive: true,
      headers: {
        Authorization: 'Bearer id-token',
        'X-Firebase-AppCheck': 'app-check-token'
      }
    });
    expect(JSON.parse(init.body)).toEqual({
      fields: { editLock: { nullValue: null } }
    });
    // The SDK release still runs as before.
    expect(updateDoc).toHaveBeenCalledWith(
      { path: 'scenes/scene-1' },
      { editLock: null }
    );
    expect(state.editLock.status).toBe('none');
  });

  it('sends nothing for a lock someone else holds', async () => {
    lockInDoc = {
      uid: 'ben',
      name: '@ben',
      expiresAt: { toMillis: () => Date.now() + 60_000 }
    };
    startEditLock('scene-1', { uid: 'ana' });
    await flush();
    await flush();
    expect(state.editLock.status).toBe('other');

    window.dispatchEvent(new Event('pagehide'));

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it('needs a cached ID token, and never runs against the emulators', async () => {
    expect(sendReleaseOnClose('scene-1', null)).toBe(false);
    emulator = true;
    startEditLock('scene-2', { uid: 'ana' });
    await flush();
    await flush();
    window.dispatchEvent(new Event('pagehide'));
    expect(fetchSpy).not.toHaveBeenCalled();
    // The SDK release (which the emulators do get) still runs.
    expect(updateDoc).toHaveBeenCalledTimes(1);
  });

  it('re-acquires the lock when restored from bfcache (persisted pagehide/pageshow)', async () => {
    startEditLock('scene-bf', { uid: 'ana' });
    await flush();
    await flush();
    expect(state.editLock.status).toBe('mine');

    const hide = new Event('pagehide');
    Object.defineProperty(hide, 'persisted', { value: true });
    window.dispatchEvent(hide);
    expect(state.editLock.status).toBe('none');

    const show = new Event('pageshow');
    Object.defineProperty(show, 'persisted', { value: true });
    window.dispatchEvent(show);
    await flush();
    await flush();
    expect(state.editLock.status).toBe('mine');
  });

  it('caches close credentials after takeOverEditLock so immediate tab close releases it', async () => {
    lockInDoc = {
      uid: 'ben',
      name: '@ben',
      expiresAt: { toMillis: () => Date.now() + 60_000 }
    };
    startEditLock('scene-takeover', { uid: 'ana' });
    await flush();
    await flush();
    expect(state.editLock.status).toBe('other');

    // Sent to the viewer, which waits for the lock and can take it over.
    watchEditLock('scene-takeover');
    await takeOverEditLock('scene-takeover', { uid: 'ana' });
    expect(state.setIsInspectorEnabled).toHaveBeenCalledWith(true);
    await flush();
    expect(state.editLock.status).toBe('mine');

    window.dispatchEvent(new Event('pagehide'));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});

describe('waiting for a lock in the viewer', () => {
  const held = (ms, name = '@ben', uid = 'ben') => ({
    uid,
    name,
    expiresAt: { toMillis: () => ms }
  });

  beforeEach(() => {
    vi.useFakeTimers();
    stopEditLock();
    state.editLock = { status: 'other', holderUid: 'ben', holderName: '@ben' };
    updateDoc.mockClear();
    unsubscribe.mockClear();
    watchEditLock('scene-w');
  });
  afterEach(() => {
    stopEditLock();
    vi.useRealTimers();
  });

  it('says when it is released, without taking it', () => {
    emitLock(held(Date.now() + 60_000));
    expect(state.editLock.status).toBe('other');
    emitLock(null);
    expect(state.editLock).toMatchObject({ status: 'none', freed: true });
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it('notices a lock that expires, which changes nothing in the doc', () => {
    emitLock(held(Date.now() + 15_000));
    vi.advanceTimersByTime(10_000);
    expect(state.editLock.status).toBe('other');
    vi.advanceTimersByTime(10_000);
    expect(state.editLock).toMatchObject({ status: 'none', freed: true });
  });

  it('follows the lock to the next holder', () => {
    emitLock(held(Date.now() + 60_000, '@cat', 'cat'));
    expect(state.editLock).toMatchObject({
      status: 'other',
      holderUid: 'cat',
      holderName: '@cat'
    });
  });

  it('is not freed when the user leaves the scene', () => {
    emitLock(held(Date.now() + 60_000));
    stopEditLock();
    expect(state.editLock.status).toBe('none');
    expect(state.editLock.freed).toBeFalsy();
  });
});
