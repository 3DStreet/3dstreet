import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { History } from '@/editor/lib/history.js';
import { resolveCommand } from '@/editor/lib/resolveCommand.js';
import CommonComponents from '@/editor/components/elements/CommonComponents.jsx';
import { entity, group, scene } from '../lib/groups/_groupFixtures.js';

// The Transform section as the editor renders it: real rows and widgets, the
// real guard and History running the real entityupdate command, over entities
// built without A-Frame.

const HINT =
  'Position describes the group origin. On-canvas movement and rotation controls use the group center, which is distinct from the origin.';

let sceneEl;
let root;
let editor;
let executed;
let refusals;

// The single-property vec3 component A-Frame registers for position, rotation
// and scale, reduced to what the row and the command read.
function vec3Component(fill) {
  return {
    isSingleProperty: true,
    schema: {
      type: 'vec3',
      default: { x: fill, y: fill, z: fill },
      stringify: (v) => (typeof v === 'string' ? v : `${v.x} ${v.y} ${v.z}`)
    }
  };
}

beforeEach(() => {
  localStorage.clear();
  sceneEl = scene();
  root = entity(sceneEl);
  root.id = 'street-container';
  editor = { config: {}, selectedEntity: null, selectEntity: vi.fn() };
  editor.history = new History(editor);
  executed = [];
  refusals = [];
  editor.execute = (type, payload) => {
    executed.push([type, payload]);
    const r = resolveCommand(type, payload);
    if (r.refusal) {
      refusals.push(r.refusal);
      return;
    }
    editor.history.execute(new r.Cmd(editor, r.payload));
  };
  vi.stubGlobal('AFRAME', {
    components: {
      position: vec3Component(0),
      rotation: vec3Component(0),
      scale: vec3Component(1)
    },
    INSPECTOR: editor
  });
});

afterEach(() => {
  sceneEl.remove();
  vi.unstubAllGlobals();
  localStorage.clear();
});

let ids = 0;

function show(el, messages = {}) {
  el.id = `panel-${++ids}`;
  // A-Frame answers a scale read from the live object; the fixture reads the attribute.
  if (!el.hasAttribute('scale')) el.setAttribute('scale', '1 1 1');
  return render(
    <IntlProvider locale="en" messages={messages} onError={() => {}}>
      <CommonComponents entity={el} />
    </IntlProvider>
  );
}

function scaleRow() {
  return screen.getByText('scale').closest('.propertyRow');
}

function scaleField(axis) {
  return within(scaleRow())
    .getByText(axis)
    .closest('.inputBlock')
    .querySelector('input');
}

function typeInto(input, text) {
  fireEvent.change(input, { target: { value: text } });
  fireEvent.blur(input);
}

describe('help under a group in the Transform section', () => {
  it('shows the sentence through its react-intl id for a group and not for an ordinary item', () => {
    const g = group(root);
    const { unmount } = show(g, {
      'sidebar.groupOriginHint': 'translated hint'
    });
    expect(screen.getByText('translated hint')).toBeTruthy();
    unmount();

    show(g);
    expect(screen.getByText(HINT)).toBeTruthy();
    unmount();
  });

  it('is absent for an ordinary entity', () => {
    show(entity(root));
    expect(screen.queryByText(HINT)).toBeNull();
    expect(document.querySelector('.group-origin-hint')).toBeNull();
  });
});

describe('the Transform section of a group', () => {
  it('shows position and rotation rows and no scale row (fails if the scale row is gated on the attribute alone)', () => {
    show(group(root));
    expect(screen.getByText('position')).toBeTruthy();
    expect(screen.getByText('rotation')).toBeTruthy();
    expect(screen.queryByText('scale')).toBeNull();
    expect(screen.queryByTestId('vec3-link')).toBeNull();
  });
});

describe('the Transform section of an ordinary entity', () => {
  it('keeps the link toggle, editable fields and linked scaling', () => {
    const el = entity(root);
    show(el);

    expect(document.querySelector('.group-origin-hint')).toBeNull();
    expect(scaleField('x').readOnly).toBe(false);
    expect(screen.getByTestId('vec3-link').getAttribute('aria-pressed')).toBe(
      'true'
    );

    typeInto(scaleField('x'), '2');
    expect(el.getAttribute('scale')).toEqual({ x: 2, y: 2, z: 2 });
    expect(refusals).toEqual([]);
  });

  it('unlinks for one edit when the toggle is used, then scales one axis alone', () => {
    const el = entity(root);
    show(el);

    fireEvent.click(screen.getByTestId('vec3-link'));
    typeInto(scaleField('y'), '4');
    expect(el.getAttribute('scale')).toEqual({ x: 1, y: 4, z: 1 });
    expect(refusals).toEqual([]);
  });

  it('links by default from the values, with no stored preference (#2188)', () => {
    // A preference left behind by the old stored toggle is ignored.
    localStorage.setItem('vec3ScaleLinked', 'false');
    const el = entity(root, { scale: [2, 2, 2] });
    el.setAttribute('scale', '2 2 2');
    show(el);

    expect(screen.getByTestId('vec3-link').getAttribute('aria-pressed')).toBe(
      'true'
    );
    typeInto(scaleField('x'), '3');
    expect(el.getAttribute('scale')).toEqual({ x: 3, y: 3, z: 3 });
  });

  it('is unlinked while the axes differ and relinks once they are equal again', () => {
    const el = entity(root, { scale: [1, 2, 1] });
    el.setAttribute('scale', '1 2 1');
    // The panel reads scale from the object3D; keep it in step with writes,
    // as A-Frame does, so the widget sees each committed value.
    const set = el.setAttribute;
    el.setAttribute = (name, value) => {
      set(name, value);
      if (name === 'scale') {
        const v = el.getAttribute('scale');
        el.object3D.scale.set(v.x, v.y, v.z);
      }
    };
    show(el);

    const link = screen.getByTestId('vec3-link');
    expect(link.getAttribute('aria-pressed')).toBe('false');
    expect(link.disabled).toBe(true);

    typeInto(scaleField('y'), '1');
    expect(el.getAttribute('scale')).toEqual({ x: 1, y: 1, z: 1 });
    expect(link.getAttribute('aria-pressed')).toBe('true');

    typeInto(scaleField('z'), '5');
    expect(el.getAttribute('scale')).toEqual({ x: 5, y: 5, z: 5 });
  });
});
