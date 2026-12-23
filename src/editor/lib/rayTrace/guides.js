/**
 * Noise-free pictures of what the camera sees, to steer the noise filter:
 * the surfaces' own colours, and their direction and distance. Rasterized
 * from the baked scene, many times with a shifted pixel grid, so that edges
 * and leaves come out as soft as the path tracer draws them.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { SURFACE, surfaceKindOf } from './tracerPatches.js';

const SHIFTS = 16;

const vertexShader = /* glsl */ `
  uniform mat3 uvMatrix;
  varying vec2 vUv;
  varying vec4 vTint;
  varying vec3 vNormalWorld;
  varying float vDistance;
  void main() {
    vUv = ( uvMatrix * vec3( uv, 1.0 ) ).xy;
    vTint = color;
    vNormalWorld = normal;
    gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 );
    vDistance = gl_Position.w;
  }
`;

const fragmentShader = /* glsl */ `
  layout( location = 0 ) out vec4 outColor;
  layout( location = 1 ) out vec4 outNormal;
  layout( location = 2 ) out vec4 outDistance;
  uniform vec4 tint;
  uniform sampler2D map;
  uniform bool hasMap;
  uniform float cutoff;
  uniform bool plain;
  uniform bool blended;
  uniform float farthest;
  varying vec2 vUv;
  varying vec4 vTint;
  varying vec3 vNormalWorld;
  varying float vDistance;
  void main() {
    vec4 c = tint * vTint;
    if ( hasMap ) c *= texture2D( map, vUv );
    if ( cutoff > 0.0 && c.a < cutoff ) discard;
    // See-through and glass: what is seen is not this surface's colour.
    float cover = blended ? clamp( c.a, 0.0, 1.0 ) : 1.0;
    outColor = plain ? vec4( 0.0 ) : vec4( c.rgb * cover, cover );
    outNormal = vec4( normalize( vNormalWorld ), 1.0 );
    outDistance = vec4( log2( 1.0 + vDistance ), 0.0, 0.0, 1.0 );
    // Logarithmic, or paint and road would flicker into each other.
    gl_FragDepth = log2( 1.0 + vDistance ) / farthest;
  }
`;

function guideMaterial(material, far) {
  const { map } = material;
  const blended =
    material.transparent && surfaceKindOf(material) === SURFACE.MAP_LAYER;
  if (map?.matrixAutoUpdate) map.updateMatrix();
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexColors: true,
    side: material.side,
    vertexShader,
    fragmentShader,
    // A map layer lets what is behind it show; see renderGuides.
    transparent: blended,
    blending: blended ? THREE.CustomBlending : THREE.NoBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      uvMatrix: { value: map?.matrix ?? new THREE.Matrix3() },
      tint: {
        value: new THREE.Vector4(...material.color.toArray(), material.opacity)
      },
      map: { value: map ?? null },
      hasMap: { value: !!map },
      cutoff: { value: material.alphaTest },
      plain: {
        value:
          !blended &&
          (material.transmission > 0 ||
            (material.transparent && !material.alphaTest))
      },
      blended: { value: blended },
      farthest: { value: Math.log2(1 + far) }
    }
  });
}

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} baked - from bakeScene
 * @param {THREE.Camera} camera - in world space
 * @returns {{color: THREE.Texture, shape: THREE.Texture,
 *   sharp: THREE.Texture, dispose: () => void}} `sharp` is `color` with
 *   alpha 1 where a pixel shows one surface, not an edge
 */
