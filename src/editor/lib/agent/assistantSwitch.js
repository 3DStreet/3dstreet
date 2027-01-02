/**
 * Is the Console's AI assistant on? `/assistant off` turns it off on this
 * device: then everything typed in the Console is a command
 * (docs/console-commands.md) and nothing is sent to an AI. Signed out it is
 * never on, as a request needs an account.
 */
import { create } from 'zustand';

const KEY = '3dstreet.console.assistant';

function readIsOff() {
  try {
    return window.localStorage.getItem(KEY) === 'off';
  } catch {
    return false; // storage is blocked
  }
}

export const useAssistantSwitch = create(() => ({ isOff: readIsOff() }));

export function setAssistantOn(on) {
  try {
    if (on) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, 'off');
  } catch {
    // Storage is blocked: the switch holds until the page is reloaded.
  }
  useAssistantSwitch.setState({ isOff: !on });
}
