import { afterEach, describe, it, expect, vi } from 'vitest';
import {
  evaluatePath,
  isGizmoGroundHit,
  isLevelImportedImageHit,
  landingTargets,
  isUserImportedMeshHit,
  owningPlacementEntity,
  placementKindOf,
  pickSupportBelow,
  pickSurfaceAbove,
  resplitColumn
} from '@/editor/lib/gizmos/easyGizmoGround.js';
import {
  PATH_PROBE_BUDGET,
  STEP_METRES,
  SUBSTEP_METRES
} from '@/editor/lib/gizmos/easyGizmoConstants.js';

/** A raycast hit whose owning entity carries the given attributes. */
function hitOn(attributes, y, extras = {}) {
  const el = {
    hasAttribute: (name) => Object.hasOwn(attributes, name),
    getAttribute: (name) => attributes[name],
    ...extras
  };
  const object = { el, material: { visible: true }, visible: true };
  return { object, point: { x: 0, y, z: 0 } };
}

const segment = (y) => hitOn({ 'street-segment': '' }, y);
const scatter = (y) => hitOn({ mixin: 'bench-1' }, y);
const cloudMesh = (y) =>
  hitOn(
    {
      'gltf-model': 'url(x)',
      'data-asset-id': 'a',
      'data-asset-owner-uid': 'u'
    },
    y
  );
const localMesh = (y) =>
  hitOn({ 'gltf-model': 'url(blob:x)', 'data-temporary-file': 'true' }, y);
const importedImage = (y) =>
  hitOn(
    { src: 'url(x)', 'data-asset-id': 'a', 'data-asset-owner-uid': 'u' },
    y
  );
const importedSplat = (y) =>
  hitOn({ splat: 'src: x', 'data-temporary-file': 'true' }, y);

afterEach(() => vi.unstubAllGlobals());

function building(y) {
  vi.stubGlobal('STREET', {
    catalog: [{ id: 'building-1', category: 'buildings' }]
  });
  return hitOn({ mixin: 'building-1' }, y);
}

/** A tiles hit: the owning entity's ancestor chain carries the tiles marker. */
function tiles(y) {
  const root = {
    id: 'google3d',
    hasAttribute: () => false,
    getAttribute: (n) => (n === 'data-layer-name' ? 'Google 3D Tiles' : null)
  };
  const offsetEl = { hasAttribute: () => false, getAttribute: () => null };
  const rootNode = { el: root, parent: null };
  const offsetNode = { el: offsetEl, parent: rootNode };
  const object = {
    el: offsetEl,
    parent: offsetNode,
    material: { visible: true },
    visible: true
  };
  return { object, point: { x: 0, y, z: 0 } };
}

