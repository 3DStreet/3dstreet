/** The end of a tutorial: keep the scene first, then share it. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { IntlProvider } from 'react-intl';

vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));
vi.mock('@sentry/react', () => ({ setTag: vi.fn() }));
vi.mock('@shared/services/firebase', () => ({ auth: {} }));
vi.mock('@/editor/contexts', () => ({ useAuthContext: () => ({}) }));
const state = vi.hoisted(() => ({ current: {} }));
vi.mock('@/store', () => ({
  default: {
    getState: () => state.current,
    setState: (changes) => Object.assign(state.current, changes)
  }
}));

import { Finish } from '@/editor/components/elements/TutorialStrip/TutorialStrip.component.jsx';
import { saveNeeded } from '@/editor/components/elements/TutorialStrip/sceneState.js';

const show = (needed) =>
  render(
    <IntlProvider locale="en" onError={() => {}}>
      <Finish
        tutorial="basics"
        needed={needed}
        onNext={() => {}}
        onClose={() => {}}
      />
    </IntlProvider>
  );
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));

let scene;
beforeEach(() => {
  scene = { id: null, author: null };
  globalThis.STREET = {
    utils: {
      getCurrentSceneId: () => scene.id,
      getAuthorId: () => scene.author
    }
  };
  state.current = {
    modal: 'screenshot',
    previousModal: null,
    editLock: {},
    openSignInToSave: vi.fn(() => {
      state.current.modal = 'signin';
    }),
    saveScene: vi.fn(),
    setModal: vi.fn()
  };
});
afterEach(cleanup);

describe('the finish of a tutorial', () => {
  it('signed out, asks to sign in to save, and returns to the picture', () => {
    show('signIn');
    expect(screen.queryByRole('button', { name: 'Share a link' })).toBeNull();
    click('Sign in to save');
    expect(state.current.openSignInToSave).toHaveBeenCalled();
    expect(state.current.previousModal).toBe('screenshot');
  });

  it('signed in, saves a scene that has no save yet', () => {
    show('save');
    click('Save');
    expect(state.current.saveScene).toHaveBeenCalledWith(true);
  });

  it('offers the link once the scene is saved', () => {
    show(null);
    click('Share a link');
    expect(state.current.setModal).toHaveBeenCalledWith('share');
  });

  it('knows when a scene still needs saving', () => {
    const user = { uid: 'me' };
    expect(saveNeeded(null)).toBe('signIn');
    expect(saveNeeded(user)).toBe('save');
    scene = { id: 'a', author: 'me' };
    expect(saveNeeded(user)).toBe(null);
    scene = { id: 'a', author: 'other' };
    expect(saveNeeded(user)).toBe('save');
    state.current.sceneAllowRemix = false;
    expect(saveNeeded(user)).toBe(null);
  });
});
