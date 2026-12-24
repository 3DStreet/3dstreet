/**
 * Snapshot the live scene as plain world-space meshes for the path tracer.
 *
 * three-gpu-pathtracer reads ordinary one-material meshes only. The live
 * scene is mostly BatchedMesh and InstancedMesh, poses its people with
 * skeletons, and mixes in helpers and custom shaders. This walks it once and
 * writes one merged mesh per material, with materials and textures cloned:
 * nothing here shares GPU state with, or changes, the viewport.
 */
import * as THREE from 'three';
import { REFERENCE_STENCIL } from '../../../tested/transparent-layering.js';
import { MARKING_ALPHA_TEST } from '../../../tested/street-segment-utils.js';
import { SURFACE, setSurfaceKind } from './tracerPatches.js';

/** Triangles kept; past it the least visible objects are dropped. */
export const DEFAULT_MAX_TRIANGLES = 2_500_000;

const COLOR_MAPS = ['map', 'emissiveMap', 'alphaMap'];
const DATA_MAPS = [
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'clearcoatMap',
  'clearcoatRoughnessMap',
  'transmissionMap'
];
const SCALARS = [
  'roughness',
  'metalness',
  'emissiveIntensity',
  'clearcoat',
  'clearcoatRoughness',
  'transmission',
  'thickness',
  'ior',
  'attenuationDistance',
  'specularIntensity',
  'sheen',
  'sheenRoughness'
];
const COLORS = ['emissive', 'attenuationColor', 'specularColor', 'sheenColor'];

/** Whether a material is a surface the path tracer can shade. */
export function isTraceableMaterial(material) {
  return !!(
    material &&
    material.visible !== false &&
    material.colorWrite !== false &&
    material.color?.isColor &&
    !material.isShaderMaterial &&
    !material.isShadowMaterial &&
    !material.wireframe &&
    !(material.transparent && material.opacity <= 0.01)
  );
}

/**
 * Exporters that know nothing about metal write 0.5 / 0.5 (SketchUp) or leave
 * glTF's defaults, 1 / 1. The viewport hides it; path traced, half-metal
 * leaves are nearly black.
 */
function hasPlaceholderMetalness({ metalness, roughness, metalnessMap }) {
  return (
    !metalnessMap &&
    metalness === roughness &&
    (metalness === 0.5 || metalness === 1)
  );
}

/** A smooth, untextured, see-through surface: the catalog's vehicle windows. */
function isGlass(source) {
  return (
    source.transparent &&
    source.opacity <= 0.6 &&
    source.roughness <= 0.2 &&
    !source.transmission &&
    !source.map &&
    !source.alphaMap
  );
}

const greenTextures = new WeakMap();

/** Whether what shows of a cutout texture is mostly green. */
function isGreen(texture) {
  const { image } = texture;
  if (!image || typeof document === 'undefined') return false;
  if (!greenTextures.has(image)) {
    let green = false;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 32;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(image, 0, 0, 32, 32);
      const { data } = ctx.getImageData(0, 0, 32, 32);
      const sum = [0, 0, 0];
      for (let i = 0; i < data.length; i += 4) {
        for (let c = 0; c < 3; c++) sum[c] += data[i + c] * data[i + 3];
      }
      green = sum[1] > sum[0] && sum[1] > sum[2] * 1.15;
    } catch {
      // Compressed or cross-origin: unreadable, so treat it as any cutout.
    }
    greenTextures.set(image, green);
  }
  return greenTextures.get(image);
}

/** What kind of surface a viewport material draws, see SURFACE. */
export function surfaceKind(source, castsShadow = true) {
  if (source.isMeshBasicMaterial || source.isFlatShadowMaterial) {
    return source.stencilWrite && source.stencilRef === REFERENCE_STENCIL
      ? SURFACE.MAP_LAYER
      : SURFACE.PHOTO;
  }
  if (!source.map) return SURFACE.LIT;
  if (
    !castsShadow &&
    source.transparent &&
    source.alphaTest === MARKING_ALPHA_TEST
  ) {
    return SURFACE.MARKING;
  }
  return isCutout(source) && isGreen(source.map) ? SURFACE.LEAF : SURFACE.LIT;
}

