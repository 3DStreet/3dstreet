import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import NumberWidget from '@/editor/components/widgets/NumberWidget.jsx';

// Clearing a number field and pressing Enter commits zero (#2188), clamped to
// the field's range; a sentinel field (allowEmpty) keeps its own meaning.
function field(props) {
  const onChange = vi.fn();
  const { container } = render(
    <NumberWidget name="x" onChange={onChange} {...props} />
  );
  return { input: container.querySelector('input'), onChange };
}

function clearAndEnter(input) {
  fireEvent.change(input, { target: { value: '' } });
  fireEvent.keyDown(input, { keyCode: 13 });
  fireEvent.blur(input);
}

describe('NumberWidget with a cleared field', () => {
  it('commits 0 instead of reverting to the previous value', () => {
    const { input, onChange } = field({ value: 3.5 });
    clearAndEnter(input);
    expect(onChange).toHaveBeenCalledWith('x', 0);
    expect(input.value).toBe('0.000');
  });

  it('clamps the 0 to the field minimum', () => {
    const { input, onChange } = field({ value: 3, min: 0.5 });
    clearAndEnter(input);
    expect(onChange).toHaveBeenCalledWith('x', 0.5);
  });

  it('still commits the sentinel for an allowEmpty field', () => {
    const { input, onChange } = field({
      value: 2,
      allowEmpty: true,
      emptyValue: -1
    });
    clearAndEnter(input);
    expect(onChange).toHaveBeenCalledWith('x', -1);
  });

  it('still reverts a non-numeric entry', () => {
    const { input, onChange } = field({ value: 2 });
    fireEvent.change(input, { target: { value: 'abc' } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenCalledWith('x', 2);
  });
});
