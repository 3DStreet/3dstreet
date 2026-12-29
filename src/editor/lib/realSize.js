/* global THREE */
import { detachedReplacement } from './detachClone.js';

// Real-world dimensions of primitives and models (#2205): what a geometry
// property measures once the entity's own scale is applied, how large a model
// is, and the edits that set those while the base stays where it is.

// Which scale axes stretch each length property of a primitive. A radius
// spans several axes, so it has a real size only while those scale equally.
const BOX = { width: ['x'], height: ['y'], depth: ['z'] };
const FLAT_ROUND = ['x', 'y'];
const UPRIGHT_ROUND = ['x', 'z'];
const ALL = ['x', 'y', 'z'];
const LENGTH_AXES = {
  box: BOX,
  'below-box': BOX,
  pyramid: BOX,
  plane: { width: ['x'], height: ['y'] },
  circle: { radius: FLAT_ROUND },
  ring: { radiusInner: FLAT_ROUND, radiusOuter: FLAT_ROUND },
  cylinder: { height: ['y'], radius: UPRIGHT_ROUND },
  capsule: { height: ['y'], radius: UPRIGHT_ROUND },
  cone: {
    height: ['y'],
    radiusBottom: UPRIGHT_ROUND,
    radiusTop: UPRIGHT_ROUND
  },
  sphere: { radius: ALL },
  dodecahedron: { radius: ALL },
  icosahedron: { radius: ALL },
  octahedron: { radius: ALL },
  tetrahedron: { radius: ALL },
  torus: { radius: ALL, radiusTubular: ALL },
  torusKnot: { radius: ALL, radiusTubular: ALL }
};

/** The primitives that stand on something, so can be anchored at the base. */
const ANCHORABLE = ['box', 'cylinder', 'cone', 'sphere', 'capsule', 'pyramid'];

export function canAnchorBase(entity) {
  return ANCHORABLE.includes(entity.getAttribute('geometry')?.primitive);
}

/** The names of a primitive's length properties. */
export function lengthProperties(primitive) {
  return Object.keys(LENGTH_AXES[primitive] || {});
}

/**
 * What to multiply a length property by to get its real size, or null when
 * it has none: an uneven scale turned the circle into an ellipse, or a zero
 * scale flattened it.
 */
export function lengthScale(primitive, property, scale) {
  const axes = LENGTH_AXES[primitive]?.[property];
  if (!axes) return null;
  const factors = axes.map((axis) => Math.abs(scale[axis]));
  const first = factors[0];
  if (!(first > 0)) return null;
  return factors.every((f) => Math.abs(f - first) <= first * 1e-6)
    ? first
    : null;
}

const vec = ({ x, y, z }) => ({ x, y, z });

// The entity's position moved `offsetY` along its own up axis.
function shiftedPosition(object3D, offsetY) {
  const shift = new THREE.Vector3(0, offsetY, 0).applyQuaternion(
    object3D.quaternion
  );
  return vec(object3D.position.clone().add(shift));
}

/**
 * Anchor a primitive at its base, or back at its center, without moving what
 * is drawn: the origin moves, so the position is rewritten in the same step.
 */
export function setBaseAnchor(entity, anchored) {
  if (entity.hasAttribute('base-anchor') === anchored) return undefined;
  const { geometry } = entity.getObject3D('mesh');
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const baseY = geometry.boundingBox.min.y * entity.object3D.scale.y;
  return AFRAME.INSPECTOR.execute(
    'multi',
    [
      [
        'entityupdate',
        {
          entity,
          component: 'position',
          value: shiftedPosition(entity.object3D, anchored ? baseY : -baseY)
        }
      ],
      [
        anchored ? 'componentadd' : 'componentremove',
        { entity, component: 'base-anchor', value: '' }
      ]
    ],
    anchored ? 'Anchor at base' : 'Anchor at center'
  );
}