const isCutout = (source) =>
  source.side === THREE.DoubleSide && source.alphaTest > 0 && !!source.map;

/**
 * A physically based copy of any built-in material. Unlit and Lambert
 * surfaces have no roughness, which the path tracer would read as a mirror:
 * they become fully matte.
 */
export function convertMaterial(
  source,
  look,
  cloneTexture = (t) => t,
  kind = surfaceKind(source)
) {
  const material = new THREE.MeshPhysicalMaterial({
    roughness: 1,
    metalness: 0
  });
  material.name = source.name;
  setSurfaceKind(material, kind);
  material.color.copy(source.color);
  // A photo is shown as it is; see photoSurfaces in tracerPatches.js.
  if (kind !== SURFACE.PHOTO && kind !== SURFACE.MAP_LAYER) {
    material.color.multiplyScalar(look.albedoScale);
  }
  if (kind === SURFACE.LEAF) material.color.multiplyScalar(look.leafColor);
  material.opacity = source.opacity;
  material.transparent = source.transparent;
  material.alphaTest = source.alphaTest;
  material.side = source.side;
  // Leaf cards carry normals of an imagined round crown. Seen from behind
  // those, the path tracer shades a card black: use the card's own.
  material.flatShading = !!source.flatShading || isCutout(source);
  // Vertex colours also carry per-instance tints, see bakeScene.
  material.vertexColors = true;
  for (const key of SCALARS) {
    if (Number.isFinite(source[key])) material[key] = source[key];
  }
  for (const key of COLORS) {
    if (source[key]?.isColor) material[key].copy(source[key]);
  }
  if (source.normalScale) material.normalScale.copy(source.normalScale);
  if (hasPlaceholderMetalness(source)) {
    material.metalness = 0;
    material.roughness = Math.max(source.roughness, 0.7);
  } else if (isGlass(source)) {
    // A mostly clear mirror to a rasterizer; the path tracer would show it as
    // grainy milk. A real pane lets light through and reflects at an angle.
    material.metalness = 0;
    material.color.multiplyScalar(1 - source.opacity / 2);
    material.opacity = 1;
    material.transparent = false;
    material.transmission = 1;
    material.thinFilm = true;
    material.ior = 1.5;
  }
  for (const key of [...COLOR_MAPS, ...DATA_MAPS]) {
    const texture = source[key];
    if (isReadableTexture(texture)) material[key] = cloneTexture(texture);
  }
  return material;
}

// Render-target textures live in the viewport's GL context only, and an image
// that hasn't arrived has nothing to upload.
function isReadableTexture(texture) {
  if (!texture?.isTexture || texture.isRenderTargetTexture) return false;
  const image = texture.image;
  return !!(image && (image.width || image.videoWidth || image.data));
}

const isHelper = (node) => node.userData?.source === 'INSPECTOR';

/** Depth-first over what the camera would draw, helpers excluded. */
function traverseShown(node, layers, visit) {
  if (!node.visible || isHelper(node)) return;
  if (node.isMesh && node.layers.test(layers)) visit(node);
  for (const child of node.children) traverseShown(child, layers, visit);
}

/** Every draw of a mesh: { matrix, color, start, count } per instance. */
function* drawsOf(mesh) {
  const { geometry } = mesh;
  const total = geometry.index
    ? geometry.index.count
    : (geometry.attributes.position?.count ?? 0);
  const full = {
    start: Math.max(0, geometry.drawRange.start),
    count: Math.min(total, geometry.drawRange.count)
  };
  if (mesh.isBatchedMesh) {
    for (let id = 0, seen = 0; seen < mesh.instanceCount; id++) {
      let shown;
      try {
        shown = mesh.getVisibleAt(id);
      } catch {
        // A deleted instance id: the live ones carry on after it.
        if (id > mesh.maxInstanceCount) return;
        continue;
      }
      seen++;
      if (!shown) continue;
      const range = mesh.getGeometryRangeAt(mesh.getGeometryIdAt(id));
      yield {
        matrix: mesh
          .getMatrixAt(id, new THREE.Matrix4())
          .premultiply(mesh.matrixWorld),
        color: mesh._colorsTexture
          ? mesh.getColorAt(id, new THREE.Vector4(1, 1, 1, 1))
          : null,
        start: range.start,
        count: range.count
      };
    }
    return;
  }
  if (mesh.isInstancedMesh) {
    for (let id = 0; id < mesh.count; id++) {
      const matrix = new THREE.Matrix4();
      mesh.getMatrixAt(id, matrix);
      let color = null;
      if (mesh.instanceColor) {
        color = new THREE.Color();
        mesh.getColorAt(id, color);
      }
      yield { matrix: matrix.premultiply(mesh.matrixWorld), color, ...full };
    }
    return;
  }
  yield { matrix: mesh.matrixWorld.clone(), color: null, ...full };
}

