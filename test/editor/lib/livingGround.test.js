import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as T from 'three';
import { indexGround } from '@/living/ground-index.js';
import { castGround } from '@/living/ground.js';
import { StreetGround } from '@/living/street-ground.js';
import { NativeBoston } from '@/living/boston.js';
import {
  pickPlacementSurface,
  managedStreetOrigin
} from '@/editor/lib/placementSurface.js';
import { EasyGizmoProbe } from '@/editor/lib/gizmos/easyGizmoProbe.js';
import { evaluatePath } from '@/editor/lib/gizmos/easyGizmoGround.js';
import { worldHitNormal } from '@/editor/lib/nav-experimental/cursorAnchor.js';

let scene, probe, tiles;

function tile(y, { slope = 0, x = 0 } = {}) {
  // 100 m square. The two big triangles extend well beyond their centroid cell.
  const vertices = new Int16Array(
    [
      -50,
      y - slope,
      -50,
      0,
      -50,
      y - slope,
      50,
      0,
      50,
      y + slope,
      50,
      0,
      50,
      y + slope,
      -50,
      0
    ].map((v) => v * 16)
  );
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const g = new T.BufferGeometry();
  g.setAttribute('pos4', new T.BufferAttribute(vertices, 4, true));
  g.setAttribute('attr', new T.BufferAttribute(new Uint8Array(16), 4, true));
  g.setIndex(new T.BufferAttribute(indices, 1));
  g.boundingSphere = new T.Sphere(new T.Vector3(), 0.5);
  g.userData.groundIndex = indexGround(vertices, indices, 1000);
  const mesh = new T.Mesh(g, new T.MeshBasicMaterial());
  mesh.scale.setScalar(32767 / 16);
  const group = new T.Group();
  group.position.x = x;
  group.add(mesh);
  tiles.group.add(group);
  tiles.visibleTiles.add({ engineData: { scene: group } });
  scene.object3D.updateMatrixWorld(true);
  return group;
}

function down(x = 0, z = 1) {
  return new T.Raycaster(new T.Vector3(x, 100, z), new T.Vector3(0, -1, 0));
}

beforeEach(() => {
  scene = document.createElement('div');
  scene.object3D = new T.Scene();
  const geo = document.createElement('div');
  geo.setAttribute('street-geo', '');
  scene.append(geo);
  const layer = document.createElement('div');
  geo.append(layer);
  layer.setAttribute('data-ignore-raycaster', '');
  layer.components = { 'geo-layer': { data: { source: 'living' } } };
  geo.components = { 'street-geo': { living: layer } };
  tiles = { group: new T.Group(), visibleTiles: new Set() };
  tiles.streets = new StreetGround();
  tiles.group.raycast = (rc, hits) =>
    castGround(tiles, rc, hits, tiles.streets.patches);
  layer.getObject3D = () => tiles.group;
  tiles.group.el = layer;
  scene.object3D.add(tiles.group);
  vi.stubGlobal('AFRAME', { scenes: [scene] });
  probe = new EasyGizmoProbe(scene);
});
afterEach(() => {
  tiles.streets.clear();
  probe.dispose();
  vi.unstubAllGlobals();
});