describe('what the gizmo counts as ground', () => {
  it('classifies batched instances by their original identity and mesh visibility', () => {
    const roof = building(6);
    const imported = cloudMesh(7);
    const host = hitOn({}, 0).object.el;
    const object = {
      el: host,
      material: { visible: true },
      visible: true,
      _batchIdToEl: [roof.object.el, imported.object.el]
    };
    const hit = { object, batchId: 0, point: { y: 6 } };
    expect(owningPlacementEntity(hit)).toBe(roof.object.el);
    expect(isGizmoGroundHit(hit, 'furniture')).toBe(true);
    expect(isGizmoGroundHit(hit, 'building')).toBe(false);
    expect(pickSurfaceAbove([hit], 0).entity).toBe(roof.object.el);
    expect(pickSupportBelow([hit], 10).entity).toBe(roof.object.el);
    object.material.visible = false;
    expect(isGizmoGroundHit(hit, 'furniture')).toBe(false);
    object.material.visible = true;
    const importedHit = { ...hit, batchId: 1 };
    expect(isUserImportedMeshHit(importedHit)).toBe(true);
    expect(isGizmoGroundHit(importedHit, 'furniture')).toBe(true);
    expect(isGizmoGroundHit(importedHit, 'import')).toBe(false);
    delete object._batchIdToEl[0];
    expect(isGizmoGroundHit(hit)).toBe(false);
  });

  it('passes the three surfaces the camera already stands on', () => {
    expect(isGizmoGroundHit(segment(0))).toBe(true);
    expect(isGizmoGroundHit(tiles(0))).toBe(true);
  });

  it('rejects scatter, exactly as the camera does', () => {
    expect(isGizmoGroundHit(scatter(0))).toBe(false);
  });

  it('admits an imported glTF, which is the one branch it adds', () => {
    expect(isUserImportedMeshHit(cloudMesh(0))).toBe(true);
    expect(isUserImportedMeshHit(localMesh(0))).toBe(true);
    expect(isGizmoGroundHit(cloudMesh(0))).toBe(true);
  });

  it('excludes an imported image or splat carrying the same markers', () => {
    // The upload path stamps those markers on every asset it places, not only
    // on meshes — and an uploaded logo becomes a flat plane, which lying over a
    // road would swallow the road's footprint.
    expect(isUserImportedMeshHit(importedImage(0))).toBe(false);
    expect(isUserImportedMeshHit(importedSplat(0))).toBe(false);
  });

  describe('an uploaded image lying flat (#2128)', () => {
    // Column-major matrixWorld for a plane rotated about X (A-Frame `270 0 0`
    // lays it flat) with a non-uniform scale.
    function imagePlane(y, { tiltDeg = 270, opts = {} } = {}) {
      const a = (tiltDeg * Math.PI) / 180;
      const [sx, sy, sz] = opts.scale || [17, 22, 28];
      const c = Math.cos(a);
      const s = Math.sin(a);
      const hit = hitOn(
        {
          geometry: 'primitive: plane',
          'data-asset-id': 'a',
          'data-asset-owner-uid': 'u'
        },
        y
      );
      const entityNode = {
        visible: opts.entityVisible !== false,
        parent: null
      };
      hit.object = {
        el: hit.object.el,
        parent: entityNode,
        visible: true,
        material: {
          visible: true,
          transparent: true,
          opacity: opts.opacity ?? 1
        },
        matrixWorld: {
          // columns: X axis, Y axis (rotated about X), Z axis, translation
          elements: [
            sx, 0, 0, 0,
            0, sy * c, sy * s, 0,
            0, -sz * s, sz * c, 0,
            0, y, 0, 1
          ] // prettier-ignore
        }
      };
      return hit;
    }

    it('is support for every kind, above the tiles beneath it', () => {
      const image = imagePlane(0.2);
      expect(isLevelImportedImageHit(image)).toBe(true);
      for (const kind of ['street', 'building', 'import', 'furniture']) {
        expect(isGizmoGroundHit(image, kind)).toBe(true);
      }
      expect(pickSupportBelow([tiles(0), image], 5).hit).toBe(image);
    });

    it('competes with a street by height, the higher surface winning', () => {
      const image = imagePlane(0.21);
      expect(pickSupportBelow([segment(0.2), image], 5).hit).toBe(image);
      const under = imagePlane(0.1);
      expect(pickSupportBelow([segment(0.2), under], 5).hit).not.toBe(under);
    });

    it('is not a surface standing upright, hidden or under full opacity', () => {
      expect(isLevelImportedImageHit(imagePlane(0, { tiltDeg: 0 }))).toBe(
        false
      );
      expect(isLevelImportedImageHit(imagePlane(0, { tiltDeg: 300 }))).toBe(
        false
      );
      expect(
        isLevelImportedImageHit(
          imagePlane(0, { opts: { entityVisible: false } })
        )
      ).toBe(false);
      expect(
        isLevelImportedImageHit(imagePlane(0, { opts: { opacity: 0 } }))
      ).toBe(false);
      expect(
        isLevelImportedImageHit(imagePlane(0, { opts: { opacity: 0.5 } }))
      ).toBe(false);
    });

    it('lets a 50% reference overlay fall through to the opaque plan below', () => {
      const plan = imagePlane(0.2);
      const overlay = imagePlane(0.4, { opts: { opacity: 0.5 } });
      const hits = [overlay, plan, tiles(0)].filter((h) => isGizmoGroundHit(h));
      expect(pickSupportBelow(hits, 5).hit).toBe(plan);
    });

    it('reads a plane laid flat in its geometry from the hit face', () => {
      const hit = imagePlane(0, { tiltDeg: 0 }); // upright by its matrix
      hit.face = { normal: { x: 0, y: 1, z: 0 } }; // but its face points up
      expect(isLevelImportedImageHit(hit)).toBe(true);
    });

    it('excludes an image the user did not upload', () => {
      const hit = imagePlane(0);
      hit.object.el = hitOn({ geometry: 'primitive: plane' }, 0).object.el;
      expect(isLevelImportedImageHit(hit)).toBe(false);
    });
  });

  it('rejects a hit with no owning entity, which is how editor chrome falls out', () => {
    expect(isGizmoGroundHit({ object: {}, point: { x: 0, y: 0, z: 0 } })).toBe(
      false
    );
  });
});

