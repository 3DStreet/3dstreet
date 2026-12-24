import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  bakeScene,
  convertMaterial,
  isTraceableMaterial,
  surfaceKind
} from '../../../../src/editor/lib/rayTrace/bakeScene.js';
import {
  DEFAULT_LOOK,
  resolveLook
} from '../../../../src/editor/lib/rayTrace/look.js';
import {
  buildSkyLight,
  exposureFor,
  findSun,
  photoGainFor
} from '../../../../src/editor/lib/rayTrace/skyLight.js';
import {
  nextWork,
  renderSize,
  textureSizeFor
} from '../../../../src/editor/lib/rayTrace/rayTraceRender.js';
import { toneCurve } from '../../../../src/editor/lib/rayTrace/toneCurve.js';
import {
  patchShader,
  SURFACE,
  surfaceKindOf
} from '../../../../src/editor/lib/rayTrace/tracerPatches.js';
import { applyReferenceStencil } from '../../../../src/tested/transparent-layering.js';
import { MARKING_ALPHA_TEST } from '../../../../src/tested/street-segment-utils.js';

const camera = () => {
  const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  cam.position.set(0, 0, 10);
  cam.updateMatrixWorld();
  return cam;
};

const tracedMeshes = (baked) =>
  baked.scene.children.filter((node) => node.isMesh);

const boundsOf = (mesh) =>
  new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position);

const facing = (geometry) => {
  // Mean of (geometric normal · stored normal): 1 when the winding agrees.
  const { position, normal } = geometry.attributes;
  const at = (attribute, i) =>
    new THREE.Vector3().fromBufferAttribute(attribute, geometry.index.getX(i));
  let sum = 0;
  for (let i = 0; i < geometry.index.count; i += 3) {
    const a = at(position, i);
    const cross = at(position, i + 1)
      .sub(a)
      .cross(at(position, i + 2).sub(a))
      .normalize();
    sum += cross.dot(at(normal, i));
  }
  return sum / (geometry.index.count / 3);
};

