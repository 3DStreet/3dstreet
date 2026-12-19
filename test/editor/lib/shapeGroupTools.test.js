import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// #2212 P0.4-P0.6: listShapePresets, getShape, shapeUpdate and the group
// tools, through the real commands and History (the placement harness).

const { mountPlacementScene } = await import('./groups/_placementHarness.js');
const { shapeCreateHandler, shapeCreateBatchHandler } =
  await import('@/editor/lib/commands/shapeCreateTool.js');
const { listShapePresetsHandler, getShapeHandler, shapeUpdateHandler } =
  await import('@/editor/lib/commands/shapeTools.js');
const {
  groupAddEntitiesHandler,
  groupCreateHandler,
  groupUpdateHandler,
  listGroupsHandler
} = await import('@/editor/lib/commands/groupTools.js');
const { listMCPTools } = await import('@/editor/lib/mcp/dispatch.js');

const SQUARE = [
  [0, 0, 10],
  [10, 0, 0],
  [0, 0, -10],
  [-10, 0, 0]
];

let scene;
let observer;
beforeEach(() => {
  scene = mountPlacementScene();
  // The shape component's schema, as entityupdate reads it to set and undo
  // one property (every property stringifies as itself here).
  globalThis.AFRAME.components.shape = {
    isSingleProperty: false,
    schema: new Proxy(
      {},
      { get: () => ({ type: 'string', stringify: (v) => v }) }
    )
  };
  // A move recreates the entity from its saved data (entityreparent); what
  // a move needs of the serializer and loader.
  vi.stubGlobal('STREET', {
    notify: scene.notify,
    utils: {
      getElementData: (el) => ({
        id: el.id,
        className: el.className,
        name: el.getAttribute('data-layer-name'),
        components: {}
      }),
      createEntityFromObj: (data, parent, before) => {
        const el = data.entityElement;
        el.id = data.id;
        el.className = data.className;
        if (data.name) el.setAttribute('data-layer-name', data.name);
        el.pause = () => {};
        parent.insertBefore(el, before);
        if (data.components.position) {
          el.setAttribute('position', data.components.position);
        }
        return el;
      }
    }
  });
  // A-Frame behaviours the placement harness's element leaves out: a
  // multi-property component read as an object and set or reset one property
  // at a time, and `visible` reading true until set.
  const likeAFrame = (el) => {
    const set = el.setAttribute.bind(el);
    const get = el.getAttribute.bind(el);
    el.setAttribute = (name, a, b) => {
      if (name === 'shape' && typeof a === 'string' && b !== undefined) {
        return set('shape', { ...JSON.parse(get('shape') || '{}'), [a]: b });
      }
      return set(name, a);
    };
    el.getAttribute = (name) => {
      if (name === 'visible') return el.object3D.visible;
      if (name === 'shape') {
        return get('shape') ? JSON.parse(get('shape')) : null;
      }
      return get(name);
    };
    // removeAttribute(component, property) resets one property.
    const remove = el.removeAttribute.bind(el);
    el.removeAttribute = (name, property) => {
      if (name === 'shape' && property) {
        const { [property]: _gone, ...rest } = JSON.parse(get('shape') || '{}');
        return set('shape', rest);
      }
      return remove(name);
    };
  };
  // As A-Frame does, a created entity sends `loaded` once it is ready.
  observer = new MutationObserver((records) =>
    records.forEach((r) =>
      r.addedNodes.forEach((n) => {
        if (n.isEntity && !n.hasAttribute('shape-vertex')) {
          likeAFrame(n);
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
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const styleOf = (el) => {
  const v = el.getAttribute('shape');
  return typeof v === 'string' ? JSON.parse(v) : v;
};

describe('listShapePresets', () => {
  it('lists the materials, patterns and every style property with its default', () => {
    const presets = listShapePresetsHandler();
    const ids = presets.materials.map((m) => m.id);
    expect(ids).toEqual(
      expect.arrayContaining(['solid', 'concrete', 'grass', 'cracked-asphalt'])
    );
    expect(presets.materials.find((m) => m.id === 'grass')).toMatchObject({
      textured: true
    });
    expect(presets.patterns).toContain('stripes');
    expect(presets.style.fillOpacity).toEqual({
      type: 'integer',
      min: 0,
      max: 100,
      default: 40
    });
    expect(presets.style.fillMaterial.default).toBe('solid');
    expect(presets.style.curveType).toMatchObject({
      values: ['linear', 'smooth', 'arc'],
      default: 'linear'
    });
    expect(presets.limits.verticesPerShape).toBe(2000);
  });

  it('every tool is on the MCP list, the reads with the read tools', () => {
    const names = listMCPTools().map((t) => t.name);
    for (const name of [
      'shapeCreate',
      'shapeCreateBatch',
      'shapeUpdate',
      'getShape',
      'listShapePresets',
      'groupCreate',
      'groupUpdate',
      'groupAddEntities',
      'listGroups'
    ]) {
      expect(names).toContain(name);
    }
  });
});

describe('getShape and shapeUpdate', () => {
  async function island() {
    const { entityId } = await shapeCreateHandler({
      name: 'Island',
      closed: true,
      vertices: SQUARE,
      style: { fillMaterial: 'grass', fillOpacity: 100 }
    });
    return entityId;
  }

  it('reads a shape back in a form shapeCreate takes again', async () => {
    const id = await island();
    const shape = getShapeHandler({ entityId: id });
    expect(shape).toMatchObject({
      entityId: id,
      name: 'Island',
      parentId: null,
      closed: true,
      vertexCount: 4,
      coordinateSystem: 'local',
      vertices: SQUARE,
      areaM2: 200,
      warnings: []
    });
    expect(shape.style).toMatchObject({
      fillMaterial: 'grass',
      fillOpacity: 100
    });
    const again = await shapeCreateHandler({
      ...shape,
      entityId: undefined,
      dryRun: true
    });
    expect(again.areaM2).toBe(200);
  });

  it('changes the material without touching the geometry, one undo step', async () => {
    const id = await island();
    const before = getShapeHandler({ entityId: id }).vertices;
    const steps = history().undos.length;
    const result = await shapeUpdateHandler({
      entityId: id,
      style: { fillMaterial: 'concrete', lineColor: '#ffffff' }
    });
    expect(result.style).toMatchObject({
      fillMaterial: 'concrete',
      lineColor: '#ffffff',
      fillOpacity: 100
    });
    expect(result.vertices).toEqual(before);
    expect(history().undos.length).toBe(steps + 1);
    history().undo();
    expect(styleOf(document.getElementById(id))).toMatchObject({
      fillMaterial: 'grass'
    });
  });

  it('replaces the vertex array in place, keeping the id, and undoes it in one step', async () => {
    const id = await island();
    const el = document.getElementById(id);
    const hexagon = Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i;
      return [20 * Math.cos(a), 0, 20 * Math.sin(a)];
    });
    const grown = await shapeUpdateHandler({
      entityId: id,
      vertices: hexagon,
      name: 'Bigger'
    });
    expect(document.getElementById(id)).toBe(el);
    expect(grown).toMatchObject({
      entityId: id,
      name: 'Bigger',
      vertexCount: 6
    });
    grown.vertices.forEach((v, i) => {
      expect(v[0]).toBeCloseTo(hexagon[i][0], 3);
      expect(v[2]).toBeCloseTo(hexagon[i][2], 3);
    });
    const shrunk = await shapeUpdateHandler({
      entityId: id,
      vertices: SQUARE.slice(0, 3)
    });
    expect(shrunk.vertexCount).toBe(3);

    history().undo();
    expect(getShapeHandler({ entityId: id }).vertexCount).toBe(6);
    history().undo();
    expect(getShapeHandler({ entityId: id })).toMatchObject({
      vertexCount: 4,
      name: 'Island'
    });
  });

  it('opens and closes a shape, and refuses bad input without changing it', async () => {
    const id = await island();
    expect(
      (await shapeUpdateHandler({ entityId: id, closed: false })).closed
    ).toBe(false);
    await expect(
      shapeUpdateHandler({ entityId: id, style: { fillMaterial: 'lava' } })
    ).rejects.toThrow(/lava/);
    await expect(
      shapeUpdateHandler({ entityId: id, parentId: 'x' })
    ).rejects.toThrow(/groupAddEntities/);
    await expect(shapeUpdateHandler({ entityId: 'nope' })).rejects.toThrow(
      /no entity/
    );
  });
});

describe('groups', () => {
  it('creates nested named groups, fills them directly, and lists the tree', async () => {
    const site = await groupCreateHandler({ name: 'Roundabout' });
    const curbs = await groupCreateHandler({
      name: 'Curbs',
      parentId: site.groupId
    });
    const reference = await groupCreateHandler({
      name: 'Reference CAD Geometry',
      parentId: site.groupId,
      visible: false
    });
    expect(curbs.parentId).toBe(site.groupId);

    const batch = await shapeCreateBatchHandler({
      parentId: curbs.groupId,
      shapes: [
        {
          vertices: [
            [0, 0, 0],
            [10, 0, 0]
          ]
        },
        {
          vertices: [
            [0, 0, 5],
            [10, 0, 5]
          ]
        }
      ]
    });
    expect(batch.results.every((r) => r.parentId === curbs.groupId)).toBe(true);
    const ids = batch.results.map((r) => r.entityId);
    expect(
      ids.map((id) => document.getElementById(id).parentElement.id)
    ).toEqual([curbs.groupId, curbs.groupId]);

    const [tree] = listGroupsHandler().groups;
    expect(tree).toMatchObject({
      groupId: site.groupId,
      name: 'Roundabout',
      childCount: 2,
      entityCount: 2
    });
    expect(tree.groups.map((g) => [g.name, g.visible, g.entityCount])).toEqual([
      ['Curbs', true, 2],
      ['Reference CAD Geometry', false, 0]
    ]);
    expect(document.getElementById(reference.groupId).object3D.visible).toBe(
      false
    );
  });

  it('refuses shapes into something that is not a group', async () => {
    const result = await shapeCreateBatchHandler({
      parentId: 'nowhere',
      shapes: [{ vertices: SQUARE }]
    });
    expect(result.created).toBe(0);
    expect(result.results[0].errors[0]).toMatch(/parentId: no entity/);
  });

  it('renames and hides a group as one undo step', async () => {
    const g = await groupCreateHandler({ name: 'Markings' });
    const steps = history().undos.length;
    const result = await groupUpdateHandler({
      groupId: g.groupId,
      name: 'Pavement Markings',
      visible: false
    });
    expect(result).toMatchObject({
      name: 'Pavement Markings',
      visible: false,
      changes: 2
    });
    expect(history().undos.length).toBe(steps + 1);
    history().undo();
    const el = document.getElementById(g.groupId);
    expect(el.getAttribute('data-layer-name')).toBe('Markings');
    expect(el.object3D.visible).toBe(true);
  });

  it('moves shapes into a group keeping their world position', async () => {
    const { entityId } = await shapeCreateHandler({
      vertices: [
        [100, 0, 0],
        [110, 0, 0]
      ]
    });
    const g = await groupCreateHandler({ name: 'Curbs' });
    document.getElementById(g.groupId).setAttribute('position', '50 0 0');
    const result = await groupAddEntitiesHandler({
      groupId: g.groupId,
      entityIds: [entityId, 'missing'],
      atomic: false
    });
    await settle();
    expect(result.moved).toEqual([entityId]);
    expect(result.refused).toEqual([
      { entityId: 'missing', reason: 'no such entity' }
    ]);
    const el = document.getElementById(entityId);
    expect(el.parentElement.id).toBe(g.groupId);
    el.object3D.updateWorldMatrix(true, false);
    const world = el.object3D.getWorldPosition(new THREE.Vector3());
    expect(world.x).toBeCloseTo(105, 6);

    const atomic = await groupAddEntitiesHandler({
      groupId: g.groupId,
      entityIds: [g.groupId]
    });
    expect(atomic.moved).toEqual([]);
    expect(atomic.refused[0].reason).toMatch(/itself/);
  });

  it('refuses moving both a child and its ancestor group to avoid duplicate DOM IDs, and preserves insertion order', async () => {
    const g1 = await groupCreateHandler({ name: 'Source' });
    const g2 = await groupCreateHandler({ name: 'Dest' });
    const c1 = await shapeCreateHandler({
      parentId: g1.groupId,
      vertices: [
        [0, 0, 0],
        [5, 0, 0]
      ]
    });
    const conflict = await groupAddEntitiesHandler({
      groupId: g2.groupId,
      entityIds: [c1.entityId, g1.groupId]
    });
    expect(conflict.moved).toEqual([]);
    expect(conflict.refused).toHaveLength(1);
    expect(conflict.refused[0].entityId).toBe(c1.entityId);
    expect(document.querySelectorAll(`[id="${c1.entityId}"]`)).toHaveLength(1);

    const a = await shapeCreateHandler({
      vertices: [
        [0, 0, 0],
        [2, 0, 0]
      ]
    });
    const b = await shapeCreateHandler({
      vertices: [
        [0, 0, 5],
        [2, 0, 5]
      ]
    });
    await groupAddEntitiesHandler({
      groupId: g2.groupId,
      entityIds: [a.entityId, b.entityId]
    });
    await settle();
    const idsInDest = [...document.getElementById(g2.groupId).children].map(
      (el) => el.id
    );
    expect(idsInDest).toEqual([a.entityId, b.entityId]);
  });
});
