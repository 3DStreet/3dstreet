/* global describe, it */
import assert from 'assert';
import {
  assignGeneratorSlots,
  listGeneratorSlots
} from '../../src/tested/generator-slots.js';

const C = 'street-generated-clones';

describe('generator slots', function () {
  it('lists the bare name first, then numbers, then custom suffixes', function () {
    assert.deepStrictEqual(
      listGeneratorSlots(
        [
          `${C}__10`,
          `${C}__park`,
          `${C}__2`,
          'street-generated-stencil__1',
          C,
          `${C}__1`
        ],
        'clones'
      ),
      [C, `${C}__1`, `${C}__2`, `${C}__10`, `${C}__park`]
    );
  });

  it('uses __1, __2, ... on a segment without generators', function () {
    assert.deepStrictEqual(assignGeneratorSlots([], 'clones', 2), [
      `${C}__1`,
      `${C}__2`
    ]);
  });

  it('reuses existing names and adds new ones after them', function () {
    assert.deepStrictEqual(assignGeneratorSlots([C], 'clones', 2), [
      C,
      `${C}__2`
    ]);
    assert.deepStrictEqual(
      assignGeneratorSlots([`${C}__1`, `${C}__3`], 'clones', 3),
      [`${C}__1`, `${C}__3`, `${C}__4`]
    );
    assert.deepStrictEqual(assignGeneratorSlots([`${C}__2`], 'clones', 1), [
      `${C}__2`
    ]);
  });
});