describe('Living Cities terrain in the editor', () => {
  it('finds ground at the four-way seam under the Boston pin', () => {
    tiles.group.position.y = -8.375;
    for (const x of [-50, 50]) {
      for (const z of [-50, 50]) {
        const group = tile(8.375, { x });
        group.position.z = z;
        group.rotation.y = -Math.PI / 2;
      }
    }
    scene.object3D.updateMatrixWorld(true);
    const hits = down(0, 0).intersectObject(tiles.group);
    expect(new Set(hits.map((hit) => hit.object)).size).toBe(4);
    for (const hit of hits) expect(hit.point.y).toBeCloseTo(0, 8);
    expect(down(0.000001, -0.000002).intersectObject(tiles.group)).toHaveLength(
      1
    );
  });

  it('uses the same sloping surface for drops, streets and the gizmo across a seam', () => {
    tile(5, { x: -50, slope: 5 });
    tile(15, { x: 50, slope: 5 });
    for (const x of [-1, 0, 1]) {
      for (const kind of ['furniture', 'street', 'building']) {
        expect(pickPlacementSurface(down(x), kind).y).toBeCloseTo(10 + x * 0.1);
      }
      const { above } = probe.probeColumn(x, 1, 0);
      expect(above.cls).toBe('tiles');
      expect(above.y).toBeCloseTo(10 + x * 0.1);
      expect(worldHitNormal(above.hit).x).toBeCloseTo(-0.0995);
    }
    const path = evaluatePath({
      from: { x: -3, z: 1 },
      to: { x: 3, z: 1 },
      fromSupportY: 9.7,
      probeAt: probe.probeColumn.bind(probe),
      budget: 40
    });
    expect(path.continuous).toBe(true);
    expect(path.supportY).toBeCloseTo(10.3);
  });

  it('follows the hillside across scene zero and keeps the pavement at ground level', () => {
    tile(8.375, { slope: 5 });
    tiles.group.position.y = -8.375;
    scene.object3D.updateMatrixWorld(true);
    for (const x of [-10, 0, 10]) {
      const y = x / 10;
      const cursor = pickPlacementSurface(down(x), 'street');
      expect(cursor.y).toBeCloseTo(y);
      expect(managedStreetOrigin(cursor).y).toBeCloseTo(y - 0.15);
      expect(pickPlacementSurface(down(x)).y).toBeCloseTo(y);
      expect(probe.probeColumn(x, 1, 2).below.y).toBeCloseTo(y);
    }
  });

  it('follows the rendered LOD, hidden parents and unloaded coverage', () => {
    const coarse = tile(7);
    const detail = tile(8);
    detail.visible = false;
    expect(pickPlacementSurface(down()).y).toBeCloseTo(7);
    coarse.visible = false;
    detail.visible = true;
    expect(pickPlacementSurface(down()).y).toBeCloseTo(8);
    scene.object3D.visible = false;
    expect(pickPlacementSurface(down())).toBeNull();
    scene.object3D.visible = true;
    expect(pickPlacementSurface(down(80), 'street')).toBeNull();
    tiles.visibleTiles.clear();
    expect(probe.probeColumn(0, 1, 10).below).toBeNull();
  });

  it('transforms oblique rays and normals with the scene origin, respecting near and far', () => {
    tile(10, { slope: 5 });
    tiles.group.position.set(100, 3, 200);
    tiles.group.rotation.y = -Math.PI / 2;
    scene.object3D.updateMatrixWorld(true);
    const rc = new T.Raycaster(
      new T.Vector3(99, 24, 220),
      new T.Vector3(0, -1, -1).normalize()
    );
    const hit = rc.intersectObject(tiles.group)[0];
    expect(hit.point.distanceTo(new T.Vector3(99, 14, 210))).toBeLessThan(
      0.0001
    );
    expect(worldHitNormal(hit).z).toBeCloseTo(-0.0995);
    rc.far = 14;
    expect(pickPlacementSurface(rc)).toBeNull();
    rc.far = Infinity;
    rc.near = 15;
    expect(pickPlacementSurface(rc)).toBeNull();
  });

  it('keeps ground and decks separate and skips non-ground meshes', () => {
    const base = tile(4);
    tile(12);
    const scatter = new T.Mesh(new T.BoxGeometry(10, 10, 10));
    scatter.raycast = vi.fn();
    base.add(scatter);
    const { below, above } = probe.probeColumn(0, 1, 6);
    expect(below.y).toBeCloseTo(4);
    expect(above.y).toBeCloseTo(12);
    expect(scatter.raycast).not.toHaveBeenCalled();
  });

  it('rejects references outside the packed vertex buffer', () => {
    expect(() =>
      indexGround(new Int16Array(8), new Uint16Array([0, 1, 2]), 1000)
    ).toThrow(/index/);
  });
});

function streetAt(y) {
  const el = document.createElement('div');
  el.setAttribute('managed-street', '');
  el.object3D = new T.Group();
  const mesh = new T.Mesh(new T.PlaneGeometry(1, 1));
  mesh.scale.set(10, 1, 60);
  mesh.position.y = y;
  return {
    el,
    data: { mode: 'auto' },
    mesh,
    getFlattenMesh() {
      mesh.updateMatrixWorld();
      return mesh;
    }
  };
}