/** The [start, count, material] pieces of a draw range. */
function piecesOf(mesh, start, count) {
  if (!Array.isArray(mesh.material)) return [[start, count, mesh.material]];
  return mesh.geometry.groups
    .map((group) => {
      const from = Math.max(start, group.start);
      const to = Math.min(start + count, group.start + group.count);
      return [from, to - from, mesh.material[group.materialIndex]];
    })
    .filter(([, length]) => length > 0);
}

const _sphere = new THREE.Sphere();
const _box = new THREE.Box3();
const _point = new THREE.Vector3();

/** How much a draw matters to the picture: apparent size, less off screen. */
function importanceOf(mesh, draw, cameraPosition, frustum) {
  if (mesh.isBatchedMesh || !mesh.geometry.boundingSphere) {
    _box.makeEmpty();
    const { index, attributes } = mesh.geometry;
    // A few vertices are enough to size an object.
    const step = Math.max(1, Math.floor(draw.count / 64));
    for (let i = draw.start; i < draw.start + draw.count; i += step) {
      const vertex = index ? index.getX(i) : i;
      _box.expandByPoint(
        _point.fromBufferAttribute(attributes.position, vertex)
      );
    }
    _box.getBoundingSphere(_sphere);
  } else {
    _sphere.copy(mesh.geometry.boundingSphere);
  }
  _sphere.applyMatrix4(draw.matrix);
  const distance = Math.max(0.1, _sphere.center.distanceTo(cameraPosition));
  const size = _sphere.radius / distance;
  return frustum.intersectsSphere(_sphere) ? size : size * 0.1;
}

/**
 * @param {THREE.Object3D} scene
 * @param {THREE.Camera} camera
 * @param {Object} look - see look.js
 * @param {{maxTriangles?: number}} [options]
 * @returns {{scene: THREE.Scene, triangles: number, dropped: number,
 *   textures: number, dispose: () => void}} `dropped` counts objects left out
 *   to stay within maxTriangles
 */
export function bakeScene(
  scene,
  camera,
  look,
  { maxTriangles = DEFAULT_MAX_TRIANGLES } = {}
) {
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld();
  const cameraPosition = new THREE.Vector3().setFromMatrixPosition(
    camera.matrixWorld
  );
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse
    )
  );

  let draws = [];
  let triangles = 0;
  traverseShown(scene, camera.layers, (mesh) => {
    if (!mesh.geometry?.attributes?.position) return;
    for (const draw of drawsOf(mesh)) {
      const pieces = piecesOf(mesh, draw.start, draw.count).filter(
        ([, , material]) => isTraceableMaterial(material)
      );
      const count = pieces.reduce((sum, [, n]) => sum + Math.floor(n / 3), 0);
      if (!count || Math.abs(draw.matrix.determinant()) < 1e-12) continue;
      triangles += count;
      draws.push({ ...draw, mesh, pieces, triangles: count });
    }
  });

  const found = draws.length;
  if (triangles > maxTriangles) {
    for (const draw of draws) {
      draw.importance = importanceOf(draw.mesh, draw, cameraPosition, frustum);
    }
    draws.sort((a, b) => b.importance - a.importance);
    triangles = 0;
    draws = draws.filter((draw) => {
      if (triangles + draw.triangles > maxTriangles) return false;
      triangles += draw.triangles;
      return true;
    });
  }

  const byMaterial = new Map();
  for (const draw of draws) {
    for (const [start, count, material] of draw.pieces) {
      let list = byMaterial.get(material);
      if (!list) byMaterial.set(material, (list = []));
      list.push({ draw, start, count: count - (count % 3) });
    }
  }

  const textures = new Map();
  const cloneTexture = (texture) => {
    let copy = textures.get(texture);
    if (!copy) {
      // Shares the image; its GPU copy belongs to the path tracer's context.
      copy = texture.clone();
      copy.onUpdate = null;
      textures.set(texture, copy);
    }
    return copy;
  };

  const baked = new THREE.Scene();
  for (const [source, pieces] of byMaterial) {
    const material = convertMaterial(
      source,
      look,
      cloneTexture,
      surfaceKind(source, pieces[0].draw.mesh.castShadow)
    );
    const geometry = mergePieces(
      pieces,
      !!source.vertexColors,
      !!material.normalMap,
      source.side === THREE.DoubleSide
    );
    const mesh = new THREE.Mesh(geometry, material);
    mesh.matrixAutoUpdate = false;
    baked.add(mesh);
  }
  copyLamps(scene, baked);

  return {
    scene: baked,
    triangles,
    dropped: found - draws.length,
    textures: textures.size,
    dispose() {
      baked.traverse((node) => {
        node.geometry?.dispose();
        node.material?.dispose();
      });
      textures.forEach((texture) => texture.dispose());
    }
  };
}

