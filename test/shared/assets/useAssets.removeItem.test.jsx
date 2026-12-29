import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const service = vi.hoisted(() => ({
  init: vi.fn(async () => {}),
  getAssetsPage: vi.fn(),
  deleteAsset: vi.fn(),
  events: new EventTarget()
}));

vi.mock('@shared/services/firebase.js', () => ({
  auth: { currentUser: { uid: 'user-1' } },
  db: {}
}));
vi.mock('firebase/auth', () => ({ onAuthStateChanged: () => () => {} }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  onSnapshot: () => () => {}
}));
vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));
vi.mock('@shared/contexts', async () => {
  const { createContext } = await import('react');
  return { AuthContext: createContext(null) };
});
vi.mock('../../../src/shared/assets/services/assetsService.js', () => ({
  default: service
}));

import useAssets from '../../../src/shared/assets/hooks/useAssets.js';

const asset = (assetId) => ({ assetId, userId: 'user-1', type: 'image' });

// A gallery of a, b and c whose delete button was clicked: the caller holds
// this removeItem while its confirmation dialog is open (#2211).
async function galleryWithOpenDialog() {
  const { result } = renderHook(() => useAssets());
  await waitFor(() => expect(result.current.items).toHaveLength(3));
  const { removeItem } = result.current;
  act(() => {
    service.events.dispatchEvent(
      new CustomEvent('assetAdded', {
        detail: { userId: 'user-1', asset: asset('new') }
      })
    );
  });
  const ids = () => result.current.items.map((item) => item.id);
  expect(ids()).toEqual(['new', 'a', 'b', 'c']);
  return { removeItem, ids };
}

describe('useAssets — removeItem', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    service.getAssetsPage.mockResolvedValue({
      assets: ['a', 'b', 'c'].map(asset),
      lastDoc: null,
      hasMore: false
    });
  });

  it('keeps an asset that arrived while the dialog was open', async () => {
    service.deleteAsset.mockResolvedValue(undefined);
    const { removeItem, ids } = await galleryWithOpenDialog();
    await act(() => removeItem('b'));
    expect(ids()).toEqual(['new', 'a', 'c']);
  });

  it('puts back only the asset whose delete failed, in its place', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { removeItem, ids } = await galleryWithOpenDialog();
    let fail;
    service.deleteAsset.mockReturnValue(
      new Promise((_resolve, reject) => (fail = reject))
    );
    let removed;
    act(() => {
      removed = removeItem('b');
    });
    expect(ids()).toEqual(['new', 'a', 'c']);
    act(() => {
      service.events.dispatchEvent(
        new CustomEvent('assetDeleted', {
          detail: { userId: 'user-1', assetId: 'a' }
        })
      );
    });
    await act(async () => {
      fail(new Error('offline'));
      await expect(removed).rejects.toThrow('offline');
    });
    expect(ids()).toEqual(['new', 'b', 'c']);
  });
});
