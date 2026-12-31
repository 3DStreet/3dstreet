// The source for depth of field and bloom contains only city geometry.
// Render it once at half resolution, then let WebGL generate the mip chain.
// The editor still draws the actual tiles, including their regular depth,
// into the main view. No screen quad or editor color buffer is involved.
import * as T from 'three';

export class CityLens {
  scene = new T.Scene();
  prepared = new Map();
  constructor(renderer) {
    this.target = new T.WebGLRenderTarget(1, 1, {
      type: renderer.extensions.has('EXT_color_buffer_float')
        ? T.HalfFloatType
        : T.UnsignedByteType,
      minFilter: T.LinearMipmapLinearFilter,
      generateMipmaps: true
    });
  }

  collect(groups, sea) {
    this.scene.clear();
    for (const group of [...groups, sea]) {
      group.updateWorldMatrix(true, true);
      group.traverseVisible((mesh) => {
        if (!mesh.isMesh && !mesh.isPoints) return;
        const Type = mesh.isPoints ? T.Points : T.Mesh;
        const proxy = new Type(mesh.geometry, mesh.material);
        proxy.matrixAutoUpdate = false;
        proxy.matrix.copy(mesh.matrixWorld);
        proxy.renderOrder = mesh.renderOrder;
        this.scene.add(proxy);
      });
    }
  }

  // Main-view materials can switch programs or be evicted while Three
  // polls. Keep one independent material per linear shader until it links.
  prepare(renderer, camera, onDraw) {
    if (this.pending || this.failed) return;
    const variants = new T.Group();
    for (const mesh of this.scene.children) {
      const m = mesh.material;
      const key = mesh.isPoints ? 'lamps' : (m.userData.cityOrder ?? 'sea');
      if (this.prepared.has(key)) continue;
      const material = new T.ShaderMaterial({
        vertexShader: m.vertexShader,
        fragmentShader: m.fragmentShader,
        defines: m.defines,
        side: m.side,
        transparent: m.transparent,
        alphaToCoverage: m.alphaToCoverage
      });
      this.prepared.set(key, material);
      const Type = mesh.isPoints ? T.Points : T.Mesh;
      variants.add(new Type(mesh.geometry, material));
    }
    if (!variants.children.length) return;
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(this.target);
      this.pending = renderer
        .compileAsync(variants, camera, this.scene)
        .catch(() => {
          this.failed = true;
        })
        .finally(() => {
          this.pending = null;
          if (this.disposed) this.releasePrograms();
          else onDraw();
        });
    } finally {
      renderer.setRenderTarget(previous);
    }
  }

  update(renderer, camera, groups, sea, u, trees, changed, onDraw) {
    const { x, y } = u.uCityViewport.value;
    const scale = Math.min(0.5, Math.sqrt(1050000 / (x * y)));
    const w = Math.max(1, Math.floor(x * scale));
    const h = Math.max(1, Math.floor(y * scale));
    const content = [
      ...u.toCity.value.elements,
      u.uLamps.value,
      trees,
      ...groups.map((g) => g.id)
    ].join(',');
    const key = [
      content,
      w,
      h,
      ...camera.matrixWorld.elements,
      ...camera.projectionMatrix.elements,
      ...u.uSunDir.value.toArray(),
      u.uHeight.value.id,
      u.uNight.value,
      u.uHour.value,
      u.uTime.value,
      u.uTrafficOn.value,
      u.uSnow.value,
      u.uWet.value,
      u.uCloud.value,
      u.uFogDen.value,
      u.uGrass.value,
      u.uLeaf.value,
      u.uSpring.value,
      u.uAutumn.value,
      u.uPlain.value,
      u.uShadowOn.value,
      u.uShadowTexel.value,
      u.uReflOn.value
    ].join(',');
    if (!changed && key === this.key) return true;
    if (changed || content !== this.content) {
      this.collect(groups, sea);
      this.content = content;
    }
    this.prepare(renderer, camera, onDraw);
    if (this.pending || this.failed) return false;
    this.target.setSize(w, h);
    const previous = renderer.getRenderTarget();
    const color = renderer.getClearColor(new T.Color());
    const alpha = renderer.getClearAlpha();
    const coverage = u.uA2C.value;
    const px = u.uPx.value;
    const blur = u.uCityBlur.value;
    try {
      // Never sample the destination texture. With no MSAA here, request
      // the native canopy's dithered coverage mode.
      u.uBlurPass.value = 1;
      u.uCityBlur.value = null;
      u.uA2C.value = 0;
      u.uRes.value.set(w, h);
      u.uPx.value = (px * y) / h;
      renderer.setRenderTarget(this.target);
      renderer.setClearColor(0, 0);
      renderer.clear();
      renderer.render(this.scene, camera);
      this.key = key;
      return true;
    } finally {
      u.uBlurPass.value = 0;
      u.uCityBlur.value = blur;
      u.uA2C.value = coverage;
      u.uRes.value.copy(u.uCityViewport.value);
      u.uPx.value = px;
      renderer.setClearColor(color, alpha);
      renderer.setRenderTarget(previous);
    }
  }

  releasePrograms() {
    for (const m of this.prepared.values()) m.dispose();
    this.prepared.clear();
  }

  dispose() {
    this.disposed = true;
    if (!this.pending) this.releasePrograms();
    this.scene.clear();
    this.target.dispose();
  }
}