describe('placement support hierarchy', () => {
  const cases = [
    ['street', [false, false, false, false, true]],
    ['building', [true, false, false, false, true]],
    ['import', [true, true, false, false, true]],
    ['furniture', [true, true, true, false, true]]
  ];
  for (const [selectedKind, allowed] of cases) {
    it(`${selectedKind} accepts only higher item classes and tiles terrain`, () => {
      const surfaces = [
        segment(0),
        building(0),
        cloudMesh(0),
        scatter(0),
        tiles(0)
      ];
      // Removing rank filtering, allowing equality or excluding tiles changes this matrix.
      expect(
        surfaces.map((hit) => isGizmoGroundHit(hit, selectedKind))
      ).toEqual(allowed);
    });
  }

  it('recognizes whole streets, legacy streets and independent segments', () => {
    for (const name of ['managed-street', 'street', 'street-segment']) {
      expect(placementKindOf(hitOn({ [name]: '' }, 0).object.el)).toBe(
        'street'
      );
    }
  });

  it('uses import identity even when the mesh also has a building mixin', () => {
    const catalogBuilding = building(0);
    expect(placementKindOf(catalogBuilding.object.el)).toBe('building');
    const importedBuilding = hitOn(
      { mixin: 'building-1', 'gltf-model': 'url(x)', 'data-asset-id': 'a' },
      0
    );
    expect(placementKindOf(importedBuilding.object.el)).toBe('import');
    expect(isGizmoGroundHit(importedBuilding, 'import')).toBe(false);
    expect(isGizmoGroundHit(importedBuilding, 'furniture')).toBe(true);
    expect(placementKindOf(localMesh(0).object.el)).toBe('import');
    expect(placementKindOf(importedImage(0).object.el)).toBe('furniture');
    expect(placementKindOf(importedSplat(0).object.el)).toBe('furniture');
  });
});

describe('which surface in a column supports the object', () => {
  it('lets a street beat a nearer tiles drape below the base', () => {
    // The photogrammetric skin drapes OVER real geometry, so the nearest hit
    // below is systematically the drape rather than the road it covers. Without
    // this the gizmo would rest an object on the drape while navigation stood
    // the camera on the street underneath — a permanent disagreement of the
    // drape's thickness.
    const picked = pickSupportBelow([tiles(-0.2), segment(-0.5)], 0);
    expect(picked.y).toBeCloseTo(-0.5, 9);
  });

  it('ranks a user import with the street, not with the drape', () => {
    const picked = pickSupportBelow([tiles(-0.2), cloudMesh(-0.5)], 0);
    expect(picked.y).toBeCloseTo(-0.5, 9);
  });

  it('takes the nearest within a class', () => {
    const picked = pickSupportBelow([segment(-3), segment(-0.5)], 0);
    expect(picked.y).toBeCloseTo(-0.5, 9);
  });

  it('takes the NEAREST above the base, with no class preference', () => {
    // The asymmetry is the point. Looking up the drape's bias is absent and
    // inverts: a photogrammetric roof three metres overhead is the real
    // surface, and a building slab forty metres up is not the one anyone would
    // name. A build carrying the downward precedence upward picks the slab.
    const picked = pickSurfaceAbove([segment(40), tiles(3)], 0);
    expect(picked.y).toBeCloseTo(3, 9);
  });
});

