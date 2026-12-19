/* eslint-disable react/prop-types */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act } from '@testing-library/react';
import { createContext, useContext } from 'react';

const TestAuthContext = createContext({ currentUser: null });
const TEAM_USER = {
  uid: 'u1',
  activeOrgId: 'org-1',
  orgs: [{ orgId: 'org-1', name: 'Studio', role: 'member', status: 'active' }]
};

const observedAuth = [];

vi.mock('@shared/contexts', () => ({
  AuthProvider: ({ children }) => (
    <TestAuthContext.Provider value={{ currentUser: TEAM_USER }}>
      {children}
    </TestAuthContext.Provider>
  )
}));

vi.mock('@shared/assets', () => ({
  Assets: () => {
    const auth = useContext(TestAuthContext);
    observedAuth.push(auth.currentUser);
    return <div data-testid="mock-assets">{auth.currentUser?.activeOrgId}</div>;
  },
  assetsService: { saveAsset: vi.fn() }
}));

vi.mock('@shared/auth/api/auth', () => ({
  signInWithGoogle: vi.fn()
}));

vi.mock('posthog-js', () => ({
  default: { capture: vi.fn() }
}));

vi.mock('@/generator/main.js', () => ({
  default: { showNotification: vi.fn() }
}));

vi.mock('@/generator/image.js', () => ({ default: {} }));
vi.mock('@/generator/video.js', () => ({ default: {} }));

const { mountAssets: mountGeneratorAssets } =
  await import('@/generator/mount-assets.js');
const { mountAssets: mountBollardAssets } =
  await import('@/bollardbuddy/mount-assets.js');

describe('mountAssets islands provide AuthProvider to <Assets>', () => {
  beforeEach(() => {
    observedAuth.length = 0;
    document.body.innerHTML = '';
  });

  it('generator mountAssets wraps <Assets> in <AuthProvider>', async () => {
    await act(async () => {
      await mountGeneratorAssets();
    });
    expect(observedAuth).toContainEqual(TEAM_USER);
    expect(document.getElementById('assets-root')?.textContent).toBe('org-1');
  });

  it('bollardbuddy mountAssets wraps <Assets> in <AuthProvider>', async () => {
    await act(async () => {
      await mountBollardAssets();
    });
    expect(observedAuth).toContainEqual(TEAM_USER);
    expect(document.getElementById('assets-root')?.textContent).toBe('org-1');
  });
});
