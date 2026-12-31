// Mirrored city pass adapted from Living Boston engine.ts and tiles.ts.
// Copyright 2026 Living Boston contributors (MIT). See LIVING-BOSTON-LICENSE.txt.
import * as T from 'three';

const mirror = new T.Matrix4().makeScale(1, -1, 1);
const raycaster = new T.Raycaster();
const point = new T.Vector3();
const ndc = new T.Vector2();

export function seesWater(camera, u) {
  const { width, height, data } = u.uShore.value.image;
  if (width < 2 || height < 2) return false;
  const box = u.uShoreBox.value;
  // Sample the local shore raster with rays through the current viewport.
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 6; i++) {
      raycaster.setFromCamera(
        ndc.set((i + 0.5) / 3 - 1, (j + 0.5) / 2 - 1),
        camera
      );
      const ray = raycaster.ray.applyMatrix4(u.toCity.value);
      if (ray.direction.y > -0.02) continue;
      const t = (u.uTide.value - ray.origin.y) / ray.direction.y;
      if (t < 0) continue;
      ray.at(t, point);
      if (Math.max(Math.abs(point.x), Math.abs(point.z)) > 4000) continue;
      const x = Math.floor(((point.x - box.x) * width) / box.z);
      const z = Math.floor(((point.z - box.y) * height) / box.w);
      if (
        x >= 0 &&
        z >= 0 &&
        x < width &&
        z < height &&
        data[z * width + x] > 0
      ) {
        return true;
      }
    }
  }
  return false;
}

export function mirrorCamera(source, dest, toCity, tide) {
  // Reflect around city sea level even if the reference origin has moved.
  dest.matrixAutoUpdate = false;
  dest.matrixWorldAutoUpdate = false;
  const reflection = mirror.clone().setPosition(0, 2 * tide, 0);
  dest.matrixWorld
    .copy(toCity)
    .invert()
    .multiply(reflection)
    .multiply(toCity)
    .multiply(source.matrixWorld);
  dest.matrixWorldInverse.copy(dest.matrixWorld).invert();
  // The second flip restores the winding of front-facing triangles.
  dest.projectionMatrix.multiplyMatrices(mirror, source.projectionMatrix);
  dest.projectionMatrixInverse.copy(dest.projectionMatrix).invert();
  dest.near = source.near;
  dest.far = source.far;
}

export class CityReflections {
  camera = new T.PerspectiveCamera();
  scene = new T.Scene();
  constructor(renderer) {
    this.target = new T.WebGLRenderTarget(1, 1, {
      type: renderer.extensions.has('EXT_color_buffer_float')
        ? T.HalfFloatType
        : T.UnsignedByteType
    });
  }

  // Three links another shader variant for a linear render target. Let it
  // compile while tiles stream, then resolve its first-use uniforms with
  // one real caster per settled frame, before a pan reaches the harbor.
  pending = [];
  prepare(renderer, camera, mesh) {
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(this.target);
      renderer.compile(mesh, camera, this.scene);
      this.pending.push(mesh);
    } finally {
      renderer.setRenderTarget(previous);
    }
  }

  prime(renderer, camera, u) {
    const mesh = this.pending.shift();
    const proxy = new T.Mesh(mesh.geometry, mesh.material);
    proxy.frustumCulled = false;
    this.scene.add(proxy);
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(this.target);
      u.uRefl.value = 1;
      renderer.render(this.scene, camera);
    } finally {
      u.uRefl.value = 0;
      this.scene.clear();
      renderer.setRenderTarget(previous);
    }
  }

  forget(group) {
    if (this.pending.length) {
      this.pending = this.pending.filter((mesh) => mesh.parent !== group);
    }
  }

  collect(groups) {
    // Only solid city casters and lights. Water never samples itself.
    this.scene.clear();
    for (const group of groups) {
      group.updateWorldMatrix(true, true);
      for (const mesh of group.children) {
        if (
          !mesh.visible ||
          (!mesh.isPoints && mesh.userData.cityCaster !== 'mesh')
        ) {
          continue;
        }
        mesh.traverseVisible((o) => {
          const ProxyMesh = o.isPoints ? T.Points : T.Mesh;
          const proxy = new ProxyMesh(o.geometry, o.material);
          proxy.matrixAutoUpdate = false;
          proxy.matrix.copy(o.matrixWorld);
          this.scene.add(proxy);
        });
      }
    }
  }

  update(renderer, camera, groups, u, changed) {
    const casters = [u.uLamps.value, ...groups.map((g) => g.id)].join(',');
    const { x, y } = u.uRes.value;
    const ratio = Math.min(0.5, Math.sqrt(1050000 / (x * y)));
    const w = Math.max(1, Math.floor(x * ratio));
    const h = Math.max(1, Math.floor(y * ratio));
    const key = [
      w,
      h,
      ...camera.matrixWorld.elements,
      ...camera.projectionMatrix.elements,
      ...u.uSunDir.value.toArray(),
      u.uNight.value,
      ...u.uSkyCol.value.toArray(),
      u.uMoon.value,
      ...u.uMoonDir.value.toArray(),
      u.uHour.value,
      u.uLamps.value,
      u.uSnow.value,
      u.uWet.value,
      u.uCloud.value,
      u.uFogDen.value,
      u.uPlain.value,
      u.uShadowOn.value,
      u.uShadowTexel.value,
      u.uTide.value,
      casters
    ].join(',');
    if (!changed && key === this.key) return;
    this.target.setSize(w, h);
    mirrorCamera(camera, this.camera, u.toCity.value, u.uTide.value);
    if (changed || this.casters !== casters) {
      this.collect(groups);
      this.casters = casters;
    }
    const previous = renderer.getRenderTarget();
    const color = renderer.getClearColor(new T.Color());
    const alpha = renderer.getClearAlpha();
    try {
      renderer.setRenderTarget(this.target);
      renderer.setClearColor(0, 0);
      renderer.clear();
      u.uRefl.value = 1;
      renderer.render(this.scene, this.camera);
      this.key = key;
    } finally {
      u.uRefl.value = 0;
      renderer.setClearColor(color, alpha);
      renderer.setRenderTarget(previous);
    }
  }

  dispose() {
    this.pending.length = 0;
    this.scene.clear();
    this.target.dispose();
  }
}