describe('the continuity rule along a frame of travel', () => {
  const at = (y) => ({ below: { y } });

  /** A uniform ramp of the given angle, measured from the frame's start. */
  const ramp = (degrees) => (x, z) => ({
    below: { y: Math.hypot(x, z) * Math.tan((degrees * Math.PI) / 180) }
  });

  const run = (to, probeAt, fromSupportY = 0, budget = PATH_PROBE_BUDGET) =>
    evaluatePath({
      from: { x: 0, z: 0 },
      to,
      fromSupportY,
      probeAt,
      budget
    });

  it('follows a 30 degree ramp for a whole frame, because the reference advances', () => {
    // Five full sub-spans rising 0.117 m each: the frame's total climb is 0.6 m,
    // which is well over one step. A build comparing every sample against the
    // frame's STARTING support calls this discontinuous and the object does not
    // climb the ramp at all — and the followable rise would then be capped per
    // FRAME, making the followable angle a function of drag speed and camera
    // distance.
    const result = run({ x: 1.04, z: 0 }, ramp(30));
    expect(result.continuous).toBe(true);
    expect(result.supportY).toBeCloseTo(1.04 * Math.tan(Math.PI / 6), 6);
    expect(result.supportY).toBeGreaterThan(STEP_METRES);
  });

  it('refuses a 70 degree face over the same frame', () => {
    const result = run({ x: 1.04, z: 0 }, ramp(70));
    expect(result.continuous).toBe(false);
    expect(result.supportY).toBe(0);
  });

  it('discards the whole frame rather than crediting the samples before a riser', () => {
    // Every other fixture here is uniform, and a frame with one profile
    // throughout fails at its first pair if it fails at all — so "returns the
    // seeded value" is true of a partial-credit build too. This one climbs four
    // sub-spans and then meets a half-metre riser.
    const riserAt = 4 * SUBSTEP_METRES;
    const ramp = (x) => x * Math.tan(Math.PI / 6);
    const probeAt = (x) => ({
      below: { y: x > riserAt + 1e-9 ? ramp(x) + 0.5 : ramp(x) }
    });
    const result = run({ x: 5 * SUBSTEP_METRES + 0.01, z: 0 }, probeAt);
    expect(result.continuous).toBe(false);
    // A build that latched the last accepted sample instead would return the
    // 0.47 m it had climbed before the riser.
    expect(result.supportY).toBe(0);
  });

  it('steps down a shallow drop as readily as it steps up', () => {
    const result = run({ x: 0.1, z: 0 }, () => at(-0.15));
    expect(result.continuous).toBe(true);
    expect(result.supportY).toBeCloseTo(-0.15, 9);
  });

  it('holds the remembered support when the probe finds nothing', () => {
    // The safe failure here is to leave the object where it is; the camera's own
    // probe answers a different question and treats a miss as "no floor".
    const result = run({ x: 0.1, z: 0 }, () => ({ below: null }), 1.25);
    expect(result.continuous).toBe(true);
    expect(result.supportY).toBeCloseTo(1.25, 9);
  });

  it('refuses a half-metre riser at EVERY sub-span length up to the sampling bound', () => {
    // The property the whole sampling bound exists for: at a sub-span of
    // SUBSTEP or shorter the two-term allowance collapses to a HEIGHT, so the
    // answer stops depending on how fast the cursor was moving.
    //
    // Scoped deliberately. Past about 0.29 m the slope term carries the
    // allowance beyond half a metre and a CORRECT build calls the same step
    // continuous, so an unscoped assertion would fail one.
    for (const d of [0.02, 0.05, 0.1, SUBSTEP_METRES]) {
      expect(run({ x: d, z: 0 }, () => at(0.5)).continuous).toBe(false);
    }
  });

  it('follows a kerb-height step at every one of those lengths', () => {
    for (const d of [0.02, 0.05, 0.1, SUBSTEP_METRES]) {
      expect(run({ x: d, z: 0 }, () => at(0.15)).continuous).toBe(true);
    }
  });
});

