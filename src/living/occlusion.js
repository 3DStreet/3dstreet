// Ambient occlusion and bilateral filter adapted from Living Boston post.ts.
// Copyright 2026 Living Boston contributors (MIT). See LIVING-BOSTON-LICENSE.txt.
import * as T from 'three';

const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }`;
const occlusion = /* glsl */ `precision highp float; uniform highp sampler2D d; uniform vec2 px; uniform mat4 ip; uniform float rad; varying vec2 vUv;
    vec3 vp(vec2 u){ u=(floor(u/px+.25)+.5)*px; float z=texture2D(d,u).r; vec4 p=ip*vec4(vec3(u,z)*2.-1.,1.); return p.xyz/p.w; }
    void main(){ float z=texture2D(d,vUv).r; if(z>=.99999){ gl_FragColor=vec4(1.); return; }
      vec3 P=vp(vUv), r=vp(vUv+vec2(px.x,0.))-P, l=P-vp(vUv-vec2(px.x,0.)), u=vp(vUv+vec2(0.,px.y))-P, b=P-vp(vUv-vec2(0.,px.y));
      vec3 N=normalize(cross(abs(r.z)<abs(l.z)?r:l, abs(u.z)<abs(b.z)?u:b));
      float a=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.283, occ=0., sr=clamp(rad/(-P.z)*.9/px.y,3.,64.);
      for(int i=0;i<10;i++){ float t=(float(i)+.5)/10., an=a+float(i)*2.39996; vec3 v=vp(vUv+vec2(cos(an),sin(an))*sr*sqrt(t)*px)-P; float L=length(v);
        occ+=max(0.,dot(N,v/max(L,1e-3))-.07)*(1.-smoothstep(0.,1.,L/(rad*2.4))); }
      gl_FragColor=vec4(vec3(clamp(1.-occ/10.*2.6,0.,1.)),1.); }`;
const bilateral = /* glsl */ `uniform sampler2D t; uniform highp sampler2D d; uniform vec2 px; uniform float near,far; varying vec2 vUv;
    float lz(float z){ return near*far/(far-z*(far-near)); }
    void main(){ float c=0.,w=0.,z0=lz(texture2D(d,vUv+px*.12).r);
      for(int x=-2;x<=1;x++) for(int y=-2;y<=1;y++){ vec2 u=vUv+(vec2(x,y)+.5)*px; float k=exp(-abs(lz(texture2D(d,u+px*.12).r)-z0)/(z0*.006)); c+=texture2D(t,u).r*k; w+=k; }
      gl_FragColor=vec4(vec3(c/max(w,1e-4)),1.); }`;

function pass(fragmentShader, uniforms) {
  return new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false
  });
}

// A depth pass over just the visible city permits native contact shading
// without sampling the editor framebuffer or changing authored materials.
export class CityOcclusion {
  constructor(depthMaterial, treeDepth) {
    this.treeDepth = treeDepth;
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera();
    this.camera.matrixAutoUpdate = false;
    this.screen = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.depthMaterial = depthMaterial.clone();
    this.depthMaterial.polygonOffset = false;
    this.depth = new T.WebGLRenderTarget(1, 1, { format: T.RedFormat });
    this.depth.depthTexture = new T.DepthTexture(1, 1, T.UnsignedIntType);
    const mask = () =>
      new T.WebGLRenderTarget(1, 1, {
        format: T.RedFormat,
        depthBuffer: false
      });
    this.raw = mask();
    this.filtered = mask();
    const d = { value: this.depth.depthTexture };
    this.sample = pass(occlusion, {
      d,
      px: { value: new T.Vector2() },
      ip: { value: this.camera.projectionMatrixInverse },
      rad: { value: 20 }
    });
    this.blur = pass(bilateral, {
      d,
      t: { value: this.raw.texture },
      px: { value: new T.Vector2() },
      near: { value: 1 },
      far: { value: 2 }
    });
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.sample);
    this.quad.frustumCulled = false;
  }

  prepare(renderer, queuePrograms) {
    // The on-screen shader variant differs from our linear texture passes.
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(this.raw);
      for (const material of [this.sample, this.blur]) {
        this.quad.material = material;
        const materials = renderer.compile(this.quad, this.screen);
        queuePrograms?.(materials);
      }
    } finally {
      renderer.setRenderTarget(previous);
    }
  }

  collect(groups) {
    this.scene.clear();
    for (const group of groups) {
      group.updateWorldMatrix(true, true);
      group.traverseVisible((mesh) => {
        const tree = mesh.userData.cityCaster === 'tree';
        if (
          !mesh.isMesh ||
          !(tree ? this.treeDepth : mesh.geometry.attributes.pos4) ||
          mesh.material.uniforms.uInland ||
          mesh.material.defines.CITY_ROAD
        ) {
          return;
        }
        const proxy = new T.Mesh(
          mesh.geometry,
          tree ? this.treeDepth : this.depthMaterial
        );
        proxy.matrixAutoUpdate = false;
        proxy.matrix.copy(mesh.matrixWorld);
        this.scene.add(proxy);
      });
    }
  }

  update(renderer, camera, groups, changed, distance, trees) {
    const { width, height } = renderer.domElement;
    // Cap the private buffers independently of the editor's drawing scale.
    const scale = Math.min(1, Math.sqrt(4200000 / (width * height)));
    const w = Math.max(2, 2 * Math.floor((width * scale) / 2));
    const h = Math.max(2, 2 * Math.floor((height * scale) / 2));
    const key = [trees, ...groups.map((g) => g.id)].join(',');
    if (changed || key !== this.key) {
      this.collect(groups);
      this.key = key;
      this.view = null;
    }
    const view = [
      w,
      h,
      ...camera.matrixWorld.elements,
      ...camera.projectionMatrix.elements,
      this.treeDepth?.uniforms.uLeaf.value,
      distance
    ].join(',');
    if (view === this.view) return;
    this.view = view;
    this.depth.setSize(w, h);
    this.raw.setSize(w / 2, h / 2);
    this.filtered.setSize(w / 2, h / 2);

    // Keep sub-metre depth precision at the orbit target. Only the private
    // perspective projection needs this near plane. The editor can zoom to cm.
    const cam = this.camera;
    cam.matrix.copy(camera.matrixWorld);
    cam.updateMatrixWorld(true);
    cam.projectionMatrix.copy(camera.projectionMatrix);
    const near = Math.max(camera.near, distance * 0.001);
    const far = camera.far;
    cam.near = near;
    cam.far = far;
    cam.projectionMatrix.elements[10] = -(far + near) / (far - near);
    cam.projectionMatrix.elements[14] = (-2 * far * near) / (far - near);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();

    this.sample.uniforms.px.value.set(1 / w, 1 / h);
    this.sample.uniforms.rad.value = Math.min(90, 10 + distance * 0.0035);
    this.blur.uniforms.px.value.set(2 / w, 2 / h);
    this.blur.uniforms.near.value = near;
    this.blur.uniforms.far.value = far;
    const target = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(this.depth);
      renderer.clear();
      renderer.render(this.scene, cam);
      this.quad.material = this.sample;
      renderer.setRenderTarget(this.raw);
      renderer.render(this.quad, this.screen);
      this.quad.material = this.blur;
      renderer.setRenderTarget(this.filtered);
      renderer.render(this.quad, this.screen);
    } finally {
      renderer.setRenderTarget(target);
    }
  }

  dispose() {
    this.scene.clear();
    this.depthMaterial.dispose();
    this.depth.dispose();
    this.raw.dispose();
    this.filtered.dispose();
    this.sample.dispose();
    this.blur.dispose();
    this.quad.geometry.dispose();
  }
}
