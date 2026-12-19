import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act } from '@testing-library/react';

const signInWithGoogle = vi.fn(() => Promise.resolve());
const capturedProps = [];

vi.mock('@shared/assets', () => ({
  ASSET_TYPES: { IMAGE: 'image' },
  AssetPickerModal: (props) => {
    capturedProps.push(props);
    return <div data-testid="mock-picker" />;
  }
}));

vi.mock('@shared/auth/api/auth', () => ({
  signInWithGoogle: (...args) => signInWithGoogle(...args)
}));

const mockAuth = { app: 'mock-firebase-auth' };
vi.mock('@shared/services/firebase', () => ({
  auth: mockAuth
}));

vi.mock('posthog-js', () => ({
  default: { capture: vi.fn() }
}));

vi.mock('@/generator/main.js', () => ({
  default: { showNotification: vi.fn() }
}));

const { openAssetPicker } = await import('@/generator/mount-asset-picker.jsx');

describe('openAssetPicker (generator)', () => {
  beforeEach(() => {
    capturedProps.length = 0;
    signInWithGoogle.mockClear();
    document.body.innerHTML = '';
    delete window.authState;
  });

  it('passes active team libraryOrgId as orgId and passes auth to signInWithGoogle', async () => {
    window.authState = { libraryOrgId: 'org-team-1' };
    let pickerPromise;
    await act(async () => {
      pickerPromise = openAssetPicker({
        type: 'image',
        title: 'Choose an image'
      });
    });

    expect(capturedProps).toHaveLength(1);
    expect(capturedProps[0].orgId).toBe('org-team-1');

    await capturedProps[0].onSignIn();
    expect(signInWithGoogle).toHaveBeenCalledWith(
      mockAuth,
      expect.any(Function),
      expect.any(Function)
    );

    await act(async () => {
      capturedProps[0].onCancel();
    });
    expect(await pickerPromise).toBeNull();
  });

  it('omits orgId when working in Personal workspace', async () => {
    window.authState = { libraryOrgId: null };
    let pickerPromise;
    await act(async () => {
      pickerPromise = openAssetPicker({
        type: 'image',
        title: 'Choose an image'
      });
    });
    expect(capturedProps[0].orgId).toBeUndefined();
    await act(async () => {
      capturedProps[0].onCancel();
    });
    await pickerPromise;
  });
});