// A box survives a quarter turn exactly; any other turn inflates it.
function isAxisAligned(matrix) {
  const e = matrix.elements;
  for (let col = 0; col < 3; col++) {
    const v = [0, 1, 2].map((row) => Math.abs(e[col * 4 + row]));
    const largest = Math.max(...v);
    if (v.filter((n) => n > largest * 1e-5).length > 1) return false;
  }
  return true;
}

/**
 * The box a model fills in its entity's own frame, before the entity's scale,
 * or null while it has not loaded. Exact for parts turned inside the model
 * too: a loose box would make every size typed from it wrong.
 */
export function measureModel(entity) {
  const root = entity.object3D;
  // A batched model's own meshes were stripped; batch-models leaves its box.
  const batched = root._batchLocalBbox;
  if (batched && !batched.isEmpty()) return batched.clone();
  const mesh = entity.getObject3D('mesh');
  if (!mesh) return null;

  root.updateWorldMatrix(true, false);
  mesh.updateWorldMatrix(false, true);
  if (Math.abs(root.matrixWorld.determinant()) < 1e-12) return null;
  const toLocal = root.matrixWorld.clone().invert();
  const toRoot = new THREE.Matrix4();
  const part = new THREE.Box3();
  const point = new THREE.Vector3();
  const box = new THREE.Box3();

  mesh.traverse((node) => {
    const position = node.isMesh && node.geometry?.attributes?.position;
    if (!position) return;
    toRoot.multiplyMatrices(toLocal, node.matrixWorld);
    if (isAxisAligned(toRoot) || node.isInstancedMesh || node.isBatchedMesh) {
      // Skinned and instanced meshes keep the box of their posed result on
      // the object; the geometry's own is the rest pose.
      const source = node.boundingBox !== undefined ? node : node.geometry;
      if (!source.boundingBox) source.computeBoundingBox();
      box.union(part.copy(source.boundingBox).applyMatrix4(toRoot));
      return;
    }
    for (let i = 0; i < position.count; i++) {
      box.expandByPoint(node.getVertexPosition(i, point).applyMatrix4(toRoot));
    }
  });
  return box.isEmpty() ? null : box;
}

/** The real width, height and depth of a measured box at `scale`. */
export function sizeOf(box, scale) {
  const size = box.getSize(new THREE.Vector3());
  return {
    width: size.x * Math.abs(scale.x),
    height: size.y * Math.abs(scale.y),
    depth: size.z * Math.abs(scale.z)
  };
}

/**
 * Scale a model in proportion until `dimension` (width, height or depth)
 * measures `target` metres, keeping its base where it is: many generated
 * models have their origin at the middle and would sink into the ground.
 * Repeats (a dragged field) merge into one undo step, so whether the position
 * is written depends on the model alone, never on how small this step is.
 */
export function resizeModel(sized, box, dimension, target) {
  // The first step of a drag detaches a street clone, and the field goes on
  // naming the removed clone, whose pose A-Frame has reset: work from the
  // model it became, once that has its own pose.
  const detached = detachedReplacement(sized);
  if (detached && !detached.hasLoaded) return undefined;
  const entity = detached ?? sized;
  const { object3D } = entity;
  const current = sizeOf(box, object3D.scale)[dimension];
  if (!(target > 0) || !(current > 0)) return undefined;
  if (Math.abs(target - current) < 1e-4) return undefined;
  const mergeKey = 'resize';
  const ratio = target / current;
  const scale = vec(object3D.scale.clone().multiplyScalar(ratio));
  const commands = [
    ['entityupdate', { entity, component: 'scale', value: scale, mergeKey }]
  ];
  if (Math.abs(box.min.y) > 1e-6) {
    const drop = box.min.y * (object3D.scale.y - scale.y);
    commands.push([
      'entityupdate',
      {
        entity,
        component: 'position',
        value: shiftedPosition(object3D, drop),
        mergeKey
      }
    ]);
  }
  return AFRAME.INSPECTOR.execute('multi', commands, 'Resize');
}
