import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

// Upload is the first tile of the library grid: shown where the user may
// upload, hidden while an upload runs (its pending card takes the slot).

const { user, upload, picked } = vi.hoisted(() => ({
  user: { current: null },
  upload: { status: null },
  picked: { count: 0 }
}));
const state = {
  items: [],
  isLoggedIn: true,
  reloadItems: () => {},
  loadMore: () => {}
};

vi.mock('posthog-js', () => ({ default: { capture: () => {} } }));
vi.mock('@shared/contexts', () => ({
  useAuthContext: () => ({ currentUser: user.current })
}));
vi.mock('@shared/asset-upload', () => ({
  uploadAsset: vi.fn(),
  FILE_PICKER_ACCEPT: ''
}));
vi.mock('@shared/components/UpgradeModal/pricing', () => ({ PRICING: {} }));
vi.mock('@shared/i18n/sharedMessages', () => ({
  useSharedMessages: () => (id) => id,
  formatSharedMessage: (id) => id
}));
vi.mock('@shared/assets', () => ({
  useAssets: () => ({ ...state, pendingJobs: [] }),
  useTeamAssets: () => state,
  // eslint-disable-next-line react/prop-types
  AssetsContent: ({ leadingTile }) => <div>{leadingTile}</div>,
  formatBytes: String,
  useStorageUsage: () => ({}),
  useCurrentUploadStore: (pick) =>
    pick({ upload: upload.status ? { status: upload.status } : null })
}));

import AssetsPanelBody from '../../../src/shared/assets/components/AssetsPanelBody.jsx';

const team = (role) => ({
  orgId: 'team-1',
  name: 'Team',
  role,
  status: 'active'
});

beforeEach(() => {
  upload.status = null;
  picked.count = 0;
  user.current = { uid: 'u1', orgs: [] };
});

describe('AssetsPanelBody upload tile', () => {
  it('is the first tile of the own library and opens the file picker', () => {
    const click = vi
      .spyOn(HTMLInputElement.prototype, 'click')
      .mockImplementation(() => {});
    render(<AssetsPanelBody uploadHint="or drop a file on the scene" />);
    fireEvent.click(screen.getByRole('button', { name: /upload/ }));
    expect(click).toHaveBeenCalledTimes(1);
    expect(screen.getByText('or drop a file on the scene')).toBeTruthy();
    click.mockRestore();
  });

  it('shows in a team library for a seat, not for a viewer', () => {
    user.current = { uid: 'u1', orgs: [team('member')] };
    const { unmount } = render(<AssetsPanelBody library="team-1" />);
    expect(screen.getByText('uploadTileHint')).toBeTruthy();
    unmount();

    user.current = { uid: 'u1', orgs: [team('viewer')] };
    render(<AssetsPanelBody library="team-1" />);
    expect(screen.queryByText('uploadTileHint')).toBeNull();
  });

  it('hides while an upload runs', () => {
    upload.status = 'uploading';
    render(<AssetsPanelBody />);
    expect(screen.queryByText('uploadTileHint')).toBeNull();
  });

  it('a host-drawn switch hides the body switch', () => {
    user.current = { uid: 'u1', orgs: [team('member')] };
    const { unmount } = render(<AssetsPanelBody />);
    expect(screen.getByLabelText('assetLibrary')).toBeTruthy();
    unmount();
    render(<AssetsPanelBody library={null} showLibrarySwitch={false} />);
    expect(screen.queryByLabelText('assetLibrary')).toBeNull();
  });
});

describe('AssetsPanelBody footer hint', () => {
  it('shows the host hint, and none by default', () => {
    const { unmount } = render(<AssetsPanelBody />);
    expect(screen.queryByText('assetLibraryHint')).toBeNull();
    unmount();
    render(<AssetsPanelBody footerHint="Click to open" />);
    expect(screen.getByText('Click to open')).toBeTruthy();
  });
});
