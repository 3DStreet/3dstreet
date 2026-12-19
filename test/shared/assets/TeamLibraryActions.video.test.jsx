import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import TeamLibraryActions from '@shared/assets/components/TeamLibraryActions.jsx';

vi.mock('@shared/contexts', () => ({
  useAuthContext: () => ({
    currentUser: {
      uid: 'u1',
      orgs: [
        { orgId: 'org-1', name: 'Studio', role: 'owner', status: 'active' }
      ]
    }
  })
}));

vi.mock('@shared/assets/teamLibrary.js', async () => {
  const actual = await vi.importActual('@shared/assets/teamLibrary.js');
  return {
    ...actual,
    removeTeamAsset: vi.fn(() => Promise.resolve())
  };
});

vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));

describe('TeamLibraryActions for team videos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders Remove from library (and omits Replace file) for team videos', () => {
    render(
      <TeamLibraryActions
        assetId="vid-1"
        type="video"
        ownerUid="org:org-1"
        addedBy="u1"
        addedByName="@ana"
      />
    );

    expect(
      screen.getByRole('button', { name: /remove from library/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /replace file/i })
    ).not.toBeInTheDocument();
  });
});