describe('bakeScene', () => {
  it('merges meshes that share a material, in world space', () => {
    const scene = new THREE.Scene();
    const material = new THREE.MeshStandardMaterial();
    for (const x of [-5, 5]) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
      mesh.position.x = x;
      scene.add(mesh);
    }
    const baked = bakeScene(scene, camera(), DEFAULT_LOOK);
    expect(tracedMeshes(baked)).toHaveLength(1);
    expect(baked.triangles).toBe(24);
    const box = boundsOf(tracedMeshes(baked)[0]);
    expect(box.min.x).toBeCloseTo(-5.5);
    expect(box.max.x).toBeCloseTo(5.5);
  });

  it('leaves out hidden objects, inspector helpers and custom shaders', () => {
    const scene = new THREE.Scene();
    const add = (material, change = () => {}) => {
      const parent = new THREE.Group();
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
      parent.add(mesh);
      scene.add(parent);
      change(parent);
    };
    add(new THREE.MeshStandardMaterial());
    add(new THREE.MeshStandardMaterial(), (group) => (group.visible = false));
    add(new THREE.MeshStandardMaterial(), (group) => {
      group.userData.source = 'INSPECTOR';
    });
    add(new THREE.ShaderMaterial());
    add(new THREE.MeshBasicMaterial({ colorWrite: false }));
    expect(bakeScene(scene, camera(), DEFAULT_LOOK).triangles).toBe(12);
  });

  it('expands batched meshes, skipping hidden instances', () => {
    const scene = new THREE.Scene();
    const batch = new THREE.BatchedMesh(
      4,
      100,
      200,
      new THREE.MeshStandardMaterial()
    );
    const box = batch.addGeometry(new THREE.BoxGeometry());
    const plane = batch.addGeometry(new THREE.PlaneGeometry());
    const place = (geometry, x) => {
      const id = batch.addInstance(geometry);
      batch.setMatrixAt(id, new THREE.Matrix4().makeTranslation(x, 0, 0));
      return id;
    };
    place(box, 2);
    batch.setVisibleAt(place(box, 50), false);
    batch.deleteInstance(place(box, 60));
    place(plane, -3);
    batch.position.y = 1;
    scene.add(batch);

    const baked = bakeScene(scene, camera(), DEFAULT_LOOK);
    expect(baked.triangles).toBe(14);
    const bounds = boundsOf(tracedMeshes(baked)[0]);
    expect(bounds.min.x).toBeCloseTo(-3.5);
    expect(bounds.max.x).toBeCloseTo(2.5);
    expect(bounds.max.y).toBeCloseTo(1.5);
  });

  it('expands instanced meshes with their tints', () => {
    const scene = new THREE.Scene();
    const mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(),
      new THREE.MeshLambertMaterial(),
      2
    );
    mesh.setMatrixAt(0, new THREE.Matrix4());
    mesh.setMatrixAt(1, new THREE.Matrix4().makeTranslation(4, 0, 0));
    mesh.setColorAt(0, new THREE.Color(1, 0, 0));
    mesh.setColorAt(1, new THREE.Color(0, 1, 0));
    scene.add(mesh);
    const [traced] = tracedMeshes(bakeScene(scene, camera(), DEFAULT_LOOK));
    const { color } = traced.geometry.attributes;
    expect([color.getX(0), color.getY(0)]).toEqual([1, 0]);
    expect([color.getX(4), color.getY(4)]).toEqual([0, 1]);
  });

  it('keeps triangles facing out under a mirrored transform', () => {
    const scene = new THREE.Scene();
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(),
      new THREE.MeshStandardMaterial()
    );
    mesh.scale.x = -1;
    scene.add(mesh);
    const [traced] = tracedMeshes(bakeScene(scene, camera(), DEFAULT_LOOK));
    expect(facing(traced.geometry)).toBeCloseTo(1);
  });

  it('splits a multi-material mesh into its materials', () => {
    const scene = new THREE.Scene();
    const materials = Array.from(
      { length: 6 },
      () => new THREE.MeshStandardMaterial()
    );
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(), materials));
    const baked = bakeScene(scene, camera(), DEFAULT_LOOK);
    expect(tracedMeshes(baked)).toHaveLength(6);
    expect(baked.triangles).toBe(12);
  });

  it('drops the least visible objects past the triangle limit', () => {
    const scene = new THREE.Scene();
    for (const z of [-500, 0, -200]) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(),
        new THREE.MeshStandardMaterial()
      );
      mesh.position.z = z;
      scene.add(mesh);
    }
    const baked = bakeScene(scene, camera(), DEFAULT_LOOK, {
      maxTriangles: 12
    });
    expect(baked.dropped).toBe(2);
    expect(boundsOf(tracedMeshes(baked)[0]).max.z).toBeCloseTo(0.5);
  });

  it('never touches the live scene', () => {
    const scene = new THREE.Scene();
    const texture = new THREE.Texture({ width: 4, height: 4 });
    const material = new THREE.MeshStandardMaterial({ map: texture });
    const geometry = new THREE.BoxGeometry();
    let disposed = 0;
    for (const item of [texture, material, geometry]) {
      item.addEventListener('dispose', () => disposed++);
    }
    scene.add(new THREE.Mesh(geometry, material));
    const baked = bakeScene(scene, camera(), DEFAULT_LOOK);
    const traced = tracedMeshes(baked)[0].material;
    expect(traced.map).not.toBe(texture);
    expect(traced.map.source).toBe(texture.source);
    baked.dispose();
    expect(disposed).toBe(0);
    expect(scene.children).toHaveLength(1);
  });
});

describe('materials', () => {
  it('makes unlit and Lambert surfaces matte, never mirrors', () => {
    for (const Type of [THREE.MeshBasicMaterial, THREE.MeshLambertMaterial]) {
      const traced = convertMaterial(new Type(), DEFAULT_LOOK);
      expect(traced.roughness).toBe(1);
      expect(traced.metalness).toBe(0);
    }
  });

  it('keeps physical parameters', () => {
    const source = new THREE.MeshPhysicalMaterial({
      roughness: 0.2,
      metalness: 0.7,
      clearcoat: 1
    });
    expect(convertMaterial(source, DEFAULT_LOOK)).toMatchObject({
      roughness: 0.2,
      metalness: 0.7,
      clearcoat: 1
    });
  });

  it('turns two-sided triangles to face along their normals', () => {
    const geometry = new THREE.PlaneGeometry();
    geometry.index.array.reverse();
    const bakedFacing = (side) => {
      const scene = new THREE.Scene();
      scene.add(
        new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ side }))
      );
      scene.updateMatrixWorld(true);
      return facing(
        tracedMeshes(bakeScene(scene, camera(), DEFAULT_LOOK))[0].geometry
      );
    };
    expect(bakedFacing(THREE.DoubleSide)).toBeCloseTo(1);
    expect(bakedFacing(THREE.FrontSide)).toBeCloseTo(-1);
  });

  it('ignores the metalness exporters write without meaning it', () => {
    for (const value of [0.5, 1]) {
      const source = new THREE.MeshStandardMaterial({
        metalness: value,
        roughness: value
      });
      expect(convertMaterial(source, DEFAULT_LOOK).metalness).toBe(0);
      source.metalnessMap = new THREE.Texture();
      expect(convertMaterial(source, DEFAULT_LOOK).metalness).toBe(value);
    }
  });

  it('turns see-through mirrors into glass', () => {
    const source = new THREE.MeshStandardMaterial({
      metalness: 1,
      roughness: 0,
      transparent: true,
      opacity: 0.3
    });
    expect(convertMaterial(source, DEFAULT_LOOK)).toMatchObject({
      metalness: 0,
      transmission: 1,
      opacity: 1,
      transparent: false
    });
  });

  it('skips invisible surfaces', () => {
    const faded = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0
    });
    expect(isTraceableMaterial(faded)).toBe(false);
    expect(isTraceableMaterial(undefined)).toBe(false);
  });
});

