import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ONE_PANEL_QUERY,
  PHONE_QUERY,
  startPanelLayout
} from '@/editor/lib/panelLayout.js';
import useStore from '@/store';

const visible = () => {
  const { leftPanelVisible, rightPanelVisible } = useStore.getState();
  return [leftPanelVisible, rightPanelVisible];
};

let stop;
let setWidth;

beforeEach(() => {
  const limits = { [PHONE_QUERY]: 767, [ONE_PANEL_QUERY]: 1099 };
  const lists = Object.entries(limits).map(([query, max]) => ({
    query,
    max,
    matches: false,
    listeners: new Set(),
    addEventListener(_, fn) {
      this.listeners.add(fn);
    },
    removeEventListener(_, fn) {
      this.listeners.delete(fn);
    }
  }));
  setWidth = (width) => {
    const changed = lists.filter((l) => l.matches !== width <= l.max);
    lists.forEach((l) => (l.matches = width <= l.max));
    changed.forEach((l) => l.listeners.forEach((fn) => fn()));
  };
  vi.stubGlobal('matchMedia', (query) => lists.find((l) => l.query === query));
  useStore.setState({ leftPanelVisible: true, rightPanelVisible: true });
});

afterEach(() => {
  stop?.();
  vi.unstubAllGlobals();
  useStore.setState({ leftPanelVisible: true, rightPanelVisible: true });
});

describe('side panels by window width', () => {
  it.each([
    [1400, [true, true]],
    [900, [true, false]],
    [390, [false, false]]
  ])('at %ipx start as %j', (width, expected) => {
    setWidth(width);
    stop = startPanelLayout();
    expect(visible()).toEqual(expected);
  });

  it('open one at a time in a narrow window, whichever way', () => {
    setWidth(390);
    stop = startPanelLayout();
    const store = useStore.getState();
    store.toggleLeftPanelVisible();
    expect(visible()).toEqual([true, false]);
    store.openRightPanelTab('console');
    expect(visible()).toEqual([false, true]);
    store.setLeftPanelVisible(true);
    expect(visible()).toEqual([true, false]);
    store.togglePanelsVisible();
    expect(visible()).toEqual([false, false]);
    store.togglePanelsVisible();
    expect(visible()).toEqual([true, false]);
  });

  it('follow the window as it narrows, and stay as they are as it widens', () => {
    setWidth(1400);
    stop = startPanelLayout();
    setWidth(900);
    expect(visible()).toEqual([true, false]);
    setWidth(390);
    expect(visible()).toEqual([false, false]);
    setWidth(1400);
    expect(visible()).toEqual([false, false]);
  });
});
