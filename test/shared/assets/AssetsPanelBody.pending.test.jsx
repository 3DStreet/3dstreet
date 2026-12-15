import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const { user } = vi.hoisted(() => ({
  user: {
    uid: 'u1',
    activeOrgId: 'team-1',
    orgs: [{ orgId: 'team-1', name: 'Team', role: 'member', status: 'active' }]
  }
}));
const state = {
  items: [],
  isLoggedIn: true,
  reloadItems: () => {},
  loadMore: () => {}
};

vi.mock('posthog-js', () => ({ default: { capture: () => {} } }));
vi.mock('@shared/contexts', () => ({
  useAuthContext: () => ({ currentUser: user })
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
  useAssets: () => ({
    ...state,
    pendingJobs: [
      { id: 'team-job', libraryOrgId: 'team-1' },
      { id: 'own-job', libraryOrgId: null },
      { id: 'older-job' }
    ],
    optimizingAssetIds: new Set(['splat-1'])
  }),
  useTeamAssets: () => state,
  libraryTeams: (orgs) => orgs,
  AssetsContent: ({ gallery }) => (
    <div data-testid="jobs">
      {gallery.pendingJobs.map((j) => j.id).join(',')}
    </div>
  ),
  formatBytes: String,
  useStorageUsage: () => ({}),
  useCurrentUploadStore: (pick) => pick({ upload: null })
}));

import AssetsPanelBody from '../../../src/shared/assets/components/AssetsPanelBody.jsx';

describe('AssetsPanelBody queued generations', () => {
  it('shows each job in the library it will be saved to', () => {
    render(<AssetsPanelBody />);
    // The active team's library opens first.
    expect(screen.getByTestId('jobs').textContent).toBe('team-job');
    fireEvent.change(screen.getByLabelText('assetLibrary'), {
      target: { value: '' }
    });
    expect(screen.getByTestId('jobs').textContent).toBe('own-job,older-job');
  });
});
