import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));

import {
  assignStatusBarGroup,
  useStatusBarStore
} from '@/editor/lib/statusBar/statusBarStore.js';
import { statusFor } from '@/editor/components/elements/StatusBar/statusFor.js';
import { actions } from '@/editor/components/elements/StatusBar/messages.js';

const visible = () => useStatusBarStore.getState().visible;

beforeEach(() => localStorage.clear());

describe('who sees the status bar', () => {
  it('shows it to half of new devices, and keeps the group', () => {
    expect(assignStatusBarGroup(false, () => 0.1)).toBe('status-bar');
    expect(visible()).toBe(true);
    expect(assignStatusBarGroup(false, () => 0.9)).toBe('status-bar');
    localStorage.clear();
    expect(assignStatusBarGroup(false, () => 0.9)).toBe('control');
    expect(visible()).toBe(false);
  });

  it('leaves returning devices without it until they turn it on', () => {
    expect(assignStatusBarGroup(true, () => 0)).toBe('returning');
    expect(visible()).toBe(false);
    useStatusBarStore.getState().setVisible(true);
    assignStatusBarGroup(true);
    expect(visible()).toBe(true);
  });

  it('stays off once turned off', () => {
    assignStatusBarGroup(false, () => 0);
    useStatusBarStore.getState().setVisible(false);
    assignStatusBarGroup(false);
    expect(visible()).toBe(false);
  });
});

describe('what the status bar says', () => {
  const say = (state) =>
    statusFor({
      tool: 'select',
      mode: 'easy',
      selected: false,
      hover: null,
      isLane: false,
      canMove: true,
      ...state
    });

  it('puts the tool first, then what a click selects, then the gizmo', () => {
    expect(say({ tool: 'hand', hover: 'other' })).toBe('hand');
    expect(say({ tool: 'shape', selected: true })).toBe('shape');
    expect(say({ selected: true, hover: 'other' })).toBe('clickSelect');
    expect(say({ selected: true, hover: 'selected' })).toBe('dragEasy');
    expect(say({ selected: true, hover: 'group' })).toBe('clickOpenGroup');
    expect(say({ selected: true, mode: 'rotate' })).toBe('dragRotate');
    expect(say({})).toBe('idle');
  });

  it('never offers a move the selection refuses', () => {
    expect(say({ selected: true, canMove: false })).toBe('fixed');
    expect(say({ selected: true, canMove: false, isLane: true })).toBe(
      'dragLane'
    );
  });

  it('has a text for every answer', () => {
    for (const tool of ['select', 'hand', 'shape']) {
      for (const mode of ['easy', 'translate', 'rotate', 'scale', 'off']) {
        for (const hover of [null, 'other', 'selected', 'group']) {
          for (const selected of [true, false]) {
            expect(actions[say({ tool, mode, hover, selected })]).toBeTruthy();
          }
        }
      }
    }
  });
});
