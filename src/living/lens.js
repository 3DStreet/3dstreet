// The source for camera effects contains only visible city geometry.
// Focus and bloom share a half-resolution mip chain. Sharpening needs
// a separate color sample after lighting, focus and tone mapping.
// The editor still draws the actual tiles, including their regular depth,
// into the main view. No screen quad or editor color buffer is involved.
import * as T from 'three';
import { SETTLE_MS } from '../tested/render-on-demand.js';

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
        .then(() => this.waitForDraws(renderer))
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

  // Three checks program logs on the first real draw. Even a linked
  // shader can block there behind earlier GPU work. Poll without waiting
  // on the main thread, allowing ordinary editor draws to settle first.
  async waitForDraws(renderer) {
    const gl = renderer.getContext?.();
    if (!gl?.fenceSync) return;
    const deadline = performance.now() + SETTLE_MS * 2;
    while (!this.disposed && performance.now() < deadline) {
      const frame = renderer.info.render.frame;
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!fence) return;
      try {
        gl.flush();
        do {
          await new Promise((resolve) => setTimeout(resolve, 16));
          if (this.disposed || performance.now() >= deadline) return;
        } while (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED);
      } finally {
        gl.deleteSync(fence);
      }
      if (frame === renderer.info.render.frame) return;
    }
  }

  update(
    renderer,
    camera,
    groups,
    sea,
    u,
    display,
    changed,
    onDraw,
    now = performance.now()
  ) {
    const { trees, bloom, depthOfField, sharpen } = display;
    const { x, y } = u.uCityViewport.value;
    const scale =
      bloom || depthOfField ? Math.min(0.5, Math.sqrt(1050000 / (x * y))) : 0;
    const w = Math.max(1, Math.floor(x * scale));
    const h = Math.max(1, Math.floor(y * scale));
    const content = [
      ...u.toCity.value.elements,
      u.uLamps.value,
      trees,
      ...groups.map((g) => g.id)
    ].join(',');
    const view = [
      x,
      y,
      ...camera.matrixWorld.elements,
      ...camera.projectionMatrix.elements
    ].join(',');
    // Leave sharpening out of an orbit or zoom. Retain its buffer but never
    // project an old frame onto the moving map. Request a final settled draw.
    if (this.view && view !== this.view) this.settleAt = now + 120;
    this.view = view;
    this.sharpReady = sharpen && now >= (this.settleAt ?? 0);
    if (sharpen && !this.sharpReady) onDraw();
    const key = [
      content,
      view,
      bloom,
      depthOfField,
      sharpen,
      this.sharpReady,
      ...u.uSunDir.value.toArray(),
      u.uHeight.value.id,
      u.uNight.value,
      ...u.uSkyCol.value.toArray(),
      u.uMoon.value,
      ...u.uMoonDir.value.toArray(),
      u.uHour.value,
      u.uTime.value,
      u.uTrafficTime.value,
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
      u.uCityAOOn.value,
      u.uReflOn.value
    ].join(',');
    if (!changed && key === this.key) return true;
    if (changed || content !== this.content) {
      this.collect(groups, sea);
      this.content = content;
      this.key = null;
    }
    this.prepare(renderer, camera, onDraw);
    if (this.pending || this.failed) return false;
    this.target.setSize(w, h);
    if (this.sharpReady) {
      this.graded ??= new T.WebGLRenderTarget(1, 1, {
        samples: Math.min(renderer.capabilities.maxSamples, 4)
      });
      const ratio = Math.min(1, Math.sqrt(1500000 / (x * y)));
      this.graded.setSize(
        Math.max(1, Math.floor(x * ratio)),
        Math.max(1, Math.floor(y * ratio))
      );
    } else if (!sharpen && this.graded) {
      this.graded.dispose();
      this.graded = null;
    }
    const previous = renderer.getRenderTarget();
    const color = renderer.getClearColor(new T.Color());
    const alpha = renderer.getClearAlpha();
    const coverage = u.uA2C.value;
    const px = u.uPx.value;
    const blur = u.uCityBlur.value;
    const grade = u.uCityGrade.value;
    const sharp = u.uCitySharpen.value;
    const optics = u.uCityOptics.value.clone();
    try {
      // Never sample a destination texture while drawing into it.
      u.uCitySharpen.value = 0;
      u.uCityGrade.value = null;
      u.uCityBlur.value = null;
      renderer.setClearColor(0, 0);
      if (scale) {
        u.uBlurPass.value = 1;
        u.uA2C.value = 0;
        u.uRes.value.set(w, h);
        u.uPx.value = (px * y) / h;
        renderer.setRenderTarget(this.target);
        renderer.clear();
        renderer.render(this.scene, camera);
      }
      if (this.sharpReady) {
        const { width, height } = this.graded;
        u.uBlurPass.value = 0;
        u.uCityBlur.value = scale ? this.target.texture : null;
        u.uCityOptics.value.set(Number(depthOfField), Number(bloom));
        u.uA2C.value = Number(this.graded.samples > 0);
        u.uCityViewport.value.set(width, height);
        u.uRes.value.set(width, height);
        u.uPx.value = (px * y) / height;
        renderer.setRenderTarget(this.graded);
        renderer.clear();
        renderer.render(this.scene, camera);
      }
      this.key = key;
      return true;
    } finally {
      u.uBlurPass.value = 0;
      u.uCityBlur.value = blur;
      u.uCityGrade.value = grade;
      u.uCitySharpen.value = sharp;
      u.uCityOptics.value.copy(optics);
      u.uCityViewport.value.set(x, y);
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
    this.graded?.dispose();
  }
}
