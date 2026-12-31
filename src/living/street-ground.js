import * as T from 'three';
import { isStreetFootprint } from './settings.js';

// The terrain grid is much coarser than a street. Moving just the vertices
// inside its footprint can miss the entire road. Cut the intersecting faces
// at the footprint and blend back to the untouched terrain over a short bank.
const BANK = 2;
const vector = new T.Vector3();

function footprint(component, mesh) {
  const world = mesh.matrixWorld.clone();
  const width = vector.setFromMatrixColumn(world, 0).length();
  const length = vector.setFromMatrixColumn(world, 2).length();
  if (!width || !length) return null;
  // getFlattenMesh's auto proxy is a unit XZ rectangle. Leave its orientation
  // intact and express distances to its edges in metres.
  world.scale(new T.Vector3(1 / width, 1, 1 / length));
  const inverse = world.clone().invert();
  const e = inverse.elements;
  if (Math.abs(e[5]) < 1e-6) return null;
  const x = width / 2;
  const z = length / 2;
  const bounds = new T.Box3(
    new T.Vector3(-x - BANK, 0, -z - BANK),
    new T.Vector3(x + BANK, 0, z + BANK)
  ).applyMatrix4(world);
  bounds.min.y -= 500;
  bounds.max.y += 500;
  return { owner: component.el, inverse, x, z, bounds };
}

// Keep position, texture distance and material attributes continuous across
// newly introduced edges. Shared intersections are emitted on both sides.
function split(polygon, axis, edge, out) {
  if (
    polygon.every((v) => v[axis] <= edge) ||
    polygon.every((v) => v[axis] >= edge)
  ) {
    out.push(polygon);
    return;
  }
  let prev = polygon[polygon.length - 1];
  const lo = [];
  const hi = [];
  for (const v of polygon) {
    const a = prev[axis] - edge;
    const b = v[axis] - edge;
    if (a * b < 0) {
      const t = a / (a - b);
      const cut = v.map((n, i) => prev[i] + (n - prev[i]) * t);
      lo.push(cut);
      hi.push(cut);
    }
    if (b <= 0) lo.push(v);
    if (b >= 0) hi.push(v);
    prev = v;
  }
  if (lo.length >= 3) out.push(lo);
  if (hi.length >= 3) out.push(hi);
}

function fit(polygon, pad) {
  const e = pad.inverse.elements;
  const verts = polygon.map((v) => {
    const [x, y, z] = v;
    const dy = (e[1] * x + e[5] * y + e[9] * z + e[13]) / e[5];
    const local = vector.set(x, y - dy, z).applyMatrix4(pad.inverse);
    return [...v, local.x, local.z, dy];
  });
  let parts = [verts];
  for (const [axis, r] of [
    [8, pad.x],
    [9, pad.z]
  ]) {
    if (
      verts.every((v) => v[axis] < -r - BANK) ||
      verts.every((v) => v[axis] > r + BANK)
    ) {
      return [polygon];
    }
    for (const edge of [-r - BANK, -r, r, r + BANK]) {
      const next = [];
      for (const part of parts) split(part, axis, edge, next);
      parts = next;
    }
  }
  return parts.map((part) =>
    part.map((v) => {
      const distance = Math.max(
        0,
        Math.abs(v[8]) - pad.x,
        Math.abs(v[9]) - pad.z
      );
      const result = v.slice(0, 8);
      result[1] -= v[10] * Math.max(0, 1 - distance / BANK);
      return result;
    })
  );
}

function buildPatch(mesh, pads) {
  const geometry = mesh.geometry;
  const blocks = geometry.userData.groundIndex;
  const { pos4, attr } = geometry.attributes;
  const indices = geometry.index.array;
  const inverse = mesh.matrixWorld.clone().invert();
  const bounds = new T.Box3();
  // Compare cell bounds in packed coordinates. Transform the much smaller
  // set of footprints once per tile instead of every cell in every tile.
  const localPads = pads.map((pad) => {
    const box = pad.bounds.clone().applyMatrix4(inverse);
    box.min.multiplyScalar(32767);
    box.max.multiplyScalar(32767);
    return { box, pad };
  });
  const positions = [];
  const attributes = [];
  const faces = [];
  const removed = new Map();
  const read = (i) => {
    vector.fromBufferAttribute(pos4, i).applyMatrix4(mesh.matrixWorld);
    return [
      vector.x,
      vector.y,
      vector.z,
      pos4.getW(i),
      attr.getX(i),
      attr.getY(i),
      attr.getZ(i),
      attr.getW(i)
    ];
  };
  for (let i = 0; i < blocks.length; ) {
    const end = i + 7 + blocks[i + 6];
    bounds.min.fromArray(blocks, i);
    bounds.max.fromArray(blocks, i + 3);
    const nearby = localPads.filter(({ box }) => box.intersectsBox(bounds));
    if (nearby.length) {
      for (let j = i + 7; j < end; j++) {
        const k = blocks[j];
        const triangle = [
          read(indices[k]),
          read(indices[k + 1]),
          read(indices[k + 2])
        ];
        let parts = [triangle];
        for (const { pad } of nearby) {
          parts = parts.flatMap((part) => fit(part, pad));
        }
        if (parts.length === 1 && parts[0] === triangle) continue;
        removed.set(k, indices[k + 1]);

        for (const part of parts) {
          const first = positions.length / 4;
          for (const v of part) {
            vector.fromArray(v).applyMatrix4(inverse);
            positions.push(vector.x, vector.y, vector.z, v[3]);
            attributes.push(v[4], v[5], v[6], v[7]);
          }
          for (let j = 2; j < part.length; j++) {
            faces.push(first, first + j - 1, first + j);
          }
        }
      }
    }
    i = end;
  }
  if (!removed.size) return null;

  const g = new T.BufferGeometry();
  const data = new T.InterleavedBuffer(new Float32Array(positions), 4);
  g.setAttribute('pos4', new T.InterleavedBufferAttribute(data, 4, 0));
  g.setAttribute('position', new T.InterleavedBufferAttribute(data, 3, 0));
  g.setAttribute('attr', new T.Float32BufferAttribute(attributes, 4));
  g.setIndex(faces);
  g.computeBoundsTree?.();
  const patch = new T.Mesh(g, mesh.material);
  // Hide only the replaced faces, once the replacement is ready. Index
  // offsets stay stable for both the spatial index and the original grade.
  for (const k of removed.keys()) indices[k + 1] = indices[k];
  geometry.index.needsUpdate = true;
  patch.renderOrder = mesh.renderOrder;
  mesh.add(patch);
  patch.updateWorldMatrix(false, false);
  return { patch, removed, pads };
}