export function renderGuides(renderer, baked, camera, width, height) {
  const targetOptions = {
    type: THREE.HalfFloatType,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter
  };
  const frame = new THREE.WebGLRenderTarget(width, height, {
    ...targetOptions,
    count: 3
  });
  const sum = new THREE.WebGLRenderTarget(width, height, {
    ...targetOptions,
    count: 2,
    depthBuffer: false
  });
  const add = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneFactor,
    uniforms: {
      color: { value: frame.textures[0] },
      normal: { value: frame.textures[1] },
      distance: { value: frame.textures[2] }
    },
    vertexShader:
      'void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: /* glsl */ `
      layout( location = 0 ) out vec4 outColor;
      layout( location = 1 ) out vec4 outShape;
      uniform sampler2D color;
      uniform sampler2D normal;
      uniform sampler2D distance;
      void main() {
        ivec2 p = ivec2( gl_FragCoord.xy );
        vec4 c = texelFetch( color, p, 0 );
        // Sky or see-through: no colour of its own.
        outColor = ( c + vec4( vec3( 1.0 - c.a ), 0.0 ) ) / ${SHIFTS}.0;
        outShape = vec4( texelFetch( normal, p, 0 ).xyz, texelFetch( distance, p, 0 ).x ) / ${SHIFTS}.0;
      }
    `
  });
  const quad = new FullScreenQuad(add);
  const sharp = new THREE.WebGLRenderTarget(width, height, {
    ...targetOptions,
    depthBuffer: false
  });
  const mark = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    uniforms: {
      color: { value: sum.textures[0] },
      shape: { value: sum.textures[1] }
    },
    vertexShader:
      'void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D color;
      uniform sampler2D shape;
      void main() {
        ivec2 p = ivec2( gl_FragCoord.xy );
        vec4 c = texelFetch( color, p, 0 );
        bool whole = c.a > 0.99 && length( texelFetch( shape, p, 0 ).xyz ) > 0.97;
        gl_FragColor = vec4( c.rgb, whole ? 1.0 : 0.0 );
      }
    `
  });

  const scene = new THREE.Scene();
  const materials = [];
  for (const mesh of baked.children) {
    if (!mesh.isMesh) continue;
    const material = guideMaterial(mesh.material, camera.far);
    materials.push(material);
    const copy = new THREE.Mesh(mesh.geometry, material);
    copy.matrixAutoUpdate = false;
    scene.add(copy);
    if (material.transparent) {
      // Only the layer's nearest surface shows: settle which that is first.
      const nearest = material.clone();
      nearest.transparent = false;
      nearest.colorWrite = false;
      materials.push(nearest);
      const depth = new THREE.Mesh(mesh.geometry, nearest);
      depth.matrixAutoUpdate = false;
      depth.renderOrder = 1;
      scene.add(depth);
    }
  }

  const view = camera.clone(false);
  const clear = renderer.getClearColor(new THREE.Color());
  const clearAlpha = renderer.getClearAlpha();
  const { autoClear } = renderer;
  renderer.setClearColor(0, 0);
  renderer.setRenderTarget(sum);
  renderer.clear();
  // A tent, as wide as the path tracer's: evenly spread, thinner outwards.
  const tent = (u) =>
    u < 0.5 ? Math.sqrt(2 * u) - 1 : 1 - Math.sqrt(2 - 2 * u);
  for (let i = 0; i < SHIFTS; i++) {
    const x = tent((i + 0.5) / SHIFTS);
    const y = tent((((i * 7) % SHIFTS) + 0.5) / SHIFTS);
    view.projectionMatrix
      .makeTranslation((2 * x) / width, (2 * y) / height, 0)
      .multiply(camera.projectionMatrix);
    view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
    renderer.setRenderTarget(frame);
    renderer.autoClear = true;
    renderer.render(scene, view);
    renderer.setRenderTarget(sum);
    renderer.autoClear = false;
    quad.render(renderer);
  }
  quad.material = mark;
  renderer.setRenderTarget(sharp);
  quad.render(renderer);
  renderer.autoClear = autoClear;
  renderer.setClearColor(clear, clearAlpha);
  renderer.setRenderTarget(null);

  // The path tracer keeps its own copy of the geometry on the card.
  for (const mesh of scene.children) mesh.geometry.dispose();
  materials.forEach((material) => material.dispose());
  add.dispose();
  mark.dispose();
  quad.dispose();
  frame.dispose();
  return {
    color: sum.textures[0],
    shape: sum.textures[1],
    sharp: sharp.texture,
    dispose() {
      sum.dispose();
      sharp.dispose();
    }
  };
}
