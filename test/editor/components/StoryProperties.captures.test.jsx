import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor
} from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import useStore from '@/store';

// A shot's captures: opening one, paging through them, and the list following
// a delete (own asset) or a removal (team library) (#2259).

const { callable } = vi.hoisted(() => ({ callable: vi.fn() }));

vi.mock('firebase/functions', async (importOriginal) => ({
  ...(await importOriginal()),
  httpsCallable: (_functions, name) => (data) => callable(name, data)
}));
vi.mock('@shared/assets', async (importOriginal) => ({
  ...(await importOriginal()),
  downloadAssetItem: vi.fn()
}));
vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));
vi.mock('@/editor/lib/shots/shotActions.js', () => ({
  isViewOnShot: () => true,
  previewFov: vi.fn(),
  viewportFov: () => 50
}));

import { AuthContext } from '@/editor/contexts';
import { assetsService, downloadAssetItem } from '@shared/assets';
import { dialog, dialogStore } from '@shared/dialog';
import { StoryProperties } from '@/editor/components/elements/Story/StoryProperties.jsx';

const USER = {
  uid: 'u1',
  orgs: [{ orgId: 'team-1', name: 'Planners', role: 'owner', status: 'active' }]
};
const TEAM = 'org:team-1';

let library;
const capture = (assetId, minute, owner) => ({
  id: assetId,
  assetId,
  type: 'image',
  deleted: false,
  storageUrl: `https://x/${assetId}.jpg`,
  createdAt: { toDate: () => new Date(2026, 0, 1, 0, minute) },
  ...(owner === TEAM ? { orgId: 'team-1', addedBy: 'u1' } : { userId: owner }),
  generationMetadata: { shotId: 's1', sceneId: 'scene-1', model: assetId }
});
const removeFrom = (owner, assetId) => {
  library[owner] = library[owner].filter((a) => a.id !== assetId);
};

const thumbs = () => screen.queryAllByRole('button', { name: /^cap-/ });
const names = () => thumbs().map((b) => b.querySelector('img').alt);
const openImage = () => screen.queryByAltText('Generated image')?.src;

async function renderCaptures() {
  render(
    <IntlProvider locale="en">
      <AuthContext.Provider value={{ currentUser: USER }}>
        <StoryProperties />
      </AuthContext.Provider>
    </IntlProvider>
  );
  await waitFor(() => expect(thumbs()).toHaveLength(3));
}