describe('the sampler and its budget', () => {
  const flat = () => ({ below: { y: 0 } });
  const run = (d, probeAt = flat, budget = PATH_PROBE_BUDGET) =>
    evaluatePath({
      from: { x: 0, z: 0 },
      to: { x: d, z: 0 },
      fromSupportY: 0,
      probeAt,
      budget
    });

  it('takes no interior sample when the frame is one sub-span or less', () => {
    const result = run(SUBSTEP_METRES * 0.9);
    expect(result.demanded).toBe(0);
    expect(result.samples).toEqual([]);
  });

  it('takes exactly one just past that', () => {
    expect(run(SUBSTEP_METRES * 1.1).demanded).toBe(1);
  });

  it('settles a level destination on one ray at any frame length', () => {
    // The endpoint look-ahead (#2059): a destination level with the remembered
    // support is continuous without sampling the interior, so a fast drag over
    // level ground costs the same one ray as a slow one. This is the check that
    // the interior sampling has not crept back onto the flat-ground path.
    for (const d of [0.5, 1.0, 2.0, (PATH_PROBE_BUDGET + 1) * SUBSTEP_METRES]) {
      let casts = 0;
      const result = run(d, () => {
        casts++;
        return flat();
      });
      expect(result.continuous).toBe(true);
      expect(result.supportY).toBe(0);
      expect(result.cast).toBe(0);
      expect(casts).toBe(1);
    }
  });

  it('settles a kerb-height destination on the same one ray', () => {
    let casts = 0;
    const result = run(1.0, () => {
      casts++;
      return { below: { y: 0.2 } };
    });
    expect(result.continuous).toBe(true);
    expect(result.supportY).toBe(0.2);
    expect(casts).toBe(1);
  });

  it('rejects a destination below anything the chain could step down to on one ray', () => {
    // Five stops at most a step each: nothing sampled under a lower ceiling
    // can find higher support than the look-ahead did, so the frame is
    // discontinuous before any interior probe is spent.
    let casts = 0;
    const result = run(1.0, () => {
      casts++;
      return { below: { y: -3 } };
    });
    expect(result.continuous).toBe(false);
    expect(result.supportY).toBe(0);
    expect(result.cast).toBe(0);
    expect(casts).toBe(1);
  });

  it('holds the remembered support on one ray over an empty column', () => {
    // Off the edge of everything: the chain would only have found misses,
    // and a miss holds the reference wherever it lands.
    let casts = 0;
    const result = run(1.0, () => {
      casts++;
      return { below: null };
    });
    expect(result.continuous).toBe(true);
    expect(result.supportY).toBe(0);
    expect(casts).toBe(1);
  });

  it('samples the whole interior for a drop of more than a step within reach', () => {
    // A metre down over five stops could be a followable ramp or a riser.
    let casts = 0;
    const result = run(1.0, () => {
      casts++;
      return { below: { y: -1 } };
    });
    expect(result.continuous).toBe(false);
    expect(casts).toBe(result.demanded + 2);
  });

  it('samples the whole interior for a climb of more than a step', () => {
    // A climb is exactly what the interior exists to judge: a ramp is
    // followable and a riser is not, and only the pairwise chain tells them
    // apart. The look-ahead costs one extra ray on top of that chain.
    let casts = 0;
    const result = run(1.0, () => {
      casts++;
      return { below: { y: 0.5 } };
    });
    expect(result.demanded).toBe(4);
    expect(result.cast).toBe(4);
    expect(result.continuous).toBe(false);
    expect(casts).toBe(result.demanded + 2);
  });

  it('holds the look-ahead ceiling to what the chain could have climbed', () => {
    // Below the reach the destination is offered as level support; above it
    // the look-ahead is passed a ceiling that excludes it, so the interior
    // decides whether the climb was a followable ramp.
    const ceilings = [];
    run(1.0, (x, z, ceiling) => {
      ceilings.push(ceiling);
      return flat();
    });
    expect(ceilings).toHaveLength(1);
    expect(ceilings[0]).toBeCloseTo(5 * STEP_METRES, 9);
  });

  it('demands the ceiling of the span over the sub-span, less one', () => {
    for (const d of [0.3, 0.75, 1.4, 2.6]) {
      expect(run(d).demanded).toBe(Math.ceil(d / SUBSTEP_METRES) - 1);
    }
  });

  it('places its samples at whole sub-spans from the start, in order', () => {
    // A climb at the look-ahead is the case that has to sample the interior.
    const { samples } = run(1.0, () => ({ below: { y: 0.5 } }));
    samples.forEach((s, i) => {
      expect(s.x).toBeCloseTo((i + 1) * SUBSTEP_METRES, 9);
    });
    // The remainder sub-span is the one left over at the end, and is shorter.
    const last = samples[samples.length - 1];
    expect(1.0 - last.x).toBeLessThan(SUBSTEP_METRES);
  });

  it('settles an over-budget frame on the look-ahead alone', () => {
    // Over budget there are no interiors either way; level ground follows and
    // a climb holds, each on the one endpoint ray still required for current
    // landing targets.
    let casts = 0;
    const counting = (x, z) => {
      casts++;
      return flat(x, z);
    };
    const level = run((PATH_PROBE_BUDGET + 3) * SUBSTEP_METRES, counting);
    expect(level.overBudget).toBe(true);
    expect(level.continuous).toBe(true);
    expect(level.cast).toBe(0);
    expect(casts).toBe(1);

    casts = 0;
    const climb = run((PATH_PROBE_BUDGET + 3) * SUBSTEP_METRES, () => {
      casts++;
      return { below: { y: 1 } };
    });
    expect(climb.overBudget).toBe(true);
    expect(climb.continuous).toBe(false);
    expect(climb.cast).toBe(0);
    expect(casts).toBe(1);
    expect(climb.supportY).toBe(0);
  });

  it('resolves the whole budget band at exactly the sampling spacing', () => {
    const band = (PATH_PROBE_BUDGET + 1) * SUBSTEP_METRES;
    const result = run(band - 1e-6);
    expect(result.overBudget).toBe(false);
    expect(result.demanded).toBe(PATH_PROBE_BUDGET);
  });
});

