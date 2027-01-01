import { beforeAll, describe, expect, it, vi } from 'vitest';
import { elFactory } from './helpers.js';

// Hatched-as-generator (#1728) and auto-striping-on-edit (#1720) coverage:
// - `surface: hatched` json-blobs migrate to a full-width
//   street-generated-striping treatment that crops to the segment width
// - the divider type preset produces hatching via the generator
// - dividers get an auto edge stripe against adjacent lanes
// - separator stripes recompute when a segment's type or direction changes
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
  window.AFRAME.emitReady();
});

const laneSegment = (name, direction, overrides = {}) => ({
  name,
  type: 'drive-lane',
  width: 3,
  elevation: 0,
  direction,
  color: '#ffffff',
  surface: 'asphalt',
  ...overrides
});

async function createManagedStreet(streetObject, expectations) {
  const el = await elFactory();
  el.setAttribute('managed-street', {
    sourceType: 'json-blob',
    sourceValue: JSON.stringify(streetObject),
    synchronize: true
  });
  await vi.waitFor(
    () => {
      const segments = el.querySelectorAll('[street-segment]');
      expect(segments).toHaveLength(streetObject.segments.length);
      segments.forEach((segment) => expect(segment.hasLoaded).toBe(true));
      expectations(el);
    },
    { timeout: 10000 }
  );
  return el;
}

const segmentByName = (el, name) =>
  el.querySelector(`[data-layer-name="${name}"]`);

describe('hatched surface migration on json-blob import', () => {
  it('converts a hatched divider to asphalt plus a width-cropping striping treatment', async () => {
    const el = await createManagedStreet(
      {
        name: 'Hatched Migration',
        length: 40,
        segments: [
          laneSegment('Drive In', 'inbound'),
          {
            name: 'Divider',
            type: 'divider',
            width: 1,
            elevation: 0,
            direction: 'none',
            color: '#ffffff',
            surface: 'hatched'
          },
          laneSegment('Drive Out', 'outbound')
        ]
      },
      (streetEl) => {
        const divider = segmentByName(streetEl, 'Divider');
        expect(divider.getAttribute('street-segment').surface).toBe('asphalt');
        expect(
          divider.components['street-generated-striping__2']
        ).toBeDefined();
      }
    );

    const divider = segmentByName(el, 'Divider');
    // the migration must not suppress the auto separator on the divider's
    // left edge: separator in __1, the migrated hatch in __2
    expect(
      divider.components['street-generated-striping__1'].data.striping
    ).toBe('solid-stripe');
    const striping = divider.components['street-generated-striping__2'];
    expect(striping.data.striping).toBe('hatched');

    // the hatch plane spans the full segment width, centered on the segment
    await vi.waitFor(() => {
      expect(striping.createdEntities).toHaveLength(1);
      const plane = striping.createdEntities[0];
      expect(plane.getAttribute('geometry').width).toBe(1);
      expect(plane.getAttribute('position').x).toBe(0);
    });

    // the texture tiles at a fixed 4m period in both axes (crops to width
    // instead of stretching across it)
    const material = striping.createdEntities[0].getAttribute('material');
    expect(material.repeat.x).toBeCloseTo(1 / 4, 5);
    expect(material.repeat.y).toBeCloseTo(40 / 4, 5);
  });

  it('gives an un-hatched divider an auto edge stripe against adjacent lanes', async () => {
    const el = await createManagedStreet(
      {
        name: 'Divider Edge Stripe',
        length: 40,
        segments: [
          laneSegment('Drive In', 'inbound'),
          {
            name: 'Median',
            type: 'divider',
            width: 1,
            elevation: 0,
            direction: 'none',
            color: '#ffffff',
            surface: 'asphalt'
          },
          laneSegment('Drive Out', 'outbound')
        ]
      },
      (streetEl) => {
        expect(
          segmentByName(streetEl, 'Median').components[
            'street-generated-striping__1'
          ]
        ).toBeDefined();
        expect(
          segmentByName(streetEl, 'Drive Out').components[
            'street-generated-striping__1'
          ]
        ).toBeDefined();
      }
    );

    // solid edge stripes on both divider edges (parity with the streetmix
    // importer's getSeparatorMixinId)
    expect(
      segmentByName(el, 'Median').components['street-generated-striping__1']
        .data.striping
    ).toBe('solid-stripe');
    expect(
      segmentByName(el, 'Drive Out').components['street-generated-striping__1']
        .data.striping
    ).toBe('solid-stripe');
  });
});