describe('surface kinds', () => {
  const texture = () => new THREE.Texture({ width: 4, height: 4 });

  it('takes unlit surfaces for photos and shows them as they are', () => {
    const flatShadow = new THREE.MeshLambertMaterial();
    flatShadow.isFlatShadowMaterial = true;
    for (const source of [new THREE.MeshBasicMaterial(), flatShadow]) {
      const traced = convertMaterial(source, DEFAULT_LOOK);
      expect(surfaceKindOf(traced)).toBe(SURFACE.PHOTO);
      expect(traced.color.r).toBe(1);
    }
    const lit = convertMaterial(new THREE.MeshLambertMaterial(), DEFAULT_LOOK);
    expect(surfaceKindOf(lit)).toBe(SURFACE.LIT);
    expect(lit.color.r).toBeCloseTo(DEFAULT_LOOK.albedoScale);
  });

  it('knows a see-through map layer from an opaque one', () => {
    const source = new THREE.MeshBasicMaterial();
    applyReferenceStencil(source, true);
    expect(surfaceKind(source)).toBe(SURFACE.MAP_LAYER);
    applyReferenceStencil(source, false);
    expect(surfaceKind(source)).toBe(SURFACE.PHOTO);
  });

  it('finds road paint by what the scene gives it', () => {
    const paint = new THREE.MeshStandardMaterial({
      map: texture(),
      transparent: true,
      alphaTest: MARKING_ALPHA_TEST
    });
    expect(surfaceKind(paint, false)).toBe(SURFACE.MARKING);
    expect(surfaceKind(paint, true)).toBe(SURFACE.LIT);
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(), paint));
    const [traced] = tracedMeshes(bakeScene(scene, camera(), DEFAULT_LOOK));
    expect(surfaceKindOf(traced.material)).toBe(SURFACE.MARKING);
  });
});

describe('path tracer patches', () => {
  it('still find their places in the pinned library', async () => {
    const { PhysicalPathTracingMaterial } =
      await import('three-gpu-pathtracer/src/materials/pathtracing/PhysicalPathTracingMaterial.js');
    const { fragmentShader } = new PhysicalPathTracingMaterial();
    const patched = patchShader(fragmentShader);
    expect(patched).toContain('rand4( 7 ).zw');
    expect(patched).not.toContain('uniform sampler2DArray iesProfiles');
    // Random numbers the patches use must not be the library's.
    for (const index of [17, 18, 19]) {
      expect(fragmentShader).not.toMatch(
        new RegExp(`rand[234]?\\( ${index} \\)`)
      );
    }
  });
});

describe('tone curve', () => {
  it('leaves colours alone and rolls off to white', () => {
    expect(toneCurve(0.4)).toBe(0.4);
    expect(toneCurve(1)).toBeGreaterThan(0.75);
    expect(toneCurve(100)).toBeLessThan(1);
    expect(toneCurve(0.6201)).toBeCloseTo(0.6201, 3);
  });
});

