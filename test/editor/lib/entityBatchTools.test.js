import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// #2235: entity ids from entityCreate, entityCreateBatch / entityUpdateBatch
// and getEntities, through the real commands, routing, guard and History
// (the placement harness).

const { mountPlacementScene, entityIn } =
  await import('./groups/_placementHarness.js');
const {
  entityCreateBatchHandler,
  entityUpdateBatchHandler,
  getEntitiesHandler
} = await import('@/editor/lib/commands/entityBatchTools.js');
const { groupCreateHandler } =
  await import('@/editor/lib/commands/groupTools.js');
const { dispatchToolCall } = await import('@/editor/lib/commands/registry.js');
const { listMCPTools, getWebMCPAnnotations } =
  await import('@/editor/lib/mcp/dispatch.js');
const { objectToElement } = await import('@/editor/lib/entity.jsx');

let scene;
let observer;

function mixin(id, src = `https://assets.3dstreet.app/sets/test/${id}.glb`) {
  const el = document.createElement('a-mixin');
  el.id = id;
  el.setAttribute('gltf-model', src);
  document.body.append(el);
  return el;
}

beforeEach(() => {
  scene = mountPlacementScene();
  // updateEntity's street analytics read the scene id.
  vi.stubGlobal('STREET', {
    notify: scene.notify,
    utils: { getCurrentSceneId: () => null }
  });
  ['sedan-rig', 'suv-rig', 'sign-stop', 'sign-yield'].forEach((id) =>
    mixin(id)
  );
  // As A-Frame does, a created entity sends `loaded` once it is ready.
  observer = new MutationObserver((records) =>
    records.forEach((r) =>
      r.addedNodes.forEach((n) => {
        if (n.isEntity) {
          n.pause ??= () => {};
          // As A-Frame's visible component reads, true until set.
          const get = n.getAttribute.bind(n);
          n.getAttribute = (name) =>
            name === 'visible' ? n.object3D.visible : get(name);
          queueMicrotask(() => n.dispatchEvent(new Event('loaded')));
        }
      })
    )
  );
  observer.observe(scene.root, { childList: true, subtree: true });
});
afterEach(() => {
  observer.disconnect();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

const history = () => scene.inspector.history;
const worldPosition = (el) => {
  el.object3D.updateWorldMatrix(true, false);
  return new THREE.Vector3().setFromMatrixPosition(el.object3D.matrixWorld);
};
const expectNear = (actual, expected, digits = 6) => {
  expect(actual.x).toBeCloseTo(expected.x, digits);
  expect(actual.y).toBeCloseTo(expected.y, digits);
  expect(actual.z).toBeCloseTo(expected.z, digits);
};

/** Two turned, shifted groups: vehicles and signs. */
async function twoGroups() {
  const vehicles = await groupCreateHandler({ name: 'Vehicles' });
  const signs = await groupCreateHandler({ name: 'Signs' });
  const v = document.getElementById(vehicles.groupId);
  v.setAttribute('position', '20 0 -5');
  v.setAttribute('rotation', '0 90 0');
  return { vehiclesId: vehicles.groupId, signsId: signs.groupId };
}

/** The issue's reproduction scene: two vehicles and four signs. */
async function roundabout() {
  const { vehiclesId, signsId } = await twoGroups();
  const vehicles = await entityCreateBatchHandler({
    parentId: vehiclesId,
    entities: [
      { ref: 'car', mixin: 'sedan-rig', position: [3, 0, -10] },
      {
        ref: 'suv',
        mixin: 'suv-rig',
        position: '8 0 -12',
        rotation: [0, 45, 0]
      }
    ]
  });
  const signs = await entityCreateBatchHandler({
    parentId: signsId,
    mixin: 'sign-stop',
    entities: [
      { ref: 'n', position: [0, 0, 6] },
      { ref: 'e', position: [6, 0, 0] },
      { ref: 's', position: [0, 0, -6], mixin: 'sign-yield' },
      { ref: 'w', position: { x: -6, y: 0, z: 0 } }
    ]
  });
  return { vehiclesId, signsId, vehicles, signs };
}

describe('entityCreate (single)', () => {
  it('returns the new id, parent and both poses instead of only "executed"', async () => {
    const result = await dispatchToolCall('entityCreate', {
      mixin: 'sedan-rig',
      position: '12 0 5',
      rotation: '0 30 0',
      name: 'Sedan'
    });
    expect(result).toMatchObject({
      message: 'entitycreate executed',
      parentId: null,
      transform: {
        space: 'parent',
        position: { x: 12, y: 0, z: 5 },
        rotation: { x: 0, y: 30, z: 0 }
      },
      world: { position: { x: 12, y: 0, z: 5 } },
      geometry: 'loading',
      warnings: []
    });
    const el = document.getElementById(result.entityId);
    expect(el.getAttribute('mixin')).toBe('sedan-rig');
    expect(el.getAttribute('data-layer-name')).toBe('Sedan');
  });

  it('puts the entity in an explicit parentId, whatever group the user has open', async () => {
    const { vehiclesId, signsId } = await twoGroups();
    scene.openGroups(signsId);
    const result = await dispatchToolCall('entityCreate', {
      mixin: 'sedan-rig',
      parentId: vehiclesId,
      position: '21 0 -5'
    });
    expect(result.parentId).toBe(vehiclesId);
    expect(result.world.position).toEqual({ x: 21, y: 0, z: -5 });
    expectNear(worldPosition(document.getElementById(result.entityId)), {
      x: 21,
      y: 0,
      z: -5
    });
  });

  it('warns when it followed the open group because no parentId was given', async () => {
    const { signsId } = await twoGroups();
    scene.openGroups(signsId);
    const result = await dispatchToolCall('entityCreate', {
      mixin: 'sedan-rig'
    });
    expect(result.parentId).toBe(signsId);
    expect(result.warnings[0]).toMatch(/No parentId was given/);
  });

  it('refuses a parentId that is not a group', async () => {
    entityIn(scene.root, { id: 'plain' });
    await expect(
      dispatchToolCall('entityCreate', {
        mixin: 'sedan-rig',
        parentId: 'plain'
      })
    ).rejects.toThrow(/not a group/);
  });
});

describe('entityUpdate (single)', () => {
  it('returns the entity, the value applied and its poses', async () => {
    const box = entityIn(scene.root, { id: 'box', position: '1 0 1' });
    const result = await dispatchToolCall('entityUpdate', {
      entityId: 'box',
      component: 'position',
      value: '4 0 2'
    });
    expect(result).toMatchObject({
      message: 'entityupdate executed',
      entityId: 'box',
      parentId: null,
      component: 'position',
      transform: { space: 'parent', position: { x: 4, y: 0, z: 2 } },
      world: { position: { x: 4, y: 0, z: 2 } }
    });
    expect(box.getAttribute('position')).toEqual({ x: 4, y: 0, z: 2 });
  });

  it('reports a renamed entity under its new id, whatever form the value took', async () => {
    const box = entityIn(scene.root, { id: 'box' });
    const fromNumber = await dispatchToolCall('entityUpdate', {
      entityId: 'box',
      component: 'id',
      value: 5
    });
    expect(fromNumber.entityId).toBe('5');
    const fromExpression = await dispatchToolCall('entityUpdate', {
      entityId: '5',
      component: 'id',
      expressionForValue: '6 + 1'
    });
    expect(fromExpression.entityId).toBe('7');
    expect(box.id).toBe('7');
  });
});

describe('entityCreateBatch', () => {
  it('creates every entity in input order with ids, refs, parents and world poses, as one undo step', async () => {
    const { vehiclesId } = await twoGroups();
    const steps = history().undos.length;
    const result = await entityCreateBatchHandler({
      parentId: vehiclesId,
      entities: [
        { ref: 'car', mixin: 'sedan-rig', position: [3, 0, -10] },
        {
          ref: 'top',
          mixin: 'suv-rig',
          position: [8, 0, -12],
          parentId: 'street-container'
        }
      ]
    });
    expect(result).toMatchObject({ created: 2, failed: 0, atomic: true });
    expect(history().undos.length).toBe(steps + 1);
    const [car, top] = result.results;
    expect(car).toMatchObject({
      index: 0,
      ref: 'car',
      ok: true,
      parentId: vehiclesId
    });
    expect(top).toMatchObject({
      index: 1,
      ref: 'top',
      ok: true,
      parentId: null
    });
    const carEl = document.getElementById(car.entityId);
    expect(carEl.parentElement.id).toBe(vehiclesId);
    // World coordinates by default, inside a turned, shifted group.
    expectNear(worldPosition(carEl), { x: 3, y: 0, z: -10 });
    expectNear(car.readBack.world.position, { x: 3, y: 0, z: -10 }, 3);
    // The group is turned 90 degrees, so the parent-space pose is not the world one.
    expect(car.transform.space).toBe('parent');
    expect(car.transform.rotation.y).toBeCloseTo(-90, 6);
    expect(car.readBack.geometry).toBe('loading');
    expect(result.geometryNote).toMatch(/still downloading/);
  });

  it('reads positions relative to the group with coordinateSpace "parent"', async () => {
    const { vehiclesId } = await twoGroups();
    const result = await entityCreateBatchHandler({
      parentId: vehiclesId,
      coordinateSpace: 'parent',
      entities: [{ mixin: 'sedan-rig', position: [1, 0, 0] }]
    });
    const el = document.getElementById(result.results[0].entityId);
    expect(el.getAttribute('position')).toEqual({ x: 1, y: 0, z: 0 });
    // Group at (20, 0, -5) turned 90 degrees about Y: local +X is world -Z.
    expectNear(worldPosition(el), { x: 20, y: 0, z: -6 });
  });

  it('never changes or reads the selection', async () => {
    const { vehiclesId } = await twoGroups();
    const chosen = entityIn(scene.root, { id: 'chosen' });
    scene.inspector.selectEntity(chosen);
    const result = await entityCreateBatchHandler({
      parentId: vehiclesId,
      entities: [{ mixin: 'sedan-rig' }, { mixin: 'suv-rig' }]
    });
    expect(result.created).toBe(2);
    expect(scene.inspector.selectedEntity).toBe(chosen);
    history().undo();
    expect(scene.inspector.selectedEntity).toBe(chosen);
  });

  it('creates nothing when one entity is invalid (atomic), and reports each failure by index', async () => {
    const steps = history().undos.length;
    const before = scene.root.children.length;
    const result = await entityCreateBatchHandler({
      entities: [
        { mixin: 'sedan-rig' },
        { mixin: 'no-such-model' },
        { mixin: 'sign-stop', parentId: 'missing-group' },
        { mixin: 'sign-stop', position: [1, 2] },
        { mixin: 'sign-stop', scale: '0 0 0' }
      ]
    });
    expect(result.created).toBe(0);
    expect(result.failed).toBe(4);
    expect(result.message).toMatch(/Nothing created/);
    expect(result.results.map((r) => r.ok)).toEqual([
      true,
      false,
      false,
      false,
      false
    ]);
    expect(result.results[1].errors[0]).toMatch(
      /unknown model "no-such-model"/
    );
    expect(result.results[2].errors[0]).toMatch(/no entity "missing-group"/);
    expect(result.results[3].errors[0]).toMatch(/position/);
    expect(result.results[4].errors[0]).toMatch(/scale/);
    expect(history().undos.length).toBe(steps);
    expect(scene.root.children.length).toBe(before);
  });

  it('creates the valid ones with atomic: false', async () => {
    const result = await entityCreateBatchHandler({
      atomic: false,
      entities: [{ mixin: 'sedan-rig' }, { mixin: 'nope' }]
    });
    expect(result.created).toBe(1);
    expect(result.results[0].entityId).toBeTruthy();
    expect(result.results[1].ok).toBe(false);
  });

  it('validates without creating on dryRun', async () => {
    const steps = history().undos.length;
    const result = await entityCreateBatchHandler({
      dryRun: true,
      entities: [{ mixin: 'sedan-rig', position: [1, 0, 1] }]
    });
    expect(result.created).toBe(0);
    expect(result.results[0]).toMatchObject({
      ok: true,
      world: { position: { x: 1, y: 0, z: 1 } }
    });
    expect(result.results[0].entityId).toBeUndefined();
    expect(history().undos.length).toBe(steps);
  });

  it('refuses a duplicate ref and a batch over the limit', async () => {
    const result = await entityCreateBatchHandler({
      entities: [
        { ref: 'a', mixin: 'sedan-rig' },
        { ref: 'a', mixin: 'sedan-rig' }
      ]
    });
    expect(result.results[1].errors[0]).toMatch(/used twice/);
    await expect(
      entityCreateBatchHandler({
        entities: Array.from({ length: 201 }, () => ({ mixin: 'sedan-rig' }))
      })
    ).rejects.toThrow(/at most 200/);
  });

  it('undoes the whole batch in one step, and redo restores the same ids', async () => {
    const result = await entityCreateBatchHandler({
      entities: [
        { mixin: 'sedan-rig' },
        { mixin: 'suv-rig', position: [2, 0, 0] }
      ]
    });
    const ids = result.results.map((r) => r.entityId);
    history().undo();
    expect(ids.map((id) => document.getElementById(id))).toEqual([null, null]);
    history().redo();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const redone = ids.map((id) => document.getElementById(id));
    expect(redone.every(Boolean)).toBe(true);
    expectNear(worldPosition(redone[1]), { x: 2, y: 0, z: 0 });
  });

  it('keeps ids, parents and world poses through a save and reload of the scene data', async () => {
    const { vehicles } = await roundabout();
    const car = vehicles.results[0];
    const el = document.getElementById(car.entityId);
    const parent = el.parentElement;
    const saved = {
      id: el.id,
      mixin: el.getAttribute('mixin'),
      components: Object.fromEntries(
        ['position', 'rotation', 'scale'].map((k) => [k, el.getDOMAttribute(k)])
      )
    };
    el.remove();
    const reloaded = objectToElement(saved);
    parent.append(reloaded);
    expect(reloaded.id).toBe(car.entityId);
    expectNear(worldPosition(reloaded), car.world.position, 4);
  });
});

describe('entityUpdateBatch: the issue reproduction', () => {
  it('moves only the two vehicles by id after the user changes the selection; one undo puts them back and the signs never move', async () => {
    const { vehicles, signs } = await roundabout();
    const signIds = signs.results.map((r) => r.entityId);
    const signPoses = signIds.map((id) =>
      worldPosition(document.getElementById(id))
    );
    // The person at the keyboard selects a sign between two agent calls.
    scene.inspector.selectEntity(document.getElementById(signIds[2]));

    const [car, suv] = vehicles.results;
    const steps = history().undos.length;
    const result = await entityUpdateBatchHandler({
      updates: [
        { ref: 'car', entityId: car.entityId, position: [3, 0, -14] },
        {
          ref: 'suv',
          entityId: suv.entityId,
          position: '8 0 -16',
          rotation: [0, 90, 0]
        }
      ]
    });
    expect(result).toMatchObject({ updated: 2, failed: 0 });
    expect(history().undos.length).toBe(steps + 1);
    expect(result.results.map((r) => r.ref)).toEqual(['car', 'suv']);
    expect(scene.inspector.selectedEntity.id).toBe(signIds[2]);

    // Verify by readback.
    const read = getEntitiesHandler({
      entityIds: [car.entityId, suv.entityId, ...signIds]
    });
    expectNear(read.entities[0].world.position, { x: 3, y: 0, z: -14 }, 3);
    expectNear(read.entities[1].world.position, { x: 8, y: 0, z: -16 }, 3);
    expect(read.entities[1].world.rotation.y).toBeCloseTo(90, 3);
    signIds.forEach((id, i) =>
      expectNear(worldPosition(document.getElementById(id)), signPoses[i])
    );

    history().undo();
    expectNear(worldPosition(document.getElementById(car.entityId)), {
      x: 3,
      y: 0,
      z: -10
    });
    expectNear(worldPosition(document.getElementById(suv.entityId)), {
      x: 8,
      y: 0,
      z: -12
    });
    signIds.forEach((id, i) =>
      expectNear(worldPosition(document.getElementById(id)), signPoses[i])
    );
    history().redo();
    expectNear(worldPosition(document.getElementById(car.entityId)), {
      x: 3,
      y: 0,
      z: -14
    });
  });

  it('moves no vehicle when one id is invalid', async () => {
    const { vehicles } = await roundabout();
    const [car, suv] = vehicles.results;
    const steps = history().undos.length;
    const result = await entityUpdateBatchHandler({
      updates: [
        { entityId: car.entityId, position: [0, 0, 0] },
        { entityId: 'not-an-id', position: [0, 0, 0] },
        { entityId: suv.entityId, position: [0, 0, 0] }
      ]
    });
    expect(result).toMatchObject({ updated: 0, failed: 1 });
    expect(result.results[1]).toMatchObject({
      index: 1,
      ok: false,
      entityId: 'not-an-id'
    });
    expect(result.results[1].errors[0]).toMatch(/no entity "not-an-id"/);
    expect(history().undos.length).toBe(steps);
    expectNear(worldPosition(document.getElementById(car.entityId)), {
      x: 3,
      y: 0,
      z: -10
    });
  });
});

describe('entityUpdateBatch', () => {
  it('writes parent-relative values with coordinateSpace "parent"', async () => {
    const { vehicles } = await roundabout();
    const id = vehicles.results[0].entityId;
    await entityUpdateBatchHandler({
      coordinateSpace: 'parent',
      updates: [{ entityId: id, position: [0, 0, 1] }]
    });
    expect(document.getElementById(id).getAttribute('position')).toEqual({
      x: 0,
      y: 0,
      z: 1
    });
  });

  it('renames, hides and re-models in the same undo step, keeping the pose', async () => {
    const { vehicles } = await roundabout();
    const id = vehicles.results[0].entityId;
    const el = document.getElementById(id);
    const before = worldPosition(el);
    await entityUpdateBatchHandler({
      updates: [
        { entityId: id, name: 'Lead car', visible: false, mixin: 'suv-rig' }
      ]
    });
    expect(el.getAttribute('data-layer-name')).toBe('Lead car');
    expect(el.getAttribute('mixin')).toBe('suv-rig');
    expect(el.object3D.visible).toBe(false);
    expectNear(worldPosition(el), before);
    history().undo();
    expect(el.getAttribute('mixin')).toBe('sedan-rig');
    expect(el.object3D.visible).toBe(true);
  });

  it('refuses generated content, street parts, shape vertices and scene roots by index', async () => {
    const street = entityIn(scene.root, { id: 'street' });
    street.setAttribute('managed-street', '');
    const segment = entityIn(street, { id: 'segment' });
    segment.setAttribute('street-segment', '');
    const generated = entityIn(segment, { id: 'gen', cls: 'autocreated' });
    const shape = entityIn(scene.root, { id: 'shape' });
    const vertex = entityIn(shape, { id: 'v0' });
    vertex.setAttribute('shape-vertex', '');
    const result = await entityUpdateBatchHandler({
      atomic: false,
      updates: [
        { entityId: generated.id, position: [0, 0, 0] },
        { entityId: segment.id, position: [0, 0, 0] },
        { entityId: vertex.id, position: [0, 0, 0] },
        { entityId: 'street-container', position: [0, 0, 0] },
        { entityId: street.id, position: [1, 0, 0] }
      ]
    });
    expect(result.results.map((r) => r.ok)).toEqual([
      false,
      false,
      false,
      false,
      true
    ]);
    expect(result.results[0].errors[0]).toMatch(/generated content/);
    expect(result.results[1].errors[0]).toMatch(/street segment/);
    expect(result.results[2].errors[0]).toMatch(/shape vertex/);
    expect(result.results[3].errors[0]).toMatch(/scene root/);
    expect(result.updated).toBe(1);
  });

  it('reports a transform the editor would refuse against its index (a group is never scaled)', async () => {
    const { vehiclesId } = await twoGroups();
    const result = await entityUpdateBatchHandler({
      updates: [{ entityId: vehiclesId, scale: [2, 2, 2] }]
    });
    expect(result.updated).toBe(0);
    expect(result.results[0].errors[0]).toMatch(/refuses/);
  });

  it('rejects an update that changes nothing, an unknown field and a duplicate id', async () => {
    const { vehicles } = await roundabout();
    const id = vehicles.results[0].entityId;
    const result = await entityUpdateBatchHandler({
      updates: [
        { entityId: id },
        { entityId: vehicles.results[1].entityId, colour: 'red' },
        { entityId: id, position: [0, 0, 0] }
      ]
    });
    expect(result.results[0].errors[0]).toMatch(/nothing to change/);
    expect(result.results[1].errors[0]).toMatch(/unknown field colour/);
    expect(result.results[2].errors[0]).toMatch(/updated twice/);
  });

  it('reports the planned pose and changes nothing on dryRun', async () => {
    const { vehicles } = await roundabout();
    const id = vehicles.results[0].entityId;
    const steps = history().undos.length;
    const result = await entityUpdateBatchHandler({
      dryRun: true,
      updates: [{ entityId: id, position: [9, 0, 9] }]
    });
    expect(result.results[0].world.position).toEqual({ x: 9, y: 0, z: 9 });
    expect(history().undos.length).toBe(steps);
    expectNear(worldPosition(document.getElementById(id)), {
      x: 3,
      y: 0,
      z: -10
    });
  });
});

describe('getEntities', () => {
  it('lists a group, nested groups included, with poses and parents, selecting nothing', async () => {
    const { signsId, vehiclesId } = await roundabout();
    const nested = await groupCreateHandler({
      name: 'Spare',
      parentId: signsId
    });
    await entityCreateBatchHandler({
      parentId: nested.groupId,
      entities: [{ mixin: 'sign-stop' }]
    });
    scene.inspector.selectEntity(null);
    const read = getEntitiesHandler({ groupId: signsId });
    expect(read.count).toBe(6); // 4 signs, the nested group, its sign
    expect(read.entities.filter((e) => e.isGroup)).toHaveLength(1);
    const deep = read.entities.find((e) => e.parentId === nested.groupId);
    expect(deep.groupPath).toEqual([signsId, nested.groupId]);
    expect(scene.inspector.selectedEntity).toBe(null);
    const shallow = getEntitiesHandler({ groupId: signsId, recursive: false });
    expect(shallow.count).toBe(5);
    const top = getEntitiesHandler({
      groupId: 'street-container',
      recursive: false
    });
    expect(top.entities.map((e) => e.entityId)).toEqual(
      expect.arrayContaining([vehiclesId, signsId])
    );
  });

  it('lists ids it cannot find', () => {
    entityIn(scene.root, { id: 'here' });
    const read = getEntitiesHandler({ entityIds: ['here', 'gone'] });
    expect(read.entities.map((e) => e.entityId)).toEqual(['here']);
    expect(read.missing).toEqual(['gone']);
  });
});

describe('tool registration', () => {
  it('exposes the batch tools as mutating and getEntities as a read', () => {
    const names = listMCPTools().map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'entityCreateBatch',
        'entityUpdateBatch',
        'getEntities'
      ])
    );
    expect(getWebMCPAnnotations('entityCreateBatch').readOnlyHint).toBe(false);
    expect(getWebMCPAnnotations('entityUpdateBatch').readOnlyHint).toBe(false);
    expect(getWebMCPAnnotations('getEntities').readOnlyHint).toBe(true);
  });
});
