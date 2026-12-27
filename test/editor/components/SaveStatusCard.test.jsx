// @vitest-environment jsdom
/**
 * The cloud save icon's hover card (#2248): the state's explanation, where
 * the scene is saved, who can open it, and the actions it offers.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { IntlProvider } from 'react-intl';

const state = vi.hoisted(() => ({}));
vi.mock('@/store', () => {
  const useStore = (selector) => (selector ? selector(state) : state);
  useStore.getState = () => state;
  return { default: useStore };
});
vi.mock('@/editor/api/orgs', () => ({
  listProjects: vi.fn(async () => [{ projectId: 'p1', name: 'Main Street' }])
}));
vi.mock('@/editor/lib/scenePersistence', () => ({
  scenePersistence: { describe: () => ({ lastSavedAt: null }) }
}));

import { SaveStatusCard } from '../../../src/editor/components/elements/Save/SaveStatusCard.jsx';

const editor = {
  uid: 'u1',
  orgs: [{ orgId: 'o1', name: 'Acme', role: 'member', status: 'active' }]
};

const renderCard = (props) =>
  render(
    <IntlProvider locale="en">
      <SaveStatusCard onAction={vi.fn()} {...props} />
    </IntlProvider>
  );

beforeEach(() => {
  Object.assign(state, {
    sceneOrgId: null,
    sceneProjectId: null,
    sceneVisibility: 'public',
    newSceneTarget: null,
    editLock: { status: 'none' }
  });
  vi.stubGlobal('STREET', { utils: { getAuthorId: () => 'u1' } });
});
afterEach(cleanup);

it('offers sign-in when signed out, and says where nothing is', () => {
  const onAction = vi.fn();
  renderCard({ state: 'signedOut', saveMode: null, onAction });
  expect(screen.getByText(/only in this tab/)).toBeTruthy();
  expect(screen.queryByText('Saved in')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Sign in to save' }));
  expect(onAction).toHaveBeenCalledWith('signIn');
});

it('shows a personal scene, its access, and Move for a team editor', () => {
  state.sceneVisibility = 'unlisted';
  const onAction = vi.fn();
  renderCard({
    state: 'saved',
    saveMode: 'own',
    currentUser: editor,
    onAction
  });
  expect(screen.getByText('Saved to cloud')).toBeTruthy();
  expect(screen.getByText('My scenes')).toBeTruthy();
  expect(screen.getByText('Anyone with the link')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Move' }));
  expect(onAction).toHaveBeenCalledWith('move');
  fireEvent.click(screen.getByRole('button', { name: 'Change' }));
  expect(onAction).toHaveBeenCalledWith('share');
});

it('has no Move for a personal scene without a team', () => {
  renderCard({
    state: 'saved',
    saveMode: 'own',
    currentUser: { uid: 'u1', orgs: [] }
  });
  expect(screen.queryByRole('button', { name: 'Move' })).toBeNull();
});

it("names a team scene's team and project, and team-only access", async () => {
  Object.assign(state, {
    sceneOrgId: 'o1',
    sceneProjectId: 'p1',
    sceneVisibility: 'private'
  });
  renderCard({ state: 'saved', saveMode: 'team', currentUser: editor });
  expect(await screen.findByText('Acme › Main Street')).toBeTruthy();
  expect(screen.getByText('Only Acme')).toBeTruthy();
});

it('says who holds the lock of a team scene', () => {
  Object.assign(state, {
    sceneOrgId: 'o1',
    editLock: { status: 'other', holderName: 'Dana' }
  });
  renderCard({
    state: 'blocked',
    saveMode: 'team-locked',
    currentUser: editor
  });
  expect(screen.getByText(/Dana is editing this team scene/)).toBeTruthy();
  expect(screen.getByText('View only')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
  // Nor can it be moved from under them.
  expect(screen.getByText('Acme')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Move' })).toBeNull();
});

it("says where a new scene will go: the user's active team", () => {
  renderCard({
    state: 'copy',
    saveMode: 'new',
    currentUser: { ...editor, activeOrgId: 'o1' }
  });
  expect(screen.getByText('Will be saved in')).toBeTruthy();
  expect(screen.getByText('Acme')).toBeTruthy();
  expect(screen.queryByText('Who can open it')).toBeNull();
  expect(screen.getByRole('button', { name: 'Save scene' })).toBeTruthy();
});

it("offers a copy of someone else's scene, with no location", () => {
  renderCard({ state: 'copy', saveMode: 'copy', currentUser: editor });
  expect(screen.queryByText('Saved in')).toBeNull();
  expect(screen.getByRole('button', { name: 'Save a copy' })).toBeTruthy();
});