describe('sky light', () => {
  const brightest = ({ data, width, height }) => {
    let best = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > data[best]) best = i;
    }
    const x = (best / 4) % width;
    const y = Math.floor(best / 4 / width);
    const azimuth = ((x + 0.5) / width - 0.5) * 2 * Math.PI;
    const elevation = ((y + 0.5) / height - 0.5) * Math.PI;
    return new THREE.Vector3(
      Math.cos(elevation) * Math.cos(azimuth),
      Math.sin(elevation),
      Math.cos(elevation) * Math.sin(azimuth)
    );
  };

  it('puts the sun where the light comes from', () => {
    for (const at of [
      [-40, 56, -43],
      [30, 20, 60],
      [-1, 0.2, 0.01]
    ]) {
      const direction = new THREE.Vector3(...at).normalize();
      const sky = buildSkyLight({
        pixels: null,
        sun: { direction, intensity: 2 },
        look: DEFAULT_LOOK
      });
      expect(brightest(sky).angleTo(direction)).toBeLessThan(0.02);
    }
  });

  it('gives the sun disk the asked irradiance', () => {
    const look = resolveLook({ skyStrength: 0, sunStrength: 1 });
    const sky = buildSkyLight({
      pixels: null,
      sun: { direction: new THREE.Vector3(0.6, 0.8, 0), intensity: 3 },
      look
    });
    let normal = 0;
    for (let y = 0; y < sky.height; y++) {
      const area =
        (((2 * Math.PI) / sky.width) *
          Math.PI *
          Math.cos(((y + 0.5) / sky.height - 0.5) * Math.PI)) /
        sky.height;
      for (let x = 0; x < sky.width; x++) {
        const i = (y * sky.width + x) * 4;
        normal +=
          area *
          (sky.data[i] * 0.2126 +
            sky.data[i + 1] * 0.7152 +
            sky.data[i + 2] * 0.0722);
      }
    }
    expect(normal).toBeCloseTo(3, 1);
    expect(sky.sunIrradiance).toBeCloseTo(2.4);
  });

  it('finds the shadow-casting sun relative to its target', () => {
    const scene = new THREE.Scene();
    expect(findSun(scene)).toBeNull();
    const light = new THREE.DirectionalLight('#fff', 2);
    light.castShadow = true;
    light.position.set(100, 50, 0);
    light.target.position.set(100, 0, 0);
    scene.add(light, light.target);
    scene.updateMatrixWorld(true);
    const sun = findSun(scene);
    expect(sun.direction.y).toBeCloseTo(1);
    light.castShadow = false;
    expect(findSun(scene)).toBeNull();
  });

  it('exposes dark scenes up, but not all the way', () => {
    const noon = { sunIrradiance: 6, skyIrradiance: 2 };
    const night = { sunIrradiance: 0.3, skyIrradiance: 0.1 };
    const brightness = (light) =>
      exposureFor(light, DEFAULT_LOOK) *
      (light.sunIrradiance + light.skyIrradiance);
    expect(exposureFor(night, DEFAULT_LOOK)).toBeGreaterThan(
      exposureFor(noon, DEFAULT_LOOK)
    );
    expect(brightness(night)).toBeLessThan(brightness(noon));
  });
});

describe('photographic surfaces', () => {
  it('show as they are by day and dim at night', () => {
    const shown = (light) =>
      photoGainFor(light, DEFAULT_LOOK) * exposureFor(light, DEFAULT_LOOK);
    expect(shown({ sunIrradiance: 7.6, skyIrradiance: 3.4 })).toBeCloseTo(1);
    const night = shown({ sunIrradiance: 0.5, skyIrradiance: 0.2 });
    expect(night).toBeLessThan(0.6);
    expect(night).toBeGreaterThan(0.1);
  });
});

describe('look', () => {
  it('takes only known, finite overrides', () => {
    expect(resolveLook({ exposure: 3, contrast: NaN, nonsense: 1 })).toEqual({
      ...DEFAULT_LOOK,
      exposure: 3
    });
    expect(resolveLook()).toEqual(DEFAULT_LOOK);
  });
});

describe('render sizing', () => {
  it('keeps the shape of the capture within the size limit', () => {
    expect(renderSize(4096, 2048, 2048)).toEqual({ width: 2048, height: 1024 });
    expect(renderSize(800, 600, 2048)).toEqual({ width: 800, height: 600 });
  });

  it('shrinks textures as their number grows', () => {
    expect(textureSizeFor(10)).toBe(2048);
    expect(textureSizeFor(80)).toBe(1024);
    expect(textureSizeFor(5000)).toBe(256);
  });

  it('splits samples on slow cards and batches them on fast ones', () => {
    expect(nextWork(1000)).toEqual({ tiles: 3, batch: 1 });
    expect(nextWork(60000)).toEqual({ tiles: 8, batch: 1 });
    expect(nextWork(100)).toEqual({ tiles: 1, batch: 1 });
    expect(nextWork(30)).toEqual({ tiles: 1, batch: 4 });
    expect(nextWork(0)).toEqual({ tiles: 1, batch: 8 });
  });
});
