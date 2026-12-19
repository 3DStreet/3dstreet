import { describe, it, expect } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { installTranslateGuard } from '@shared/utils/translateGuard';

// Mimic what Edge/Chrome translation does: move each text node React owns
// into a <font> wrapper, so React's parent pointer goes stale.
function translatePage(container) {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const texts = [];
  while (walker.nextNode()) texts.push(walker.currentNode);
  for (const text of texts) {
    const font = document.createElement('font');
    text.parentNode.replaceChild(font, text);
    font.appendChild(text);
  }
}

const view = (on) => (
  <div>
    <b>Account</b>
    {on ? 'Sign in' : null}
  </div>
);

describe('translateGuard', () => {
  it('keeps React rendering after a page translator rewraps its text', () => {
    installTranslateGuard();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => root.render(view(true)));

    translatePage(container);

    // Without the guard React's removeChild throws NotFoundError here.
    expect(() => act(() => root.render(view(false)))).not.toThrow();
    act(() => root.render(view(true)));
    expect(container.textContent).toContain('Sign in');
    act(() => root.unmount());
    container.remove();
  });

  it('inserts new siblings before translated text wrappers instead of dropping them', () => {
    installTranslateGuard();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const beforeText = (showFirst, showSecond) => (
      <div>
        {showSecond ? <span data-testid="second">Second</span> : null}
        {showFirst ? <span data-testid="first">First</span> : null}
        Account
      </div>
    );
    act(() => root.render(beforeText(false, false)));

    translatePage(container);

    act(() => root.render(beforeText(true, false)));
    const first = container.querySelector('[data-testid="first"]');
    expect(first).not.toBeNull();
    expect(first.isConnected).toBe(true);
    expect(container.textContent).toBe('FirstAccount');

    act(() => root.render(beforeText(true, true)));
    const second = container.querySelector('[data-testid="second"]');
    expect(second).not.toBeNull();
    expect(container.textContent).toBe('SecondFirstAccount');

    act(() => root.unmount());
    container.remove();
  });

  it('leaves ordinary DOM calls unchanged', () => {
    installTranslateGuard();
    const parent = document.createElement('div');
    const a = document.createElement('span');
    const b = document.createElement('span');
    parent.appendChild(a);
    parent.insertBefore(b, a);
    expect(parent.firstChild).toBe(b);
    expect(parent.removeChild(a)).toBe(a);
    expect(parent.childNodes).toHaveLength(1);
  });
});
