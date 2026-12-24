/**
 * The properties panel in a view-only scene (#2196): readable, sections open
 * and close, nothing changes.
 */
/* eslint-disable react/jsx-handler-names */
import { createPortal } from 'react-dom';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useStore from '@/store';
import Collapsible from '@/editor/components/Collapsible.jsx';
import { ViewOnlyGuard } from '@/editor/components/elements/ViewOnlyGuard.jsx';

const calls = {
  edit: vi.fn(),
  scrub: vi.fn(),
  key: vi.fn(),
  focus: vi.fn(),
  remove: vi.fn(),
  portal: vi.fn(),
  swatch: vi.fn()
};

const Panel = () => (
  <ViewOnlyGuard>
    <input
      aria-label="width"
      defaultValue="3"
      onChange={calls.edit}
      onMouseDown={calls.scrub}
      onKeyDown={calls.key}
    />
    <button onClick={calls.focus} data-view-only-ok>
      focus
    </button>
    <div onClick={calls.swatch}>swatch</div>
    <Collapsible>
      <div className="collapsible-header">
        section<button onClick={calls.remove}>remove</button>
      </div>
      <div>body</div>
    </Collapsible>
    {createPortal(
      <button onClick={calls.portal}>dialog</button>,
      document.body
    )}
  </ViewOnlyGuard>
);

const exercise = () => {
  fireEvent.mouseDown(screen.getByLabelText('width'));
  fireEvent.keyDown(screen.getByLabelText('width'), { key: 'ArrowUp' });
  fireEvent.click(screen.getByText('swatch'));
  fireEvent.click(screen.getByText('remove'));
  fireEvent.click(screen.getByText('focus'));
  fireEvent.click(screen.getByText('dialog'));
};

beforeEach(() => {
  Object.values(calls).forEach((fn) => fn.mockClear());
  useStore.setState({ viewOnly: null });
});
afterEach(() => {
  cleanup();
  useStore.setState({ viewOnly: null });
});

describe('ViewOnlyGuard', () => {
  it('leaves an editable scene alone', () => {
    render(<Panel />);
    exercise();
    for (const name of Object.keys(calls).filter((n) => n !== 'edit')) {
      expect(calls[name], name).toHaveBeenCalledTimes(1);
    }
    expect(screen.getByRole('group').title).toBe('');
  });

  it('blocks edits and keeps what only looks', () => {
    useStore.setState({ viewOnly: 'team-viewer' });
    render(<Panel />);
    exercise();
    for (const name of ['scrub', 'key', 'swatch', 'remove']) {
      expect(calls[name], name).not.toHaveBeenCalled();
    }
    expect(calls.focus).toHaveBeenCalledTimes(1);
    expect(calls.portal).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('group').title).toContain('viewer on this team');
  });

  it('still opens and closes sections, and lets focus move on', () => {
    useStore.setState({ viewOnly: 'team-viewer' });
    const { container } = render(<Panel />);
    fireEvent.click(screen.getByText('section'));
    expect(container.querySelector('.collapsible.collapsed')).toBeTruthy();
    fireEvent.keyDown(screen.getByLabelText('width'), { key: 'Tab' });
    expect(calls.key).toHaveBeenCalledTimes(1);
  });
});
