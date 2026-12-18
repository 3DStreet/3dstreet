import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import useStore from '@/store';

// The Assets tab's source switch: the 3DStreet catalog or the user's / a
// team's library, with the library pill doubling as the team switch. The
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
  useStore.setState({ assetsSource: 'catalog', sceneOrgId: null });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the Assets tab source switch', () => {
  it('opens on the 3DStreet catalog and switches to the library and back', () => {
    renderPanel();
    expect(screen.getByTestId('catalog')).toBeTruthy();
    expect(screen.queryByTestId('library')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'My assets' }));
    expect(screen.getByTestId('library')).toBeTruthy();
    // The pill is the library switch, so the body draws none of its own.
    expect(given.body.showLibrarySwitch).toBe(false);
    expect(given.body.library).toBeNull();
    expect(useStore.getState().assetsSource).toBe('library');

    fireEvent.click(screen.getByRole('button', { name: '3DStreet' }));
    expect(screen.getByTestId('catalog')).toBeTruthy();
  });

  it('turns the library pill into the team switch once the library shows', () => {
    user.current = { uid: 'u1', orgs: [TEAM] };
    renderPanel();
    // Not a select while the catalog shows: one click opens the library.
    expect(screen.queryByRole('combobox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /My assets/ }));

    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: 'team-1' }
    });
    expect(given.body.library).toBe('team-1');
    expect(
      screen.getByText("Planners's library", { selector: 'span' })
    ).toBeTruthy();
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