describe('landing targets (#2128)', () => {
  const at = (y) => ({ y });
  const image = at(0.01);
  const column = { below: at(-0.2), above: image, solidAbove: image };

  it('offers only the surface cutting through the object', () => {
    expect(landingTargets(column, -0.5, { topY: 1, restingGap: 0.02 })).toEqual(
      { down: null, up: column.above }
    );
  });

  it('treats a surface a hair above a thin object as cutting through it', () => {
    expect(landingTargets(column, 0, { topY: 0, restingGap: 0.02 })).toEqual({
      down: null,
      up: column.above
    });
  });

  it('keeps both under a surface clear above the object, like a deck', () => {
    const deck = at(5);
    const c = { below: at(-0.2), above: deck, solidAbove: deck };
    expect(landingTargets(c, 0, { topY: 1.5, restingGap: 0.02 })).toEqual({
      down: c.below,
      up: c.above
    });
  });

  it('never lets the tiles drape cut through an object', () => {
    const c = resplitColumn([segment(0), tiles(0.1)], 0);
    expect(landingTargets(c, 0, { topY: 1, restingGap: 0.02 })).toEqual({
      down: c.below,
      up: c.above
    });
  });

  it('looks past tiles lying between the object and what cuts it', () => {
    const c = resplitColumn([tiles(-0.35), segment(0.01)], -0.45);
    expect(c.above.y).toBe(-0.35);
    expect(landingTargets(c, -0.45, { topY: 1, restingGap: 0.02 })).toEqual({
      down: null,
      up: c.solidAbove
    });
    expect(c.solidAbove.y).toBe(0.01);
  });

  it('passes a column with nothing above straight through', () => {
    const c = { below: at(-1), above: null };
    expect(landingTargets(c, 0, { topY: 1 })).toEqual({
      down: c.below,
      up: null
    });
  });
});
