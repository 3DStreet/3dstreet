/** Escape closes the top dialog only, not the one it returns to. */
import { useState } from 'react';
import { flushSync } from 'react-dom';
import { describe, expect, it } from 'vitest';
import { act, render } from '@testing-library/react';
import Modal from '@/shared/components/Modal/Modal.jsx';

const App = () => {
  const [open, setOpen] = useState('signin');
  // A real key press lets React render between the two listeners; a scripted
  // one doesn't, so render at once.
  const back = () => flushSync(() => setOpen('screenshot'));
  return (
    <>
      <output>{String(open)}</output>
      <Modal isOpen={open === 'signin'} onClose={back}>
        <p>Sign in</p>
      </Modal>
      <Modal isOpen={open === 'screenshot'} onClose={() => setOpen(null)}>
        <p>Capture</p>
      </Modal>
    </>
  );
};

const escape = () => {
  const event = new KeyboardEvent('keyup', { keyCode: 27 });
  // jsdom counts it from another start than performance.now().
  Object.defineProperty(event, 'timeStamp', { value: performance.now() });
  document.dispatchEvent(event);
};

describe('Modal: Escape', () => {
  it('leaves open the dialog it returned to, until the next press', async () => {
    const { container } = render(<App />);
    const shown = () => container.querySelector('output').textContent;
    await act(async () => escape());
    expect(shown()).toBe('screenshot');
    await act(async () => escape());
    expect(shown()).toBe('null');
  });
});
