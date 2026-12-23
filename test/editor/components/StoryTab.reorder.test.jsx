import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen
} from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import useStore from '@/store';

// Reordering shots by drag: the drop counts anywhere in the tab, and the scene
// loop is held only while the drag lasts.

const { reorderShot } = vi.hoisted(() => ({ reorderShot: vi.fn() }));
vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));
vi.mock('@/editor/lib/shots/shotActions.js', () => ({ reorderShot }));
vi.mock('@/editor/lib/shots/shotLocations.js', () => ({}));
vi.mock('@/editor/lib/shots/shotThumbnails.js', () => ({
  ShotThumbnails: class {
    setShots() {}
    dispose() {}
  }
}));

import { StoryTab } from '@/editor/components/elements/Story/StoryTab.jsx';

const ROW = 60;
const GAP = 10;
const release = vi.fn();
const hold = vi.fn(() => release);
const setShots = (ids) =>
  useStore.setState((s) => ({
    story: { ...s.story, shots: ids.map((id) => ({ id, name: id })) }
  }));
const rows = () => screen.getAllByRole('listitem');

const fire = (type, target, clientY) => {
  const event = createEvent[type](target, {
    dataTransfer: { setData: vi.fn(), types: [] }
  });
  Object.defineProperty(event, 'clientY', { value: clientY });
  fireEvent(target, event);
  return event;
};

let before;
let view;
beforeEach(() => {
  before = useStore.getState().story;
  vi.stubGlobal('AFRAME', {
    scenes: [{ systems: { 'render-on-demand': { hold } } }]
  });
  Element.prototype.scrollIntoView ??= () => {};
  setShots(['a', 'b', 'c']);
  view = render(
    <IntlProvider locale="en">
      <StoryTab />
    </IntlProvider>
  );
  rows().forEach((row, i) => {
    row.getBoundingClientRect = () => ({ top: i * (ROW + GAP), height: ROW });
  });
});
afterEach(() => {
  cleanup();
  useStore.setState({ story: before });
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const list = () => screen.getByRole('list');

describe('reordering shots', () => {
  it.each([
    ['between two rows', 0, 2 * ROW + GAP + 5, 1],
    ['below the last row', 0, 500, 2],
    ['above the first row', 2, -5, 0]
  ])('takes a drop %s', async (_name, from, y, index) => {
    const id = ['a', 'b', 'c'][from];
    fire('dragStart', rows()[from], 0);
    expect(hold).toHaveBeenCalledTimes(1);
    // Not prevented would mean the browser throws the drop away.
    expect(fire('dragOver', list(), y).defaultPrevented).toBe(true);
    expect(release).not.toHaveBeenCalled();
    fire('drop', list(), y);
    expect(release).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(reorderShot).toHaveBeenCalledWith(id, index));
  });

  it('does nothing where the shot already is', async () => {
    fire('dragStart', rows()[1], 0);
    fire('drop', list(), ROW + 5);
    await Promise.resolve();
    expect(reorderShot).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('lets the scene run again however the drag ends', async () => {
    fire('dragStart', rows()[0], 0);
    fire('dragEnd', rows()[0], 0);
    expect(release).toHaveBeenCalledTimes(1);

    // The row is deleted under the drag, so no dragend comes.
    fire('dragStart', rows()[0], 0);
    setShots(['b', 'c']);
    await vi.waitFor(() => expect(release).toHaveBeenCalledTimes(2));

    fire('dragStart', rows()[0], 0);
    view.unmount();
    expect(release).toHaveBeenCalledTimes(3);
  });

  it('ignores other drags', () => {
    expect(fire('dragOver', list(), 5).defaultPrevented).toBe(false);
  });
});
