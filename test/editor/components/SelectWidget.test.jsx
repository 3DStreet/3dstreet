import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import SelectWidget from '@/editor/components/widgets/SelectWidget.jsx';

afterEach(cleanup);

const highlighted = () =>
  document.querySelector('.select__option--is-focused')?.textContent;

describe('SelectWidget menu', () => {
  it('opens on the current value, and stays there when the parent renders', () => {
    // A new array each time, as a caller building its options inline passes.
    const widget = () => (
      <SelectWidget
        name="p"
        options={['day', 'night', 'cloudy']}
        value="cloudy"
      />
    );
    const { rerender } = render(widget());
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowDown' });
    expect(highlighted()).toBe('cloudy');
    rerender(widget());
    expect(highlighted()).toBe('cloudy');
  });
});
