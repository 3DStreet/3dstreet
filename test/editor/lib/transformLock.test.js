import { describe, expect, it } from 'vitest';
import { refuseGuardedTransform } from '@/editor/lib/transformGuard.js';
import { NOT_LOCKED_SELECTOR } from '@/editor/lib/transformLock.js';

// Items held in place (#2278, docs/plan-layers.md): an image the user locked,
// and a plan pinned to the map.

function element(...attributes) {
  const el = document.createElement('div');
  for (const name of attributes) el.setAttribute(name, '');
  return el;
}

const update = (entity, component, value) => [
  'entityupdate',
  { entity, component, value }
];

describe.each(['transform-lock', 'plan-layer'])('an item with %s', (lock) => {
  it.each([
    ['position', '1 0 0'],
    ['rotation', '0 45 0'],
    ['scale', '2 2 2']
  ])('refuses a %s write', (component, value) => {
    const el = element(lock);
    expect(
      refuseGuardedTransform(...update(el, component, value))
    ).toBeTruthy();
    expect(
      refuseGuardedTransform('componentremove', { entity: el, component })
    ).toBeTruthy();
    expect(
      refuseGuardedTransform('multi', [
        update(element(), component, value),
        update(el, component, value)
      ])
    ).toBeTruthy();
  });

  it('can still be edited otherwise and deleted', () => {
    const el = element(lock);
    document.body.append(el);
    expect(
      refuseGuardedTransform(...update(el, 'material', { opacity: 0.5 }))
    ).toBeNull();
    expect(refuseGuardedTransform('entityremove', el)).toBeNull();
    el.remove();
  });

  it('lets viewport clicks through', () => {
    expect(element(lock).matches(`div${NOT_LOCKED_SELECTOR}`)).toBe(false);
    expect(element().matches(`div${NOT_LOCKED_SELECTOR}`)).toBe(true);
  });
});

it('a lock can be taken off', () => {
  expect(
    refuseGuardedTransform('componentremove', {
      entity: element('transform-lock'),
      component: 'transform-lock'
    })
  ).toBeNull();
});
