import * as T from 'three';
import { makeUniforms, makeNoise } from './native/env.js';
import { buildingMaterial, depthMaterial } from './native/buildings.js';
import { groundMaterial } from './native/ground.js';
import { waterMaterial } from './native/water.js';
import {
  lampMaterial,
  treeInstances,
  setTreeDetail,
  treeMaterial,
  treeDepth
} from './native/trees.js';
import { syncEnvironment } from './environment.js';
import { CityReflections, seesWater } from './reflections.js';
import { CityLabels } from './labels.js';
import { CityLens } from './lens.js';
import { CityOcclusion } from './occlusion.js';
import { StreetGround } from './street-ground.js';
import { grade, lens } from './native/grade.js';

// The upstream bake records a calendar date, with no time or zone.
// Missing or malformed provenance must not stop a map from opening.
export function cityBuildDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
    ? value
    : null;
}

// Native grids are indexed east/north. Keep the original 8 km review area.
// Ground and buildings have independent coarse coverage and refinement.
export function nativeIndex(meta) {
  // The native 1 km medium meshes cover the same cells as the full
  // buildings. A 4 km far mesh can contain many offscreen neighbourhoods.
  // Older releases only have the far set, which remains a usable fallback.
  const inArea = ([x, y], size, radius = 4000) =>
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    Math.abs(x + 0.5) * size <= radius &&
    Math.abs(y + 0.5) * size <= radius;
  const medium = new Set(
    meta.tiles.m
      ?.filter((cell) => inArea(cell, 1000))
      .map(([x, y]) => x + '_' + y)
  );
  const preview =
    medium.size &&
    meta.tiles.b
      .filter((cell) => inArea(cell, 1000))
      .every(([x, y]) => medium.has(x + '_' + y))
      ? 'm'
      : 'l';
  const tiles = [];
  for (const kind of ['f', 'l', 'm', 'g', 'b', 't']) {
    if (kind === 'm' && preview !== kind) continue;
    const far = kind === 'f' || kind === 'l';
    const size = far ? 4000 : 1000;
    for (const [x, y] of meta.tiles[kind] ?? []) {
      // A single outer ring fills the background of low camera angles.
      // It never has children, a placement index or a role in first paint.
      const distant = !inArea([x, y], size);
      if (distant && (!far || !inArea([x, y], size, 8000))) continue;
      if (!distant && kind === 'l' && preview !== kind) continue;
      const cell = x + '_' + y + '.bin';
      const region = Math.floor(x / 4) + '_' + Math.floor(y / 4) + '.bin';
      let parent = null;
      if (kind === 'b') parent = preview === 'm' ? 'm/' + cell : 'l/' + region;
      if (kind === 'g' || kind === 't') parent = 'f/' + region;
      tiles.push({
        uri: kind + '/' + cell,
        coarse: far || kind === preview,
        distant,
        parent,
        boundsEastSouthM: [x * size, -(y + 1) * size, (x + 1) * size, -y * size]
      });
    }
  }
  return {
    tiles,
    extentKm: 16,
    framePolicy: {
      axes: 'north,up,east',
      origin: { longitude: meta.lon0, latitude: meta.lat0 }
    }
  };
}

