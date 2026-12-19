import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import useStore from '@/store';

// The Assets tab's library picker: the 3DStreet Library (the catalog), the
// user's own assets or a team's library. The
// catalog and the shared panel body are stand-ins that report their props.

const { user, given } = vi.hoisted(() => ({
  user: { current: null },
  given: {}
}));

vi.mock('@shared/contexts', async (importOriginal) => ({
  ...(await importOriginal()),
  useAuthContext: () => ({ currentUser: user.current })
}));
vi.mock('@shared/assets', async (importOriginal) => ({
  ...(await importOriginal()),
  AssetsPanelBody: (props) => {
    given.body = props;
    return <div data-testid="library" />;
  }
}));
vi.mock('@/editor/components/elements/AddLayerPanel', () => ({
  // eslint-disable-next-line react/prop-types
  AddLayerCatalog: ({ footerAction }) => (
    <div data-testid="catalog">{footerAction}</div>
  )
}));

import AssetsPanel from '@/editor/components/scenegraph/AssetsPanel.jsx';

const TEAM = {
  orgId: 'team-1',
  name: 'Planners',
  role: 'member',
  status: 'active'
};

function renderPanel() {
  return render(
    <IntlProvider locale="en">
      <AssetsPanel />
    </IntlProvider>
  );
}

beforeEach(() => {
  user.current = { uid: 'u1', orgs: [] };
  given.body = null;
  useStore.setState({
    assetsSource: 'catalog',
    assetsLibraryPick: null,
    sceneOrgId: null
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const picker = () => screen.getByRole('combobox', { name: 'Library' });
const pick = (value) => fireEvent.change(picker(), { target: { value } });

describe('the Assets tab library picker', () => {
  it('opens on the 3DStreet Library and switches to my assets and back', () => {
    renderPanel();
    expect(screen.getByTestId('catalog')).toBeTruthy();
    expect(screen.queryByTestId('library')).toBeNull();
    expect(
      screen.getByText('3DStreet Library', { selector: 'span' })
    ).toBeTruthy();

    pick('mine');
    expect(screen.getByTestId('library')).toBeTruthy();
    // The picker is the library switch, so the body draws none of its own.
    expect(given.body.showLibrarySwitch).toBe(false);
    expect(given.body.library).toBeNull();
    expect(useStore.getState().assetsSource).toBe('library');
    // A library card opens on click and places on drag; the footer says so.
    expect(given.body.footerHint).toBe(
      'Click to open · drag onto the scene to place'
    );

    pick('3dstreet');
    expect(screen.getByTestId('catalog')).toBeTruthy();
  });

  it('lists each team and opens its library', () => {
    user.current = { uid: 'u1', orgs: [TEAM] };
    renderPanel();
    pick('team-1');
    expect(given.body.library).toBe('team-1');
    expect(
      screen.getByText("Planners's library", { selector: 'span' })
    ).toBeTruthy();
    // Back to the user's own assets from the team.
    pick('mine');
    expect(given.body.library).toBeNull();
  });

  it('keeps the picked library when the tab closes and reopens', () => {
    user.current = { uid: 'u1', orgs: [TEAM], activeOrgId: 'team-1' };
    const { unmount } = renderPanel();
    pick('mine');
    unmount();
    renderPanel();
    expect(given.body.library).toBeNull();
    // A team scene still starts on its own team's library.
    cleanup();
    useStore.setState({ sceneOrgId: 'team-1' });
    renderPanel();
    expect(given.body.library).toBe('team-1');
  });

  it('opens a team scene on its team library', () => {
    user.current = { uid: 'u1', orgs: [TEAM] };
    useStore.setState({ assetsSource: 'library', sceneOrgId: 'team-1' });
    renderPanel();
    expect(given.body.library).toBe('team-1');
    expect(given.body.sceneOrgId).toBe('team-1');
  });

  it('"Upload your own" opens the library and its file picker', () => {
    const click = vi
      .spyOn(HTMLInputElement.prototype, 'click')
      .mockImplementation(() => {});
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: /Upload your own/ }));
    expect(screen.getByTestId('library')).toBeTruthy();
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('"Upload your own" only opens the library when signed out', () => {
    user.current = null;
    const click = vi
      .spyOn(HTMLInputElement.prototype, 'click')
      .mockImplementation(() => {});
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: /Upload your own/ }));
    expect(screen.getByTestId('library')).toBeTruthy();
    expect(click).not.toHaveBeenCalled();
  });
});