/** World-space copies of the scene's lamps; sun and sky are in skyLight.js. */
function copyLamps(scene, baked) {
  scene.traverseVisible((node) => {
    if (!node.isPointLight && !node.isSpotLight) return;
    if (!(node.intensity > 0)) return;
    const lamp = node.clone(false);
    node.matrixWorld.decompose(lamp.position, lamp.quaternion, lamp.scale);
    if (node.isSpotLight) {
      lamp.target = new THREE.Object3D();
      lamp.target.position.setFromMatrixPosition(node.target.matrixWorld);
      baked.add(lamp.target);
    }
    baked.add(lamp);
  });
}

/** One indexed, world-space geometry from pieces that share a material. */
function mergePieces(pieces, useVertexColors, needsTangents, doubleSided) {
  // Vertices each piece uses, renumbered: a batch's buffer holds every model.
  let vertexTotal = 0;
  let indexTotal = 0;
  const maps = new Map();
  for (const piece of pieces) {
    const { geometry } = piece.draw.mesh;
    let ranges = maps.get(geometry);
    if (!ranges) maps.set(geometry, (ranges = new Map()));
    const key = `${piece.start}:${piece.count}`;
    piece.map = ranges.get(key);
    if (!piece.map) {
      piece.map = compactRange(geometry, piece.start, piece.count);
      ranges.set(key, piece.map);
    }
    vertexTotal += piece.map.vertices.length;
    indexTotal += piece.count;
  }

  const position = new Float32Array(vertexTotal * 3);
  const normal = new Float32Array(vertexTotal * 3);
  const uv = new Float32Array(vertexTotal * 2);
  const color = new Float32Array(vertexTotal * 4).fill(1);
  const index = new Uint32Array(indexTotal);

  const point = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  let vertexOffset = 0;
  let indexOffset = 0;
  for (const { draw, map } of pieces) {
    const { mesh, matrix } = draw;
    const { attributes } = mesh.geometry;
    // A posed mesh's stored normals are its bind pose's: recompute them.
    const posed =
      mesh.isSkinnedMesh || !!mesh.morphTargetInfluences?.some((w) => w);
    const tint = draw.color;
    const vertexColor = useVertexColors ? attributes.color : null;
    normalMatrix.getNormalMatrix(matrix);

    for (let i = 0; i < map.vertices.length; i++) {
      const vertex = map.vertices[i];
      const out = vertexOffset + i;
      if (posed) mesh.getVertexPosition(vertex, point);
      else point.fromBufferAttribute(attributes.position, vertex);
      point.applyMatrix4(matrix).toArray(position, out * 3);
      if (attributes.normal && !posed) {
        point
          .fromBufferAttribute(attributes.normal, vertex)
          .applyMatrix3(normalMatrix)
          .normalize()
          .toArray(normal, out * 3);
      }
      if (attributes.uv) {
        uv[out * 2] = attributes.uv.getX(vertex);
        uv[out * 2 + 1] = attributes.uv.getY(vertex);
      }
      if (vertexColor) {
        color[out * 4] = vertexColor.getX(vertex);
        color[out * 4 + 1] = vertexColor.getY(vertex);
        color[out * 4 + 2] = vertexColor.getZ(vertex);
        if (vertexColor.itemSize === 4) {
          color[out * 4 + 3] = vertexColor.getW(vertex);
        }
      }
      if (tint) {
        color[out * 4] *= tint.r ?? tint.x;
        color[out * 4 + 1] *= tint.g ?? tint.y;
        color[out * 4 + 2] *= tint.b ?? tint.z;
      }
    }

    // A mirrored transform turns triangles inside out.
    const flip = matrix.determinant() < 0;
    for (let i = 0; i < map.index.length; i += 3) {
      index[indexOffset + i] = vertexOffset + map.index[i];
      index[indexOffset + i + 1] = vertexOffset + map.index[i + (flip ? 2 : 1)];
      index[indexOffset + i + 2] = vertexOffset + map.index[i + (flip ? 1 : 2)];
    }
    if (!attributes.normal || posed) {
      addNormals(position, normal, index, indexOffset, map.index.length);
    } else if (doubleSided) {
      faceNormals(position, normal, index, indexOffset, map.index.length);
    }
    vertexOffset += map.vertices.length;
    indexOffset += map.index.length;
  }

  const geometry = new THREE.BufferGeometry();
  const set = (name, array, size) =>
    geometry.setAttribute(name, new THREE.BufferAttribute(array, size));
  set('position', position, 3);
  set('normal', normal, 3);
  set('uv', uv, 2);
  set('uv2', new Float32Array(vertexTotal * 2), 2);
  set('color', color, 4);
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  if (needsTangents) geometry.computeTangents();
  else set('tangent', new Float32Array(vertexTotal * 4), 4);
  return geometry;
}