describe('managed street grade on Living terrain', () => {
  it('fits trees and lamps along the bank and restores them when the footprint moves', () => {
    const road = streetAt(8);
    const city = new NativeBoston({ group: new T.Group() });
    // Three roots at Y=10, at the road centre, a metre onto the bank and
    // clear of both. Native XYZ is east/up/south in sixteenths of a metre.
    const packed = new Int16Array([
      0, 160, 0, 100, 0, 160, -96, 80, 0, 160, -160, 60
    ]);
    const original = packed.slice();
    const group = city.build('t/0_0.bin', { t: packed, l: packed.slice() });
    group.position.set(0, 0, 0);
    const fits = group.children.map((m) => m.geometry.attributes.streetFit);
    expect(fits).toHaveLength(2);
    const update = () => city.streets.update([group], [road]);
    expect(update()).toBe(true);
    for (const fit of fits) {
      expect(fit.getY(0)).toBe(1);
      expect(fit.getY(1)).toBe(0);
      expect(fit.getX(1)).toBeCloseTo(-1);
      expect(fit.getX(2)).toBe(0);
      expect(fit.getY(2)).toBe(0);
    }
    expect(update()).toBe(false);
    road.mesh.position.x = 10;
    update();
    for (const fit of fits) {
      expect(fit.getY(0)).toBe(0);
      expect(fit.getY(2)).toBe(1);
    }
    city.streets.update([], [road]);
    for (const fit of fits) expect(fit.array.every((v) => v === 0)).toBe(true);
    road.mesh.rotation.y = Math.PI / 2;
    update();
    for (const fit of fits) expect(fit.getY(0)).toBe(1);
    city.streets.update([group], []);
    for (const fit of fits) expect(fit.array.every((v) => v === 0)).toBe(true);
    expect(packed).toEqual(original);
    city.dispose();
  });

  it('aligns the road with the cursor without affecting the fallback plane or deliberate offsets', () => {
    tile(9);
    const cursor = pickPlacementSurface(down(), 'street');
    expect(managedStreetOrigin(cursor).y).toBeCloseTo(8.85);
    expect(cursor.y).toBeCloseTo(9);
    const custom = new T.Vector3(10, 20, 10);
    expect(managedStreetOrigin(custom)).toBe(custom);
    const outside = new T.Vector3(65, 0, 0);
    expect(managedStreetOrigin(outside)).toBe(outside);
  });

  it('cuts through large faces with no vertex inside, restores on suspension, and excludes its own cut', () => {
    const group = tile(10, { slope: 5 });
    const road = streetAt(8);
    const original = group.children[0].geometry.index.array.slice();
    const update = (components) => tiles.streets.update([group], components);
    expect(update([road])).toBe(true);
    expect(update([road])).toBe(false);
    for (const z of [-29, 0, 29]) {
      for (const x of [-4, 0, 4]) {
        expect(pickPlacementSurface(down(x, z)).y).toBeCloseTo(8, 4);
      }
    }
    expect(pickPlacementSurface(down(10)).y).toBeCloseTo(11, 4);
    probe.excludeEl = road.el;
    expect(probe.probeColumn(2, 1, 20).below.y).toBeCloseTo(10.2, 4);
    expect(update([])).toBe(true);
    expect(group.children[0].geometry.index.array).toEqual(original);
    expect(group.children[0].children).toHaveLength(0);
    expect(pickPlacementSurface(down(2)).y).toBeCloseTo(10.2, 4);
  });

  it('updates rotated footprints, replacing coarse cuts on refinement', () => {
    const road = streetAt(7);
    const group = tile(4);
    tiles.streets.update([group], [road]);
    expect(pickPlacementSurface(down(20)).y).toBeCloseTo(4, 4);
    road.mesh.rotation.y = Math.PI / 2;
    road.mesh.position.y = 6;
    tiles.streets.update([group], [road]);
    expect(pickPlacementSurface(down(20)).y).toBeCloseTo(6, 4);
    expect(pickPlacementSurface(down(1, 20)).y).toBeCloseTo(4, 4);
    const detail = tile(5);
    group.visible = false;
    tiles.streets.update([detail], [road]);
    expect(group.children[0].children).toHaveLength(0);
    expect(pickPlacementSurface(down(20)).y).toBeCloseTo(6, 4);
    expect(pickPlacementSurface(down(1, 20)).y).toBeCloseTo(5, 4);
  });
});
