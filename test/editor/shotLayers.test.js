import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Shot layers (docs/shots.md): what a shot shows or hides while the shots
// play, over elements that keep their component values as A-Frame's do.
vi.stubGlobal('AFRAME', {
  utils: {
    styleParser: {
      parse: (s) =>
        Object.fromEntries(
          s
            .split(';')
            .map((p) => p.split(':').map((v) => v.trim()))
            .filter(([k]) => k)
        ),
      stringify: (o) =>
        Object.entries(o)
          .map(([k, v]) => `${k}: ${v}`)
          .join('; ')
    }
  }
});
const {
  applyShotLayers,
  clearShotLayers,
  hasShotLayers,
  isLayerShownByAuthor,
  savedComponentsOf
} = await import('@/aframe-components/play/shot-layers.js');

// An entity whose `visible` and `street-geo` read back as A-Frame parses them.
function entity(id, { visible = true, geo } = {}) {
  const el = document.createElement('a-entity');
  el.id = id;
  el.isEntity = true;
  const data = { visible, ...(geo && { 'street-geo': { ...geo } }) };
  el.getAttribute = (name) => data[name];
  el.hasAttribute = (name) => name in data;
  el.setAttribute = vi.fn((name, prop, value) => {
    if (name === 'street-geo') data[name] = { ...data[name], [prop]: value };
    else data[name] = prop;
  });
  document.body.append(el);
  return el;
}

let tiles;
let splat;
let hidden;

beforeEach(() => {
  tiles = entity('reference-layers', {
    geo: { maps: 'google3d', opacity: 60 }
  });
  splat = entity('splat');
  hidden = entity('option-b', { visible: false });
});

afterEach(() => {
  clearShotLayers();
  document.body.replaceChildren();
});

describe('shot layers', () => {
  it('hides the map by opacity and shows it at the author’s opacity', () => {
    applyShotLayers({ 'reference-layers': false, splat: true });
    expect(tiles.getAttribute('street-geo').opacity).toBe(0);
    expect(splat.getAttribute('visible')).toBe(true);
    applyShotLayers({ 'reference-layers': true, splat: false });
    expect(tiles.getAttribute('street-geo').opacity).toBe(60);
    expect(splat.getAttribute('visible')).toBe(false);
  });

  it('puts back what the next shot does not set, and everything at the end', () => {
    applyShotLayers({ splat: false, 'option-b': true });
    expect(hidden.getAttribute('visible')).toBe(true);
    applyShotLayers({ splat: false });
    expect(hidden.getAttribute('visible')).toBe(false);
    expect(splat.getAttribute('visible')).toBe(false);
    clearShotLayers();
    expect(splat.getAttribute('visible')).toBe(true);
    expect(hasShotLayers()).toBe(false);
  });

  it('remembers the author’s value across shots, not the last shot’s', () => {
    applyShotLayers({ 'option-b': true });
    applyShotLayers({ 'option-b': false });
    applyShotLayers({ 'option-b': true });
    expect(isLayerShownByAuthor(hidden)).toBe(false);
    clearShotLayers();
    expect(hidden.getAttribute('visible')).toBe(false);
  });

  it('shows a map the author faded out at full opacity', () => {
    tiles.setAttribute('street-geo', 'opacity', 0);
    applyShotLayers({ 'reference-layers': true });
    expect(tiles.getAttribute('street-geo').opacity).toBe(100);
    clearShotLayers();
    expect(tiles.getAttribute('street-geo').opacity).toBe(0);
  });

  it('skips layers that no longer exist, and a map not set up', () => {
    document.body.replaceChildren(entity('reference-layers'));
    expect(() =>
      applyShotLayers({ gone: false, 'reference-layers': false })
    ).not.toThrow();
    expect(hasShotLayers()).toBe(false);
  });

  it('saves the author’s values while a shot shows its own', () => {
    applyShotLayers({
      'reference-layers': false,
      splat: false,
      'option-b': true
    });
    expect(
      savedComponentsOf(tiles, {
        'street-geo': 'maps: google3d; opacity: 0'
      })
    ).toEqual({ 'street-geo': 'maps: google3d; opacity: 60' });
    expect(savedComponentsOf(splat, { visible: 'false', a: '1' })).toEqual({
      a: '1'
    });
    expect(savedComponentsOf(hidden, {})).toEqual({ visible: 'false' });
    const other = entity('other');
    const components = { visible: 'false' };
    expect(savedComponentsOf(other, components)).toBe(components);
  });

  it('leaves out an opacity back at its default when saving', () => {
    tiles.setAttribute('street-geo', 'opacity', 100);
    applyShotLayers({ 'reference-layers': false });
    expect(
      savedComponentsOf(tiles, { 'street-geo': 'maps: google3d; opacity: 0' })
    ).toEqual({ 'street-geo': 'maps: google3d' });
  });
});