const scale = 32767 / 16;
function texture(data, w, h, type) {
  const map = new T.DataTexture(data, w, h, T.RedFormat, type);
  map.minFilter = map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

// Keep the native lighting, terrain sampling and facade coordinates in
// east/up/south. Only projection and depth belong to the A-Frame camera.
function adapt(material, uniforms) {
  Object.assign(material.uniforms, uniforms);
  material.vertexShader =
    '#include <common>\n#include <logdepthbuf_pars_vertex>\nuniform mat4 toCity;\n' +
    material.vertexShader
      .replace('vW=w.xyz;', 'vW=(toCity*w).xyz;')
      .replace(/}\s*$/, '\n#include <logdepthbuf_vertex>\n}');
  material.fragmentShader =
    '#include <logdepthbuf_pars_fragment>\nuniform mat4 toCity; uniform float cityOpacity,uExposure,uCityAOOn; uniform sampler2D uCityAO; uniform vec2 uCityViewport;\n' +
    grade +
    lens +
    material.fragmentShader
      .replaceAll('cameraPosition', '(toCity*vec4(cameraPosition,1.)).xyz')
      .replace(
        /}\s*$/,
        `
 #include <logdepthbuf_fragment>
 // Fragment depth replaces polygonOffset under A-Frame's logarithmic depth.
 #if defined(USE_LOGARITHMIC_DEPTH_BUFFER) && defined(CITY_ROAD)
 // The base has a +1 slope offset and its overlays have -1.5 in
 // Living Boston. Use their relative bias in log depth units.
 float slope = max(abs(dFdx(gl_FragDepth)),abs(dFdy(gl_FragDepth)));
 gl_FragDepth -= 2.5*slope + 10./16777216.;
 #endif
 if(uRefl>.5) return;
 if(uBlurPass>.5) {
   gl_FragColor = vec4(min(gl_FragColor.rgb, vec3(16.)), 1.);
   return;
 }
 vec2 cityUV = gl_FragCoord.xy/uCityViewport;
 if(uCityAOOn>.5) {
   float shade=mix(1.,texture2D(uCityAO,cityUV).r,1.-.4*uNight);
   gl_FragColor.rgb *= vec3(shade,shade*.985+.015,shade*.96+.04);
 }
 vec3 hdr = cityOptics(gl_FragColor.rgb,cityUV,uFocusDist,uNight);
 vec3 cityColor = agx(hdr*uExposure,uNight);
 gl_FragColor.rgb=mix(cityColor,cityColor*vec3(1.025,1.,.965)+vec3(0.,.002,.005),1.-uNight*.6);
 if(uCitySharpen>.5) gl_FragColor.rgb += cityContrast(cityUV);
 gl_FragColor.a*=cityOpacity;
 }`
      );
  return material;
}

// The regional height field is only for focus and labels. Placement uses
// the exact triangles currently shown, including managed street footprints.
function sampleHeight(u, east, south) {
  const { data, width, height } = u.uHeight.value.image;
  const box = u.uHeightBox.value;
  const x = ((east - box.x) * width) / box.z - 0.5;
  const z = ((south - box.y) * height) / box.w - 0.5;
  if (x < 0 || x >= width - 1 || z < 0 || z >= height - 1) return null;
  const i = Math.floor(z) * width + Math.floor(x);
  const a = x - Math.floor(x);
  const b = z - Math.floor(z);
  return T.MathUtils.lerp(
    T.MathUtils.lerp(data[i], data[i + 1], a),
    T.MathUtils.lerp(data[i + width], data[i + width + 1], a),
    b
  );
}
export function focusDistance(u, eye, dir) {
  const atHeight = (y) =>
    T.MathUtils.clamp((y - eye.y) / Math.min(-0.05, dir.y), 100, 9000);
  let distance = atHeight(0);
  if (dir.y > -0.05) return distance;
  for (let pass = 0; pass < 3; pass++) {
    const y = sampleHeight(
      u,
      eye.x + dir.x * distance,
      eye.z + dir.z * distance
    );
    if (y === null) break;
    distance = atHeight(y);
  }
  return distance;
}