function restore(mesh, { patch, removed }) {
  const index = mesh.geometry.index;
  for (const [k, value] of removed) index.array[k + 1] = value;
  index.needsUpdate = true;
  patch.removeFromParent();
  patch.geometry.dispose();
}

// Per instance, x is the vertical shift along the bank and y masks the
// trunk or lamp when its base lies on the pavement. The native positions
// stay untouched and the same attribute also drives tree shadows.
function fitInstances(mesh, pads) {
  const { inst, position, streetFit } = mesh.geometry.attributes;
  const sphere = mesh.geometry.boundingSphere
    .clone()
    .applyMatrix4(mesh.matrixWorld);
  const nearby = pads.filter((pad) => pad.bounds.intersectsSphere(sphere));
  if (!nearby.length) return false;
  const base = new T.Vector3();
  let touched = false;
  for (let i = 0; i < streetFit.count; i++) {
    base.fromBufferAttribute(inst ?? position, i);
    // Lamp meshes carry this scale in their transform. Trees use it only
    // for the packed roots, so the canopy can be modelled in metres.
    if (inst) base.multiplyScalar(32767 / 16);
    base.applyMatrix4(mesh.matrixWorld);
    const y = base.y;
    let hidden = false;
    for (const pad of nearby) {
      if (!pad.bounds.containsPoint(base)) continue;
      const e = pad.inverse.elements;
      const dy = (e[1] * base.x + e[5] * base.y + e[9] * base.z + e[13]) / e[5];
      const local = vector
        .set(base.x, base.y - dy, base.z)
        .applyMatrix4(pad.inverse);
      const distance = Math.max(
        Math.abs(local.x) - pad.x,
        Math.abs(local.z) - pad.z
      );
      if (distance <= 0) {
        hidden = true;
        break;
      }
      if (distance < BANK) base.y -= dy * (1 - distance / BANK);
    }
    if (hidden || y !== base.y) {
      streetFit.setXY(i, base.y - y, Number(hidden));
      touched = true;
    }
  }
  if (touched) streetFit.needsUpdate = true;
  return touched;
}

// Derived draw geometry only. The tile's source vertices, the street pose
// and the geo-flatten settings are never rewritten. Discard patches when the
// LOD changes, the footprint moves, or a gizmo temporarily suspends it.
export class StreetGround {
  patches = new Map();
  instances = new Set();
  footprints = new Set();
  update(groups, components) {
    if (!components.length && !this.signature) return false;
    const pads = [];
    const key = [];
    for (const component of components) {
      if (!isStreetFootprint(component)) continue;
      component.el.object3D.updateWorldMatrix(true, false);
      const proxy = component.getFlattenMesh();
      if (!proxy) continue;
      const pad = footprint(component, proxy);
      if (!pad) continue;
      pads.push(pad);
      key.push(proxy.id, ...proxy.matrixWorld.elements);
    }
    const ground = pads.length
      ? groups.filter((g) =>
          g.children.some(
            (m) =>
              m.geometry?.userData.groundIndex ||
              m.geometry?.attributes.streetFit
          )
        )
      : [];
    key.push(...ground.map((g) => g.id));
    const signature = key.join(',');
    if (signature === this.signature) return false;
    this.signature = signature;
    this.clear();
    if (!pads.length) return true;
    for (const pad of pads) this.footprints.add(pad.owner);
    for (const group of ground) {
      group.updateWorldMatrix(true, true);
      for (const mesh of group.children) {
        if (mesh.geometry?.attributes.streetFit && fitInstances(mesh, pads)) {
          this.instances.add(mesh.geometry.attributes.streetFit);
        }
        if (!mesh.geometry?.userData.groundIndex) continue;
        const result = buildPatch(mesh, pads);
        if (result) this.patches.set(mesh, result);
      }
    }
    return true;
  }
  clear() {
    this.footprints.clear();
    for (const attr of this.instances) {
      attr.array.fill(0);
      attr.needsUpdate = true;
    }
    this.instances.clear();
    this.patches.forEach((entry, mesh) => restore(mesh, entry));
    this.patches.clear();
  }
}