describe('auto-striping on segment edits', () => {
  const twoLanes = (secondDirection) => ({
    name: 'Two Lanes',
    length: 40,
    segments: [
      laneSegment('Lane A', 'inbound'),
      laneSegment('Lane B', secondDirection)
    ]
  });

  const laneBStriping = (el) =>
    segmentByName(el, 'Lane B').components['street-generated-striping__1'];

  it('updates the separator when a direction flip creates opposing lanes', async () => {
    const el = await createManagedStreet(twoLanes('inbound'), (streetEl) => {
      expect(laneBStriping(streetEl)).toBeDefined();
    });
    // same type, same direction → dashed
    expect(laneBStriping(el).data.striping).toBe('dashed-stripe');

    segmentByName(el, 'Lane B').setAttribute(
      'street-segment',
      'direction',
      'outbound'
    );
    expect(laneBStriping(el).data.striping).toBe('solid-doubleyellow');
  });

  it('adds a divider edge stripe alongside the preset hatch on type change', async () => {
    const el = await createManagedStreet(twoLanes('outbound'), (streetEl) => {
      expect(laneBStriping(streetEl)).toBeDefined();
    });
    expect(laneBStriping(el).data.striping).toBe('solid-doubleyellow');

    const laneB = segmentByName(el, 'Lane B');
    laneB.setAttribute('street-segment', 'type', 'divider');

    // the divider preset regenerated __1 as the full-width hatch...
    expect(laneB.components['street-generated-striping__1'].data.striping).toBe(
      'hatched'
    );
    expect(laneB.getAttribute('street-segment').surface).toBe('asphalt');
    // ...and the auto separator against Lane A landed in the next free slot
    expect(laneB.components['street-generated-striping__2'].data.striping).toBe(
      'solid-stripe'
    );
  });

  it('drops the color and dashes of the line it replaces', async () => {
    const el = await createManagedStreet(twoLanes('inbound'), (streetEl) => {
      expect(laneBStriping(streetEl)).toBeDefined();
    });
    const laneB = segmentByName(el, 'Lane B');
    const slot = 'street-generated-striping__1';
    laneB.setAttribute(slot, {
      striping: 'dashed-stripe',
      color: '#f7d117',
      dash: 1,
      gap: 1,
      facing: 180,
      width: 0.3
    });
    laneB.setAttribute('street-segment', 'direction', 'outbound');
    expect(laneB.getAttribute(slot)).toMatchObject({
      color: '',
      dash: 0,
      gap: 0,
      facing: 0,
      width: 0.3
    });
  });

  it('a generated entry with a new style clears the old overrides', async () => {
    const el = await createManagedStreet(twoLanes('inbound'), (streetEl) => {
      expect(laneBStriping(streetEl)).toBeDefined();
    });
    const laneB = segmentByName(el, 'Lane B');
    const slot = 'street-generated-striping__1';
    const generate = (stripe) =>
      laneB.components['street-segment'].generateComponentsFromSegmentObject({
        generated: { striping: [stripe] }
      });
    laneB.setAttribute(slot, { striping: 'solid-stripe', color: '#ff0000' });
    generate({ striping: 'solid-stripe', width: 0.2 });
    expect(laneB.getAttribute(slot).color).toBe('#ff0000');
    generate({ striping: 'solid-doubleyellow' });
    expect(laneB.getAttribute(slot).color).toBe('');
    generate({ striping: 'dashed-stripe', color: '#00ff00' });
    expect(laneB.getAttribute(slot).color).toBe('#00ff00');
  });

  it('removes a stale separator when a neighbor stops being a lane', async () => {
    const el = await createManagedStreet(twoLanes('outbound'), (streetEl) => {
      expect(laneBStriping(streetEl)).toBeDefined();
    });

    segmentByName(el, 'Lane A').setAttribute(
      'street-segment',
      'type',
      'sidewalk'
    );
    // sidewalk | drive-lane pairs get no separator
    expect(laneBStriping(el)).toBeUndefined();
  });

  it('recomputes the separator across a lane that becomes a boundary', async () => {
    const el = await createManagedStreet(
      {
        name: 'Three Lanes',
        length: 40,
        segments: [
          laneSegment('Lane A', 'inbound'),
          laneSegment('Lane B', 'outbound'),
          laneSegment('Lane C', 'outbound')
        ]
      },
      (streetEl) => {
        expect(
          segmentByName(streetEl, 'Lane C').components[
            'street-generated-striping__1'
          ]
        ).toBeDefined();
      }
    );
    const laneC = segmentByName(el, 'Lane C');
    expect(laneC.components['street-generated-striping__1'].data.striping).toBe(
      'dashed-stripe'
    );

    segmentByName(el, 'Lane B').setAttribute(
      'street-segment',
      'type',
      'boundary'
    );
    // A (inbound) and C (outbound) are now adjacent → double yellow
    expect(laneC.components['street-generated-striping__1'].data.striping).toBe(
      'solid-doubleyellow'
    );
  });

  it('regenerates the preset when type changes alongside other fields (SegmentUpdateCommand order)', async () => {
    const el = await createManagedStreet(
      {
        name: 'Divider Street',
        length: 40,
        segments: [
          laneSegment('Lane A', 'inbound'),
          {
            name: 'Divider',
            type: 'divider',
            width: 1,
            elevation: 0,
            direction: 'none',
            color: '#ffffff',
            surface: 'hatched'
          }
        ]
      },
      (streetEl) => {
        expect(
          segmentByName(streetEl, 'Divider').components[
            'street-generated-striping__2'
          ]
        ).toBeDefined();
      }
    );
    const divider = segmentByName(el, 'Divider');
    // SegmentUpdateCommand (the AI update-segment tool) applies `type` on its
    // own before the merged patch, because street-segment only regenerates
    // its preset content when type is the sole changed property
    divider.setAttribute('street-segment', 'type', 'drive-lane');
    divider.setAttribute('street-segment', {
      ...divider.getAttribute('street-segment'),
      direction: 'inbound',
      color: '#cccccc'
    });

    const stripings = Object.keys(divider.components).filter((name) =>
      name.startsWith('street-generated-striping')
    );
    // the stale hatch plane is gone; only the auto separator against Lane A
    // remains (same type + direction → dashed)
    expect(stripings).toHaveLength(1);
    expect(divider.getAttribute(stripings[0]).striping).toBe('dashed-stripe');
    expect(divider.getAttribute('street-segment').color).toBe('#cccccc');
    expect(divider.getAttribute('street-segment').type).toBe('drive-lane');
  });
});
