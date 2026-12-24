import { beforeAll, describe, expect, it, vi } from 'vitest';
import { elFactory } from './helpers.js';

// managedStreetUpdate's update-segment (SegmentUpdateCommand) must change the
// generator it was given, not add another beside it (#2303). The editor's Add
// menu creates `street-generated-clones` without a suffix, while updates used
// to write `__1`: the old row stayed on screen and the export hid it.
let SegmentUpdateCommand;
let cloneEntityImpl;

beforeAll(async () => {
  window.AFRAME_ASYNC = true;
  await import('aframe');
  window.STREET = window.STREET || {};
  window.STREET.utils = window.STREET.utils || {};
  await import('../../src/aframe-components/street-segment.js');
  await import('../../src/aframe-components/street-generated-clones.js');
  await import('../../src/aframe-components/street-generated-stencil.js');
  await import('../../src/aframe-components/street-generated-striping.js');
  await import('../../src/aframe-components/street-generated-pedestrians.js');
  await import('../../src/aframe-components/street-generated-rail.js');
  await import('../../src/aframe-components/managed-street.js');
  ({ SegmentUpdateCommand } =
    await import('../../src/editor/lib/commands/SegmentUpdateCommand.js'));
  ({ cloneEntityImpl } = await import('../../src/editor/lib/entity.jsx'));
  window.AFRAME.emitReady();
});

const PLASTIC = 'temporary-jersey-barrier-plastic';
const CONCRETE = 'temporary-jersey-barrier-concrete';
const BARE = 'street-generated-clones';

const parkingOf = (street) =>
  [...street.children].find(
    (el) => el.getAttribute('street-segment')?.type === 'parking-lane'
  );
const readClones = (street) =>
  window.STREET.utils
    .getManagedStreetJSON(street)
    .segments.find((s) => s.type === 'parking-lane').generated.clones;
const placedModels = (street) =>
  [...parkingOf(street).children]
    .filter((el) => el.getAttribute('data-parent-component')?.startsWith(BARE))
    .map((el) => el.getAttribute('mixin'));
const row = (model) => Array(10).fill(model);

async function whenReady(street) {
  await vi.waitFor(
    () => {
      expect(parkingOf(street)?.hasLoaded).toBe(true);
      expect(placedModels(street)).toHaveLength(10);
    },
    { timeout: 10000 }
  );
  return street;
}

// A street whose barrier row is on the component `slot`.
async function createStreet(slot) {
  const street = await elFactory();
  const segment = document.createElement('a-entity');
  segment.setAttribute('data-layer-name', 'Parking');
  segment.setAttribute(
    'street-segment',
    'type: parking-lane; width: 2.4; length: 30; direction: none'
  );
  segment.setAttribute(
    slot,
    `mode: fixed; spacing: 3; modelsArray: ${PLASTIC}`
  );
  segment.setAttribute(
    'street-generated-striping__1',
    'striping: solid-stripe'
  );
  street.setAttribute('managed-street', 'length: 30; synchronize: false');
  street.appendChild(segment);
  return whenReady(street);
}

async function duplicate(street) {
  const copy = cloneEntityImpl(street).cloneNode(true);
  street.parentNode.appendChild(copy);
  return whenReady(copy);
}

function swapToConcrete(street) {
  const clones = structuredClone(readClones(street));
  clones[0].modelsArray = CONCRETE;
  const command = new SegmentUpdateCommand(null, {
    entity: parkingOf(street),
    segment: { generated: { clones } }
  });
  command.execute();
  return command;
}

function expectRow(street, model) {
  expect(placedModels(street)).toEqual(row(model));
  expect(readClones(street).map((c) => c.modelsArray)).toEqual([model]);
}

describe.each([BARE, `${BARE}__1`, `${BARE}__2`])(
  'swapping the model of %s',
  (slot) => {
    it('replaces the row, and undo and redo follow', async () => {
      const street = await createStreet(slot);
      const striping = structuredClone(
        parkingOf(street).getAttribute('street-generated-striping__1')
      );
      const command = swapToConcrete(street);
      expectRow(street, CONCRETE);
      command.undo();
      expectRow(street, PLASTIC);
      command.execute();
      expectRow(street, CONCRETE);
      expect(
        parkingOf(street).getAttribute('street-generated-striping__1')
      ).toEqual(striping);
    });

    it('changes a duplicated street only, and survives a reload', async () => {
      const source = await createStreet(slot);
      const copy = await duplicate(source);
      swapToConcrete(copy);
      expectRow(copy, CONCRETE);
      expectRow(source, PLASTIC);
      // Same markup-only copy a saved scene is rebuilt from.
      expectRow(await duplicate(copy), CONCRETE);
    });
  }
);

it('reads back a bare generator and __1 as two entries', async () => {
  const street = await createStreet(BARE);
  parkingOf(street).setAttribute(
    `${BARE}__1`,
    `mode: single; modelsArray: ${CONCRETE}`
  );
  expect(readClones(street).map((c) => c.modelsArray)).toEqual([
    PLASTIC,
    CONCRETE
  ]);
});
