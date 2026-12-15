// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import { IntlProvider } from 'react-intl';

const captureException = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({
  isSavingScene: true,
  doSaveAs: false,
  doPromptTitle: false,
  postSaveScene: () => {},
  editLock: { status: 'none' },
  sceneOrgId: null,
  newSceneTarget: null
}));
const failure = Object.assign(
  new Error('Missing or insufficient permissions.'),
  {
    code: 'permission-denied'
  }
);

vi.mock('@sentry/react', () => ({ captureException }));
vi.mock('@/store', () => {
  const useStore = (selector) => (selector ? selector(state) : state);
  useStore.getState = () => state;
  return { default: useStore };
});
vi.mock('@/editor/lib/SceneUtils', () => ({
  saveSceneWithScreenshot: () => Promise.reject(failure)
}));
vi.mock('@/editor/lib/sceneAccess', () => ({
  canCopyScene: () => true,
  canSaveInPlace: () => false,
  sceneSaveMode: () => 'new'
}));
vi.mock('@/editor/lib/Events', () => ({ default: { on() {}, off() {} } }));
vi.mock('@/editor/components/elements', () => ({
  Button: ({ children }) => <button>{children}</button>
}));

import { Save } from '../../../src/editor/components/elements/Save/Save.component.jsx';

afterEach(cleanup);

it('reports a failed team save to Sentry with the team role', async () => {
  const errorMessage = vi.fn();
  vi.stubGlobal('STREET', { notify: { errorMessage } });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  render(
    <IntlProvider locale="en">
      <Save
        currentUser={{
          uid: 'u1',
          activeOrgId: 'o1',
          orgs: [{ orgId: 'o1', role: 'member', status: 'active' }]
        }}
      />
    </IntlProvider>
  );
  await waitFor(() => expect(captureException).toHaveBeenCalledTimes(1));
  expect(captureException).toHaveBeenCalledWith(
    failure,
    expect.objectContaining({
      tags: {
        action: 'save_scene',
        error_code: 'permission-denied',
        save_mode: 'new',
        team_role: 'member',
        team_status: 'active'
      }
    })
  );
  expect(errorMessage).toHaveBeenCalled();
});
