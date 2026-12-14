import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import { dialog } from '@shared/dialog';
import { dialogStore } from '@shared/dialog/dialogStore';

// The host mounts itself on first use, so these drive the real lazy-mount path.
// Returns the dialog's promise boxed: an async function returning it bare
// would wait for the dialog to settle.
async function open(promiseFactory) {
  const box = {};
  await act(async () => {
    box.promise = promiseFactory();
  });
  return box;
}

afterEach(async () => {
  await act(async () => dialog.cancelAll());
});

describe('dialog (#2192)', () => {
  it('never calls the native dialogs', async () => {
    const native = ['prompt', 'confirm', 'alert'].map((n) =>
      vi.spyOn(window, n).mockImplementation(() => {
        throw new Error(`${n}() is not supported.`);
      })
    );
    const { promise: p } = await open(() =>
      dialog.confirm({ message: 'Sure?' })
    );
    await act(async () => fireEvent.click(screen.getByText('Confirm')));
    await expect(p).resolves.toBe(true);
    native.forEach((spy) => expect(spy).not.toHaveBeenCalled());
    native.forEach((spy) => spy.mockRestore());
  });

  it('prompt resolves the trimmed value on Enter and focuses the input', async () => {
    const { promise: p } = await open(() =>
      dialog.prompt({ title: 'Import', label: 'URL', defaultValue: ' a ' })
    );
    const input = screen.getByLabelText('URL');
    expect(document.activeElement).toBe(input);
    await act(async () => fireEvent.keyDown(input, { key: 'Enter' }));
    await expect(p).resolves.toBe('a');
  });

  it('prompt resolves null on Escape, confirm resolves false', async () => {
    const { promise: p1 } = await open(() => dialog.prompt({ label: 'URL' }));
    await act(async () =>
      fireEvent.keyDown(screen.getByLabelText('URL'), { key: 'Escape' })
    );
    await expect(p1).resolves.toBeNull();

    const { promise: p2 } = await open(() =>
      dialog.confirm({ message: 'Delete?' })
    );
    await act(async () => fireEvent.click(screen.getByText('Cancel')));
    await expect(p2).resolves.toBe(false);
  });

  it('shows the validation error and keeps the dialog open', async () => {
    const { promise: p } = await open(() =>
      dialog.prompt({
        label: 'URL',
        defaultValue: 'nope',
        validate: (v) => v.startsWith('https://') || 'Enter a link'
      })
    );
    const input = screen.getByLabelText('URL');
    await act(async () => fireEvent.keyDown(input, { key: 'Enter' }));
    expect(screen.getByRole('alert').textContent).toBe('Enter a link');
    expect(dialogStore.getState().queue).toHaveLength(1);

    await act(async () =>
      fireEvent.change(input, { target: { value: 'https://x.test' } })
    );
    await act(async () => fireEvent.keyDown(input, { key: 'Enter' }));
    await expect(p).resolves.toBe('https://x.test');
  });

  it('requires a value unless required is false', async () => {
    const { promise: p } = await open(() => dialog.prompt({ label: 'Name' }));
    const input = screen.getByLabelText('Name');
    await act(async () => fireEvent.keyDown(input, { key: 'Enter' }));
    expect(screen.getByRole('alert')).toBeTruthy();
    await act(async () => fireEvent.keyDown(input, { key: 'Escape' }));
    await expect(p).resolves.toBeNull();
  });

  it('queues a second dialog until the first settles', async () => {
    const { promise: p1 } = await open(() =>
      dialog.alert({ message: 'first' })
    );
    const { promise: p2 } = await open(() =>
      dialog.alert({ message: 'second' })
    );
    expect(screen.queryByText('second')).toBeNull();
    await act(async () => fireEvent.click(screen.getByText('OK')));
    await expect(p1).resolves.toBeUndefined();
    expect(screen.getByText('second')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByText('OK')));
    await expect(p2).resolves.toBeUndefined();
  });

  it('keeps key and mouse events from reaching document listeners', async () => {
    const onKey = vi.fn();
    const onMouse = vi.fn();
    document.addEventListener('keyup', onKey);
    document.addEventListener('mousedown', onMouse);
    const { promise: p } = await open(() => dialog.prompt({ label: 'URL' }));
    const input = screen.getByLabelText('URL');
    fireEvent.keyUp(input, { key: 'Delete' });
    fireEvent.mouseDown(input);
    expect(onKey).not.toHaveBeenCalled();
    expect(onMouse).not.toHaveBeenCalled();
    document.removeEventListener('keyup', onKey);
    document.removeEventListener('mousedown', onMouse);
    await act(async () => fireEvent.keyDown(input, { key: 'Escape' }));
    await expect(p).resolves.toBeNull();
  });
});
