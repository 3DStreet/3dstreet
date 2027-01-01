import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import StripingControls from '@/editor/components/elements/StripingControls.jsx';

const NAME = 'street-generated-striping__1';
const length = { type: 'number', default: 0, min: 0 };
const base = {
  striping: 'dashed-stripe',
  side: 'left',
  facing: 0,
  color: '',
  dash: 0,
  gap: 0,
  width: 0.16,
  spacing: 0.12
};

let execute;
const show = (data) => {
  const entity = {};
  const view = render(
    <IntlProvider locale="en">
      <StripingControls
        entity={entity}
        name={NAME}
        data={{ ...base, ...data }}
      />
    </IntlProvider>
  );
  return {
    ...view,
    field: (name) => view.container.querySelector(`[id="${NAME}:${name}"]`),
    pick: (label) => {
      fireEvent.keyDown(view.getAllByRole('combobox')[0], { key: 'ArrowDown' });
      fireEvent.click(view.getByRole('option', { name: label }));
    }
  };
};
// The properties the one undo step wrote.
const written = () => {
  expect(execute).toHaveBeenCalledTimes(1);
  const [command, writes] = execute.mock.calls[0];
  expect(command).toBe('multi');
  return Object.fromEntries(writes.map(([, w]) => [w.property, w.value]));
};

beforeEach(() => {
  execute = vi.fn();
  const three = window.THREE;
  window.THREE = three || {
    Color: class {
      set(v) {
        this.v = v;
        return this;
      }
      getHexString() {
        return this.v.slice(1);
      }
    }
  };
  window.AFRAME = {
    ...window.AFRAME,
    INSPECTOR: { execute },
    components: {
      'street-generated-striping': {
        schema: { dash: length, gap: length, width: length, spacing: length }
      }
    }
  };
});
afterEach(cleanup);

describe('StripingControls', () => {
  it('shows the rows the line has, with the lengths of its style', () => {
    const { field } = show();
    expect(field('dash').value).toMatch(/^2(\.0+)?$/);
    expect(field('gap').value).toMatch(/^4(\.0+)?$/);
    expect(field('spacing')).toBe(null);
    cleanup();
    const double = show({ striping: 'solid-doubleyellow' });
    expect(double.field('spacing')).not.toBe(null);
    expect(double.field('dash')).toBe(null);
    cleanup();
    expect(show({ striping: 'none' }).field('color')).toBe(null);
  });

  it('keeps the color when another line is picked, in one step', () => {
    show({ striping: 'solid-stripe-yellow' }).pick('Double');
    expect(written()).toEqual({ striping: 'solid-doubleyellow' });
  });

  it('keeps a color no style name has beside the name', () => {
    show({ striping: 'solid-stripe-yellow' }).pick('Dashed');
    expect(written()).toEqual({ striping: 'dashed-stripe', color: '#f7d117' });
  });

  it('waits for a whole color while one is typed', () => {
    const { field } = show({ striping: 'solid-stripe-yellow' });
    for (const text of ['', '#', '#0', '#00ff0']) {
      fireEvent.change(field('color'), { target: { value: text } });
      fireEvent.keyUp(field('color'));
    }
    expect(execute).not.toHaveBeenCalled();
    expect(field('color').value).toBe('#00ff0');
    fireEvent.change(field('color'), { target: { value: '#00ff00' } });
    fireEvent.keyUp(field('color'));
    expect(written()).toEqual({ striping: 'solid-stripe', color: '#00ff00' });
  });

  it('shows changed dashes as custom, and picking a line resets them', () => {
    const view = show({ dash: 3 });
    expect(view.getByText('Custom dashes')).toBeTruthy();
    view.pick('Dashed');
    expect(written()).toEqual({ dash: 0 });
  });

  it('shows a line facing 180 as it is painted, and keeps it on recolor', () => {
    const view = show({ striping: 'solid-dashed', facing: 180 });
    expect(view.getByText('Dashed + solid')).toBeTruthy();
    fireEvent.click(view.getByRole('button', { name: 'Road yellow' }));
    expect(written()).toEqual({
      striping: 'solid-dashed-yellow-mirror',
      facing: 0
    });
  });
});