/**
 * Turn triangles whose winding opposes their stored normals. On a two-sided
 * surface winding shows nowhere, so many models have it wrong, but the path
 * tracer takes such a triangle for unlit and shades it black.
 */
function faceNormals(position, normal, index, start, count) {
  const at = (array, vertex, target) => target.fromArray(array, vertex * 3);
  const [a, b, c, stored, sum] = Array.from(
    { length: 5 },
    () => new THREE.Vector3()
  );
  for (let i = start; i < start + count; i += 3) {
    at(position, index[i], a);
    at(position, index[i + 1], b).sub(a);
    at(position, index[i + 2], c).sub(a);
    sum.set(0, 0, 0);
    for (let k = 0; k < 3; k++) sum.add(at(normal, index[i + k], stored));
    if (b.cross(c).dot(sum) < 0) {
      const swap = index[i + 1];
      index[i + 1] = index[i + 2];
      index[i + 2] = swap;
    }
  }
}

/** The vertices an index range uses, and the range renumbered to them. */
function compactRange(geometry, start, count) {
  const source = geometry.index;
  const index = new Uint32Array(count);
  const vertices = [];
  const seen = new Map();
  for (let i = 0; i < count; i++) {
    const vertex = source ? source.getX(start + i) : start + i;
    let local = seen.get(vertex);
    if (local === undefined) {
      local = vertices.length;
      seen.set(vertex, local);
      vertices.push(vertex);
    }
    index[i] = local;
  }
  return { index, vertices };
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();

/** Area-weighted smooth normals for one index range. */
function addNormals(position, normal, index, start, count) {
  const touched = new Set();
  for (let i = start; i < start + count; i += 3) {
    _a.fromArray(position, index[i] * 3);
    _b.fromArray(position, index[i + 1] * 3).sub(_a);
    _c.fromArray(position, index[i + 2] * 3).sub(_a);
    _b.cross(_c);
    for (let k = 0; k < 3; k++) {
      const vertex = index[i + k];
      touched.add(vertex);
      normal[vertex * 3] += _b.x;
      normal[vertex * 3 + 1] += _b.y;
      normal[vertex * 3 + 2] += _b.z;
    }
  }
  for (const vertex of touched) {
    _a.fromArray(normal, vertex * 3)
      .normalize()
      .toArray(normal, vertex * 3);
  }
}
