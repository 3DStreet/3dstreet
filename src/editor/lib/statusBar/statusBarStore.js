/**
 * Whether the status bar shows on this device (docs/status-bar.md): the
 * user's own choice from the View menu, else whether the device is in the
 * half of new ones that get it.
 */
import { create } from 'zustand';
import posthog from 'posthog-js';

const GROUP_KEY = '3dstreet.statusBarGroup';
const VISIBLE_KEY = '3dstreet.statusBar';

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

const isVisible = () => {
  const choice = read(VISIBLE_KEY);
  return choice ? choice === 'on' : read(GROUP_KEY) === 'status-bar';
};

export const useStatusBarStore = create((set) => ({
  visible: isVisible(),
  setVisible: (visible) => {
    write(VISIBLE_KEY, visible ? 'on' : 'off');
    posthog.capture('status_bar_toggled', { visible });
    set({ visible });
  }
}));

/**
 * 'status-bar' | 'control' | 'returning'. A coin of its own, not the
 * tutorial's, so the two can be told apart. `isReturning` is what the tutorial
 * decided (audience.js).
 */
export function assignStatusBarGroup(isReturning, random = Math.random) {
  let group = read(GROUP_KEY);
  if (!group) {
    group = isReturning
      ? 'returning'
      : random() < 0.5
        ? 'status-bar'
        : 'control';
    if (!write(GROUP_KEY, group)) group = 'returning';
  }
  useStatusBarStore.setState({ visible: isVisible() });
  return group;
}
