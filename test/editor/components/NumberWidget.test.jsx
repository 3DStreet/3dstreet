import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import NumberWidget from '@/editor/components/widgets/NumberWidget.jsx';

afterEach(cleanup);

function field(props) {
  const onChange = vi.fn();
  render(<NumberWidget name="n" value={1} onChange={onChange} {...props} />);
  const input = screen.getByRole('textbox');
  input.focus();
  return { input, onChange };
}

describe('NumberWidget', () => {
  it('commits a typed value when the next press is elsewhere, before that press can remove the field', () => {
    const { input, onChange } = field();
    fireEvent.change(input, { target: { value: '3' } });
    fireEvent.pointerDown(input);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.pointerDown(document.body);
    expect(onChange).toHaveBeenCalledExactlyOnceWith('n', 3);
  });

  it('commits 0 for a cleared field, or restores it with revertEmpty', () => {
    const plain = field();
    fireEvent.change(plain.input, { target: { value: '' } });
    fireEvent.blur(plain.input);
    expect(plain.onChange).toHaveBeenCalledWith('n', 0);
    cleanup();

    const { input, onChange } = field({ revertEmpty: true, min: 0.001 });
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe('1.000');
  });
});
