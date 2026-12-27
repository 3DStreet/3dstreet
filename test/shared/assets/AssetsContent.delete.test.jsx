/**
 * Deleting from a gallery card must ask first (#2211): the grid reflows after
 * a delete, so repeated clicks used to delete one asset after another.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const confirm = vi.fn();
vi.mock('@shared/dialog', () => ({ dialog: { confirm } }));
// The modal it opens for an image, without the 3D viewer it would import.
vi.mock('../../../src/shared/assets/components/AssetDetailModal.jsx', () =>
  vi.importActual('../../../src/shared/assets/components/AssetsModal.jsx')
);
vi.mock('../../../src/shared/assets/components/PendingUploadCard.jsx', () => ({
  default: () => null
}));

const { default: AssetsContent } =
  await import('../../../src/shared/assets/components/AssetsContent.jsx');

const TREE = { id: 'a', userId: 'user', type: 'mesh', name: 'Tree' };
const UNNAMED = { id: 'b', userId: 'user', type: 'image' };

const removeItem = vi.fn();
const onNotification = vi.fn();

function renderGallery(items) {
  render(
    <AssetsContent
      gallery={{ items, isLoading: false, removeItem, downloadItem: vi.fn() }}
      onNotification={onNotification}
    />
  );
}

describe('AssetsContent — delete', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    removeItem.mockResolvedValue(undefined);
  });

  it('keeps the asset when the confirmation is cancelled', async () => {
    confirm.mockResolvedValue(false);
    renderGallery([TREE]);
    fireEvent.click(screen.getByTitle('Delete Model'));
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(confirm.mock.calls[0][0]).toMatchObject({
      message: 'Delete "Tree"?',
      danger: true
    });
    await confirm.mock.results[0].value;
    expect(removeItem).not.toHaveBeenCalled();
    expect(onNotification).not.toHaveBeenCalled();
  });

  it('deletes after the confirmation and names the asset type', async () => {
    confirm.mockResolvedValue(true);
    renderGallery([TREE, UNNAMED]);
    fireEvent.click(screen.getByTitle('Delete Model'));
    await waitFor(() =>
      expect(onNotification).toHaveBeenCalledWith('Model deleted.', 'success')
    );
    expect(removeItem.mock.calls).toEqual([['a']]);
  });

  it('asks without a name for an unnamed asset, and names its type in errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    confirm.mockResolvedValue(true);
    removeItem.mockRejectedValue(new Error('offline'));
    renderGallery([UNNAMED]);
    fireEvent.click(screen.getByTitle('Delete Image'));
    await waitFor(() =>
      expect(onNotification).toHaveBeenCalledWith(
        'Error deleting image.',
        'error'
      )
    );
    expect(confirm.mock.calls[0][0].message).toMatch(/^Delete this item\?/);
  });

  it('asks once for a delete from the detail modal', async () => {
    confirm.mockResolvedValue(true);
    renderGallery([{ ...UNNAMED, objectURL: 'blob:b', metadata: {} }]);
    fireEvent.click(screen.getByRole('img'));
    fireEvent.click(await screen.findByTitle('Delete'));
    await waitFor(() => expect(removeItem).toHaveBeenCalledWith('b'));
    expect(confirm).toHaveBeenCalledTimes(1);
  });
});