export class NativeBoston {
  constructor(tiles) {
    this.tiles = tiles;
    this.labels = new CityLabels();
    this.streets = new StreetGround();
    this.u = makeUniforms();
    const u = this.u;
    u.toCity = { value: new T.Matrix4() };
    u.cityOpacity = { value: 1 };
    u.uCityAOOn = { value: 0 };
    u.uCityAO = { value: null };
    u.uCityViewport = { value: new T.Vector2() };
    u.uCityOptics = { value: new T.Vector2() };
    u.uBlurPass = { value: 0 };
    u.uCityBlur = { value: null };
    u.uCitySharpen = { value: 0 };
    u.uCityGrade = { value: null };
    u.uNoise.value = makeNoise();
    this.depth = depthMaterial.clone();
    this.treeDepth = treeDepth.clone();
    Object.assign(this.treeDepth.uniforms, u);
    this.shadow = new T.WebGLRenderTarget(1, 1, { format: T.RedFormat });
    const d = new T.DepthTexture(1, 1, T.UnsignedIntType);
    d.compareFunction = T.LessEqualCompare;
    d.minFilter = d.magFilter = T.LinearFilter;
    this.shadow.depthTexture = d;
    u.uShadowMap.value = d;
  }
  prepareOcclusion(renderer) {
    if (!this.occlusion) {
      this.occlusion = new CityOcclusion(this.depth, this.treeDepth);
      this.occlusion.prepare(renderer);
      this.u.uCityAO.value = this.occlusion.filtered.texture;
    }
  }
  prepareReflection(renderer, camera, mesh) {
    if (this.reflections?.key || renderer.xr.isPresenting) return;
    this.reflections ??= new CityReflections(renderer);
    this.reflections.prepare(renderer, camera, mesh);
  }
  setPlaces(places) {
    this.labels.set(places, (x, z) => sampleHeight(this.u, x, z));
  }
  init(meta) {
    this.built = cityBuildDate(meta.built);
    this.hoods = meta.hoods ?? [];
    const { gw, gh, gx0, gn0, cell } = meta;
    if (
      !Number.isInteger(gw) ||
      !Number.isInteger(gh) ||
      gw <= 0 ||
      gh <= 0 ||
      gw * gh > 16000000
    ) {
      throw Error('Invalid terrain dimensions');
    }
    const u = this.u;
    // All vertex elevations are baked into the tile. The regional rasters
    // only refine normals and water colouring, so do not block first paint.
    this.grid = { gw, gh };
    u.uHeight.value = texture(new Float32Array(1), 1, 1, T.FloatType);
    u.uShore = {
      value: texture(new Uint8Array([32]), 1, 1, T.UnsignedByteType)
    };
    u.uShoreBox = { value: new T.Vector4(0, 0, 1, 1) };
    u.uHeightBox.value.set(
      gx0 - cell / 2,
      -gn0 - (gh - 0.5) * cell,
      gw * cell,
      gh * cell
    );
    const sea = new T.BufferGeometry();
    sea.setAttribute(
      'pos4',
      new T.BufferAttribute(
        new Float32Array([
          -4000, 0, -4000, 0, -4000, 0, 4000, 0, 4000, 0, 4000, 0, 4000, 0,
          -4000, 0
        ]),
        4
      )
    );
    sea.setIndex([0, 1, 2, 0, 2, 3]);
    sea.boundingSphere = new T.Sphere(new T.Vector3(), 6000);
    this.sea = new T.Mesh(sea, adapt(waterMaterial('sea'), u));
    this.tiles.group.add(this.sea);
  }
  async loadShading(signal, decode) {
    const { gw, gh } = this.grid;
    const read = async (file) => {
      const r = await fetch(new URL(file, this.tiles.rootURL), { signal });
      if (!r.ok) throw Error('Missing ' + file);
      return r.arrayBuffer();
    };
    const [{ heights }, shore] = await Promise.all([
      read('height.bin').then((buffer) => decode(buffer, signal, { gw, gh })),
      read('shore.bin')
    ]);
    signal.throwIfAborted();
    const [x, z, w, h, n, m] = new Float32Array(shore, 0, 6);
    if (
      !Number.isInteger(n) ||
      !Number.isInteger(m) ||
      n <= 0 ||
      m <= 0 ||
      n * m !== shore.byteLength - 24
    ) {
      throw Error('Invalid shoreline payload');
    }
    const u = this.u;
    u.uHeight.value.dispose();
    u.uShore.value.dispose();
    u.uHeight.value = texture(heights, gw, gh, T.FloatType);
    u.uShore.value = texture(
      new Uint8Array(shore, 24),
      n,
      m,
      T.UnsignedByteType
    );
    u.uShoreBox.value.set(x, z, w, h);
  }
  build(uri, s) {
    const [, kind, x, y] = uri.match(/([flmgbt])\/(-?\d+)_(-?\d+)\.bin$/);
    const far = kind === 'f' || kind === 'l';
    const size = far ? 4000 : 1000;
    const group = new T.Group();
    group.position.set((Number(y) + 0.5) * size, 0, (Number(x) + 0.5) * size);
    group.rotation.y = -Math.PI / 2;
    const add = (geometry, material, cast = false, tree = false) => {
      const mesh = new T.Mesh(geometry, adapt(material, this.u));
      if (tree) material.userData.cityOrder = 8;
      if (!tree) mesh.scale.setScalar(scale);
      geometry.boundingSphere = new T.Sphere(
        new T.Vector3(),
        (size * 0.75 + 300) / (tree ? 1 : scale)
      );
      if (cast) mesh.userData.cityCaster = tree ? 'tree' : 'mesh';
      group.add(mesh);
    };
    const part = (key, make, cast = false) => {
      if (!s[key + 'p']) return;
      const g = new T.BufferGeometry();
      g.setAttribute('pos4', new T.BufferAttribute(s[key + 'p'], 4, true));
      g.setAttribute('attr', new T.BufferAttribute(s[key + 'a'], 4, true));
      g.setIndex(new T.BufferAttribute(s[key + 'i'], 1));
      if (s[key + 'ground']) g.userData.groundIndex = s[key + 'ground'];
      const material = make();
      material.userData.cityOrder = { b: 0, o: 1, w: 4, s: 6, '': 7 }[key];
      if (key === 'o') material.defines.CITY_ROAD = 1;
      add(g, material, cast);
    };
    if (kind === 't' && s.l) {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(s.l, 4, true));
      g.setAttribute(
        'streetFit',
        new T.BufferAttribute(new Float32Array(s.l.length / 2), 2)
      );
      g.boundingSphere = new T.Sphere(new T.Vector3(), 1050 / scale);
      const material = lampMaterial.clone();
      Object.assign(material.uniforms, this.u);
      const lamps = new T.Points(g, material);
      lamps.scale.setScalar(scale);
      lamps.visible = false;
      group.add(lamps);
    }
    if (kind === 't' && s.t) {
      add(treeInstances(s.t), treeMaterial.clone(), true, true);
    } else if (kind === 'b' || kind === 'l' || kind === 'm') {
      part('', () => buildingMaterial(far), true);
    } else {
      part('b', () => groundMaterial(far ? 'far' : 'base'));
      part('o', () => groundMaterial(far ? 'faroverlay' : 'overlay'));
      part('s', () => groundMaterial('structure'), true);
      part('w', () => waterMaterial(far ? 'far' : 'inland'));
    }
    return group;
  }
  update(camera, renderer, opacity, env, settings, flatteners, onDraw) {
    const u = this.u;
    u.cityOpacity.value = opacity;
    this.sea.visible = opacity === 1;
    const seaScale = settings.display.skyline ? 2 : 1;
    this.sea.scale.set(seaScale, 1, seaScale);
    const toCity = u.toCity.value
      .makeRotationY(Math.PI / 2)
      .multiply(new T.Matrix4().copy(this.tiles.group.matrixWorld).invert());
    syncEnvironment(u, env, settings);
    // The native canopy falls back to coverage dithering without MSAA.
    this.msaa ??= renderer.getContextAttributes().antialias;
    u.uA2C.value = Number(this.msaa);
    const { wind, traffic } = settings.display;
    const time = (performance.now() / 1000) % 3600;
    if (wind) u.uTime.value = time;
    if (traffic) u.uTrafficTime.value = time;
    if (wind || traffic) onDraw();
    const eye = new T.Vector3()
      .setFromMatrixPosition(camera.matrixWorld)
      .applyMatrix4(toCity);
    const dir = camera
      .getWorldDirection(new T.Vector3())
      .transformDirection(toCity);
    const distance = focusDistance(u, eye, dir);
    u.uFocusDist.value = distance;
    if (settings.display.labels && !renderer.xr.isPresenting) {
      this.labels.update(
        this.tiles.group,
        camera,
        renderer.domElement,
        distance,
        opacity
      );
    } else this.labels.clear();
    const radius =
      Math.max(420, distance * 0.44) * Math.max(1, camera.aspect * 0.62);
    // The far side of a tilted view covers more ground.
    const focus = eye.clone().addScaledVector(dir, distance + 0.3 * radius);
    focus.y = 0;
    const visible = [...this.tiles.visibleTiles]
      .map((t) => t.engineData.scene)
      .filter((g) => g?.visible);
    const groundChanged = this.streets.update(visible, flatteners);
    if (groundChanged) {
      this.key = null;
      onDraw();
    }
    let lampsChanged = false;
    const angle = camera.isPerspectiveCamera
      ? 2 / camera.projectionMatrix.elements[5]
      : 0;
    for (const group of visible) {
      // The camera is east/up/south, while tile origins are north/up/east.
      const { x: north, z: east } = group.position;
      const d = Math.hypot(eye.x - east, eye.y, eye.z + north);
      const span = Math.max(1, d - 500) * angle;
      for (const mesh of group.children) {
        if (mesh.isPoints) {
          const lit = u.uLamps.value > 0 && span < 2700;
          if (lit !== mesh.visible) lampsChanged = true;
          mesh.visible = lit;
        }
        if (mesh.userData.cityCaster !== 'tree') continue;
        mesh.visible = settings.display.trees;
        const shadow = span < 1620;
        if (mesh.userData.treeShadow !== shadow) this.key = null;
        mesh.userData.treeShadow = shadow;
        setTreeDetail(mesh.geometry, span);
      }
    }
    const effects =
      opacity === 1 && camera.isPerspectiveCamera && !renderer.xr.isPresenting;
    const ao = effects && settings.display.occlusion;
    u.uCityAOOn.value = Number(ao);
    renderer.getDrawingBufferSize(u.uCityViewport.value);
    if (ao) {
      this.prepareOcclusion(renderer);
      this.occlusion.update(
        renderer,
        camera,
        visible,
        groundChanged,
        distance,
        settings.display.trees
      );
    } else if (this.occlusion) {
      this.occlusion.dispose();
      this.occlusion = null;
      u.uCityAO.value = null;
    }
    u.uPx.value =
      2 / (camera.projectionMatrix.elements[5] * renderer.domElement.height);
    this.updateShadows(renderer, visible, settings, focus, radius);
    u.uRes.value.copy(u.uCityViewport.value);
    const enabled = effects && settings.display.reflections;
    const pending = enabled && this.reflections?.pending.length;
    const reflect = enabled && !pending && seesWater(camera, u);
    u.uReflOn.value = Number(reflect);
    if (reflect) {
      this.reflections ??= new CityReflections(renderer);
      this.reflections.update(
        renderer,
        camera,
        visible,
        u,
        groundChanged || lampsChanged
      );
      u.uReflTex.value = this.reflections.target.texture;
    } else if (this.reflections && !pending) {
      this.reflections.dispose();
      this.reflections = null;
      u.uReflTex.value = null;
    }
    const { depthOfField, bloom, sharpen } = settings.display;
    if (effects && (depthOfField || bloom || sharpen)) {
      this.lens ??= new CityLens(renderer);
      const ready = this.lens.update(
        renderer,
        camera,
        visible,
        this.sea,
        u,
        settings.display,
        groundChanged || lampsChanged,
        onDraw
      );
      u.uCityBlur.value =
        ready && (bloom || depthOfField) ? this.lens.target.texture : null;
      const sharp = ready && this.lens.sharpReady;
      u.uCityGrade.value = sharp ? this.lens.graded.texture : null;
      u.uCitySharpen.value = Number(sharp);
      u.uCityOptics.value.set(
        Number(ready && depthOfField),
        Number(ready && bloom)
      );
    } else if (this.lens) {
      this.lens.dispose();
      this.lens = null;
      u.uCityBlur.value = null;
      u.uCityGrade.value = null;
      u.uCitySharpen.value = 0;
      u.uCityOptics.value.set(0, 0);
    }
  }
  updateShadows(renderer, visible, settings, focus, radius) {
    const u = this.u;
    const toCity = u.toCity.value;
    const size = u.uShadowOn.value
      ? Math.min(
          renderer.capabilities.maxTextureSize,
          settings.display.fineShadows ? 4096 : 2048
        )
      : 1;
    if (this.shadow.width !== size) {
      this.shadow.setSize(size, size);
      this.key = null;
    }
    u.uShadowTexel.value = 1 / size;
    if (!u.uShadowOn.value) {
      // sampler2DShadow needs a valid texture even before the first day pass.
      if (!this.key) {
        const target = renderer.getRenderTarget();
        try {
          renderer.setRenderTarget(this.shadow);
          renderer.clear();
        } finally {
          renderer.setRenderTarget(target);
        }
      }
      this.key = 'off';
      return;
    }
    const key = [
      ...u.uSunDir.value.toArray(),
      settings.display.trees,
      u.uLeaf.value,
      Math.round(focus.x / 25),
      Math.round(focus.z / 25),
      Math.round(radius / 20),
      ...visible.map((o) => o.id)
    ].join(',');
    if (key === this.key) return;
    this.key = key;
    const light = new T.OrthographicCamera(
      -radius,
      radius,
      radius,
      -radius,
      10,
      radius * 6 + 4000
    );
    light.position
      .copy(focus)
      .addScaledVector(u.uSunDir.value, radius * 3 + 1000);
    light.lookAt(focus);
    light.updateMatrixWorld();
    // Snap the shadow origin in light space to keep edges steady while moving.
    const texel = (2 * radius) / size;
    const offset = new T.Vector3().applyMatrix4(light.matrixWorldInverse);
    offset.set(
      offset.x - Math.round(offset.x / texel) * texel,
      offset.y - Math.round(offset.y / texel) * texel,
      0
    );
    light.position.add(offset.applyQuaternion(light.quaternion));
    light.updateMatrixWorld();
    u.uShadowMat.value.multiplyMatrices(
      light.projectionMatrix,
      light.matrixWorldInverse
    );
    u.uShadowWorld.value = texel;
    // Draw only tile casters into our depth texture. Never change editor lights,
    // scene membership, shadow settings or materials of unrelated objects.
    const casters = new T.Scene();
    for (const group of visible) {
      group.updateWorldMatrix(true, true);
      for (const mesh of group.children) {
        if (
          !mesh.visible ||
          !mesh.userData.cityCaster ||
          mesh.userData.treeShadow === false
        ) {
          continue;
        }
        const caster = new T.Mesh(
          mesh.geometry,
          mesh.userData.cityCaster === 'tree' ? this.treeDepth : this.depth
        );
        caster.matrixAutoUpdate = false;
        caster.matrix.multiplyMatrices(toCity, mesh.matrixWorld);
        casters.add(caster);
      }
    }
    const target = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(this.shadow);
      renderer.clear();
      renderer.render(casters, light);
    } finally {
      renderer.setRenderTarget(target);
    }
  }
  dispose() {
    this.labels.clear();
    this.streets.clear();
    this.reflections?.dispose();
    this.lens?.dispose();
    this.occlusion?.dispose();
    this.shadow.dispose();
    this.depth.dispose();
    this.treeDepth.dispose();
    this.u.uNoise.value.dispose();
    this.u.uHeight.value?.dispose();
    this.u.uShore?.value.dispose();
    if (this.sea) {
      this.sea.removeFromParent();
      this.sea.geometry.dispose();
      this.sea.material.dispose();
    }
  }
}
