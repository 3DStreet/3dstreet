/** AI tools in a view-only scene (#2196). */
import { afterEach, beforeEach, expect, it } from 'vitest';
import useStore from '@/store';
import { assertToolAllowed } from '@/editor/lib/viewOnlyTools.js';

beforeEach(() =>
  useStore.setState({
    viewOnly: 'locked',
    isInspectorEnabled: true,
    editLock: { status: 'other', holderName: 'alex' }
  })
);
afterEach(() => useStore.setState({ viewOnly: null }));

it('refuses a tool that edits, with the reason', () => {
  expect(() => assertToolAllowed('entityUpdate')).toThrow(
    /entityUpdate refused.*alex is editing/
  );
});

it('refuses it in the viewer too, where the Console agent can still be running', () => {
  useStore.setState({ isInspectorEnabled: false });
  expect(() => assertToolAllowed('entityUpdate')).toThrow(/refused/);
});

it('allows the ones that save a copy, open a scene or take a picture', () => {
  for (const name of [
    'saveScene',
    'loadScene',
    'takeSnapshot',
    'requestRender'
  ]) {
    expect(() => assertToolAllowed(name)).not.toThrow();
  }
});

it('allows everything in an editable scene', () => {
  useStore.setState({ viewOnly: null });
  expect(() => assertToolAllowed('entityUpdate')).not.toThrow();
});
