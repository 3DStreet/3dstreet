/**
 * store.saveNewScene: the automatic first save of a new scene happens only
 * for a signed-in user, and never opens sign-in for anyone else.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  currentUser: null,
  authStateReady: vi.fn(async () => {})
}));
vi.mock('@shared/services/firebase', () => ({ auth, db: {}, functions: {} }));

const { default: useStore } = await import('@/store');

describe('store.saveNewScene', () => {
  let sceneId;
  beforeEach(() => {
    vi.useFakeTimers();
    sceneId = '';
    auth.currentUser = null;
    auth.authStateReady = vi.fn(async () => {});
    globalThis.STREET = { utils: { getCurrentSceneId: () => sceneId } };
    useStore.setState({
      isSavingScene: false,
      doSaveAs: false,
      modal: null,
      newSceneUnsaved: false
    });
  });
  afterEach(() => vi.useRealTimers());

  const run = async () => {
    const saved = useStore.getState().saveNewScene();
    await vi.runAllTimersAsync();
    await saved;
  };

  it('saves at once for a signed-in user', () => {
    auth.currentUser = { uid: 'u1' };
    useStore.getState().saveNewScene();
    expect(useStore.getState()).toMatchObject({
      isSavingScene: true,
      doSaveAs: true
    });
  });

  it('neither saves nor opens sign-in when signed out', async () => {
    await run();
    expect(useStore.getState()).toMatchObject({
      isSavingScene: false,
      modal: null,
      // Any later sign-in saves it.
      newSceneUnsaved: true
    });
  });

  it('waits for a session that is still being restored', async () => {
    auth.authStateReady = vi.fn(async () => {
      auth.currentUser = { uid: 'u1' };
    });
    await run();
    expect(useStore.getState().isSavingScene).toBe(true);
  });

  it('drops the save when another scene opened meanwhile', async () => {
    auth.authStateReady = vi.fn(async () => {
      auth.currentUser = { uid: 'u1' };
      sceneId = 'other';
    });
    await run();
    expect(useStore.getState().isSavingScene).toBe(false);
  });
});