beforeEach(() => {
  library = {
    u1: [capture('cap-own', 2, 'u1')],
    [TEAM]: [capture('cap-old', 1, TEAM), capture('cap-new', 3, TEAM)]
  };
  globalThis.STREET = {
    utils: { getCurrentSceneId: () => 'scene-1' },
    notify: { errorMessage: vi.fn() }
  };
  vi.spyOn(assetsService, 'init').mockResolvedValue();
  vi.spyOn(assetsService, 'getAssetsOfShot').mockImplementation(
    async (owner) => library[owner]
  );
  vi.spyOn(dialog, 'confirm').mockResolvedValue(true);
  callable.mockReset();
  downloadAssetItem.mockReset();
  const cameraState = {
    position: { x: 0, y: 1, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    zoom: 50
  };
  useStore.setState({
    story: {
      shots: [{ id: 's1', name: 'Corner', poses: [{ t: 0, cameraState }] }]
    },
    shotImages: {},
    activeShotId: 's1'
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("a shot's captures", () => {
  it('pages through this shot only, stopping at both ends', async () => {
    await renderCaptures();
    expect(names()).toEqual(['cap-new', 'cap-own', 'cap-old']);

    fireEvent.click(thumbs()[0]);
    expect(openImage()).toBe('https://x/cap-new.jpg');
    expect(screen.queryByLabelText('Previous item')).toBeNull();

    fireEvent.click(screen.getByLabelText('Next item'));
    expect(openImage()).toBe('https://x/cap-own.jpg');
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(openImage()).toBe('https://x/cap-old.jpg');
    expect(screen.queryByLabelText('Next item')).toBeNull();
    fireEvent.click(screen.getByLabelText('Previous item'));
    expect(openImage()).toBe('https://x/cap-own.jpg');
  });

  it('keeps its key presses from the editor shortcuts', async () => {
    const onWindow = vi.fn();
    window.addEventListener('keydown', onWindow);
    window.addEventListener('keyup', onWindow);
    try {
      await renderCaptures();
      fireEvent.click(thumbs()[0]);
      for (const key of ['Delete', 'Escape']) {
        fireEvent.keyDown(document.body, { key, code: key });
        fireEvent.keyUp(document.body, { key, code: key });
      }
      expect(openImage()).toBeUndefined();
      expect(onWindow).not.toHaveBeenCalled();
      // Closed: the editor has the keys back.
      await new Promise((resolve) => setTimeout(resolve, 0));
      fireEvent.keyUp(document.body, { key: 'Delete', code: 'Delete' });
      expect(onWindow).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('keydown', onWindow);
      window.removeEventListener('keyup', onWindow);
    }
  });

  it("drops a capture removed from the team's library", async () => {
    callable.mockImplementation(async (_name, { assetId }) => {
      removeFrom(TEAM, assetId);
      return { data: { assetId } };
    });
    await renderCaptures();
    fireEvent.click(thumbs()[0]);
    // Team assets have one way out, not a second Delete.
    expect(screen.queryByTitle('Delete')).toBeNull();
    const remove = screen.getByRole('button', { name: 'Remove from library' });
    expect(remove.querySelector('svg')).toBeTruthy();
    fireEvent.click(remove);

    await waitFor(() => expect(names()).toEqual(['cap-own', 'cap-old']));
    expect(callable).toHaveBeenCalledWith('orgRemoveAsset', {
      orgId: 'team-1',
      assetId: 'cap-new'
    });
    expect(openImage()).toBeUndefined();
  });

  it('keeps a capture whose removal the server refused', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    callable.mockRejectedValue(new Error('refused'));
    await renderCaptures();
    fireEvent.click(thumbs()[0]);
    fireEvent.click(
      screen.getByRole('button', { name: 'Remove from library' })
    );
    await screen.findByRole('status');
    await waitFor(() => expect(console.error).toHaveBeenCalled());
    expect(thumbs()).toHaveLength(3);
    expect(openImage()).toBe('https://x/cap-new.jpg');
  });

  it("deletes one of the user's own captures", async () => {
    const remove = vi
      .spyOn(assetsService, 'deleteAsset')
      .mockImplementation(async (assetId, userId) => {
        removeFrom(userId, assetId);
        assetsService.events.dispatchEvent(
          new CustomEvent('assetDeleted', { detail: { assetId, userId } })
        );
      });
    await renderCaptures();
    fireEvent.click(thumbs()[1]);
    fireEvent.click(screen.getByTitle('Delete'));
    await waitFor(() => expect(names()).toEqual(['cap-new', 'cap-old']));
    expect(remove).toHaveBeenCalledWith('cap-own', 'u1');
    expect(openImage()).toBeUndefined();
  });

  const press = (key, init) => {
    fireEvent.keyDown(document.body, { key, code: key, ...init });
    fireEvent.keyUp(document.body, { key, code: key, ...init });
  };

  it.each(['Delete', 'Backspace'])(
    'deletes the open capture with %s, once confirmed',
    async (key) => {
      const remove = vi.spyOn(assetsService, 'deleteAsset').mockResolvedValue();
      await renderCaptures();
      fireEvent.click(thumbs()[1]);

      dialog.confirm.mockResolvedValueOnce(false);
      press(key);
      await waitFor(() => expect(dialog.confirm).toHaveBeenCalledTimes(1));
      expect(remove).not.toHaveBeenCalled();
      expect(openImage()).toBe('https://x/cap-own.jpg');

      press(key, { repeat: true });
      expect(dialog.confirm).toHaveBeenCalledTimes(1);

      press(key);
      await waitFor(() => expect(openImage()).toBeUndefined());
      expect(remove).toHaveBeenCalledWith('cap-own', 'u1');
      expect(useStore.getState().story.shots).toHaveLength(1);
    }
  );

  it("removes a team's open capture from the library with Delete", async () => {
    callable.mockImplementation(async (_name, { assetId }) => {
      removeFrom(TEAM, assetId);
      return { data: { assetId } };
    });
    await renderCaptures();
    fireEvent.click(thumbs()[0]);
    press('Delete');
    await waitFor(() => expect(names()).toEqual(['cap-own', 'cap-old']));
    expect(dialog.confirm).toHaveBeenCalledTimes(1);
    expect(openImage()).toBeUndefined();
  });

  it('leaves the keys to the delete confirmation while it is open', async () => {
    dialog.confirm.mockRestore();
    await renderCaptures();
    fireEvent.click(thumbs()[1]);
    press('Delete');
    await screen.findByRole('alertdialog');
    press('Delete');
    press('ArrowRight');
    expect(dialogStore.getState().queue).toHaveLength(1);
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(openImage()).toBe('https://x/cap-own.jpg');
  });

  it('downloads the open capture with Shift+D', async () => {
    await renderCaptures();
    fireEvent.click(thumbs()[0]);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    press('d');
    press('D', { shiftKey: true, ctrlKey: true });
    expect(downloadAssetItem).not.toHaveBeenCalled();
    press('D', { shiftKey: true });
    expect(downloadAssetItem).toHaveBeenCalledTimes(1);
    expect(downloadAssetItem.mock.calls[0][0].id).toBe('cap-own');
  });
});
