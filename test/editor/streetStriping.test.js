import { describe, expect, it } from 'vitest';
import { LINE_PRESETS } from '@/tested/paint-line.js';
import {
  STRIPING_STYLES,
  resolveStriping,
  stripingFor
} from '@/tested/street-striping.js';

const resolve = (striping, extra) =>
  resolveStriping({ striping, dash: 0, gap: 0, color: '', ...extra });

describe('striping styles', () => {
  it('keeps every name saved in existing scenes, as the line it was', () => {
    const saved = {
      'solid-stripe': ['solid', '#ffffff'],
      'solid-stripe-yellow': ['solid', '#f7d117'],
      'dashed-stripe': ['dashed', '#ffffff', 2, 4],
      'short-dashed-stripe': ['dashed', '#ffffff', 1, 2],
      'short-dashed-stripe-yellow': ['dashed', '#f7d117', 1, 2],
      'solid-doubleyellow': ['double', '#f7d117'],
      'solid-dashed': ['solid-dashed', '#ffffff', 2, 4],
      'solid-dashed-yellow': ['solid-dashed', '#f7d117', 2, 4],
      'solid-dashed-yellow-mirror': ['dashed-solid', '#f7d117', 2, 4]
    };
    for (const [name, [pattern, color, dash, gap]] of Object.entries(saved)) {
      expect(STRIPING_STYLES).toContain(name);
      const line = resolve(name);
      expect([line.pattern, line.color, line.dash, line.gap]).toEqual([
        pattern,
        color,
        dash,
        gap
      ]);
    }
    expect(STRIPING_STYLES).toContain('none');
    expect(STRIPING_STYLES).toContain('hatched');
  });

  it('is not a line for none, hatched and unknown names', () => {
    for (const name of ['none', 'hatched', '', 'nope']) {
      expect(resolve(name)).toBe(null);
    }
  });

  it('draws the old importer\'s "solid" as a solid stripe, but never offers it', () => {
    expect(resolve('solid')).toEqual(resolve('solid-stripe'));
    expect(STRIPING_STYLES).not.toContain('solid');
  });

  it('swaps the sides of a mixed line when facing 180', () => {
    expect(resolve('solid-dashed', { facing: 180 }).line).toBe('dashed-solid');
    expect(resolve('solid-dashed', { facing: -180 }).line).toBe('dashed-solid');
    expect(resolve('solid-dashed', { facing: 0 }).line).toBe('solid-dashed');
    expect(resolve('dashed-stripe', { facing: 180 }).line).toBe('dashed');
  });

  it('reads overrides, and calls changed dashes custom', () => {
    const line = resolve('dashed-stripe', { dash: 3, gap: 9, color: '#00f' });
    expect(line).toMatchObject({
      dash: 3,
      gap: 9,
      dashStart: 4.5,
      color: '#00f',
      custom: true
    });
    expect(resolve('dashed-stripe', { dash: 2 }).custom).toBe(false);
    expect(resolve('solid-stripe', { dash: 3 }).custom).toBe(false);
  });

  it('has a style for every line, and keeps a color only when it must', () => {
    for (const id of Object.keys(LINE_PRESETS)) {
      for (const color of ['#ffffff', '#f7d117', '#0000ff']) {
        const picked = stripingFor(id, color);
        const line = resolve(picked.striping, picked);
        expect([line.line, line.color]).toEqual([id, color]);
      }
    }
    expect(stripingFor('double', '#F7D117')).toEqual({
      striping: 'solid-doubleyellow',
      color: ''
    });
  });
});
