/**
 * Everything this app changes in three-gpu-pathtracer's shader
 * (docs/ray-traced-render.md). Each patch throws when the library no longer
 * contains the code it changes, and a test runs them all.
 */
import * as THREE from 'three';
import { toneCurveGLSL } from './toneCurve.js';

/**
 * What a surface is, beyond its physical parameters. The path tracer has no
 * room for custom fields, so `setSurfaceKind` stores it in one that is unused
 * here (nothing in the app has a clearcoat normal map).
 */
export const SURFACE = Object.freeze({
  LIT: 1,
  // Drawn unlit in the viewport: the light is already in the colours.
  PHOTO: 2,
  // A photo that is a map layer: see-through, it hides its own far side.
  MAP_LAYER: 3,
  // Leaves: thin, so they pass light on.
  LEAF: 4,
  // Paint on a road, floating just above it: casts no shadow.
  MARKING: 5
});

export function setSurfaceKind(material, kind) {
  material.clearcoatNormalScale.set(kind, 1);
}

export const surfaceKindOf = (material) => material.clearcoatNormalScale.x;

function replace(shader, from, to, name) {
  if (!shader.includes(from)) {
    throw new Error(`three-gpu-pathtracer changed: see ${name}`);
  }
  return shader.replace(from, () => to);
}

/**
 * The path tracer aims sun rays at the centres of sky pixels, a handful for
 * the sun's disk, so a soft shadow comes out as a few overlapping sharp ones.
 * Spread them over the whole pixel. (Random numbers 7.zw are otherwise unused.)
 */
export function smoothSunSampling(shader) {
  const from = 'vec2 uv = vec2( u, v );';
  return replace(
    shader,
    from,
    `${from}
    uv += ( rand4( 7 ).zw - 0.5 ) / vec2( textureSize( envMapInfo.map, 0 ) );`,
    'smoothSunSampling'
  );
}

// Random numbers 17 to 19 are unused by the library.
const HELPERS = /* glsl */ `
  uniform sampler2D sharpColor;
  uniform vec3 sunDirection;
  uniform float sunRadius;
  uniform float sunShare;
  uniform float photoGain;
  uniform float photoShadow;
  uniform float skyGain;
  uniform float leafLight;
  uniform float bounceSaturation;

  ${toneCurveGLSL}

  // Set while tracing towards the sun: photos do not block it.
  bool throughPhotos = false;

  int surfaceKind( Material m ) { return int( round( m.clearcoatNormalScale.x ) ); }
  bool isPhoto( int kind ) { return kind == ${SURFACE.PHOTO} || kind == ${SURFACE.MAP_LAYER}; }
`;

const PHOTO_FUNCTIONS = /* glsl */ `
  vec4 photoColor( Material material, SurfaceHit hit ) {
    vec2 uv = textureSampleBarycoord( attributesArray, ATTR_UV, hit.barycoord, hit.faceIndices.xyz ).xy;
    vec4 c = vec4( material.color, material.opacity );
    if ( material.map != - 1 ) c *= texture2D( textures, vec3( ( material.mapTransform * vec3( uv, 1 ) ).xy, material.map ) );
    if ( material.vertexColors ) c *= textureSampleBarycoord( attributesArray, ATTR_COLOR, hit.barycoord, hit.faceIndices.xyz );
    if ( material.alphaMap != - 1 ) c.a *= texture2D( textures, vec3( ( material.alphaMapTransform * vec3( uv, 1 ) ).xy, material.alphaMap ) ).x;
    return c;
  }

  // How much of its light a photo keeps next to the objects placed on it:
  // their sun shadow, and the soft darkening where they touch the ground.
  float photoLight( RenderState state, vec3 point, vec3 normal ) {
    vec3 blocked;
    Ray ray;
    ray.origin = point;
    throughPhotos = true;
    float light = 0.0;
    if ( sunShare > 0.0 ) {
      vec2 r = rand2( 18 );
      float spread = sunRadius * sqrt( r.x );
      vec3 across = normalize( cross( sunDirection, abs( sunDirection.y ) > 0.9 ? vec3( 1, 0, 0 ) : vec3( 0, 1, 0 ) ) );
      ray.direction = normalize( sunDirection + spread * (
        cos( 2.0 * PI * r.y ) * across + sin( 2.0 * PI * r.y ) * cross( sunDirection, across ) ) );
      if ( ! attenuateHit( state, ray, INFINITY, blocked ) ) light += sunShare * luminance( blocked );
    }
    ray.direction = normalize( normal * 1.001 + sampleSphere( rand2( 19 ) ) );
    if ( ! attenuateHit( state, ray, 20.0, blocked ) ) light += ( 1.0 - sunShare ) * luminance( blocked );
    throughPhotos = false;
    return mix( 1.0, light, photoShadow );
  }
`;

/**
 * The path tracer shrinks every texture to one size, 512 px in a scene with
 * many 3D Tiles. What the camera sees directly takes its colour from the
 * full-size textures instead (guides.js).
 *
 * WebGL 2 promises 16 textures per shader and the library uses them all: the
 * lamp profiles (IES files, which nothing here has) give up theirs.
 */
export function sharpTextures(shader) {
  const name = 'sharpTextures';
  let out = replace(shader, 'uniform sampler2DArray iesProfiles;', '', name);
  out = replace(out, 'lights.tex, iesProfiles,', 'lights.tex, textures,', name);
  return replace(
    out,
    'vec3 seenFrom = - ray.direction;',
    `if ( state.firstRay && photoLayers == 0 && kind != ${SURFACE.LEAF} ) {
      vec4 sharp = texelFetch( sharpColor, ivec2( gl_FragCoord.xy ), 0 );
      if ( sharp.a > 0.5 ) surf.color = sharp.rgb;
    }
    vec3 seenFrom = - ray.direction;`,
    name
  );
}

/** Photographs keep their own light; see docs/ray-traced-render.md. */
export function photoSurfaces(shader) {
  const name = 'photoSurfaces';
  let out = replace(
    shader,
    'void main() {',
    `${PHOTO_FUNCTIONS}\nvoid main() {`,
    name
  );
  out = replace(
    out,
    '// early out if this is a matte material',
    /* glsl */ `
    int kind = surfaceKind( material );
    if ( isPhoto( kind ) ) {
      vec4 photo = photoColor( material, surfaceHit );
      bool hidden =
        material.side != 0.0 && surfaceHit.side != material.side ||
        material.alphaTest != 0.0 && photo.a < material.alphaTest ||
        kind == ${SURFACE.MAP_LAYER} && seenMapLayer;
      if ( ! hidden ) {
        if ( state.firstRay && photoLayers == 0 && ! material.transparent ) {
          vec4 sharp = texelFetch( sharpColor, ivec2( gl_FragCoord.xy ), 0 );
          if ( sharp.a > 0.5 ) photo.rgb = sharp.rgb;
        }
        // Blended, not decided by chance: a see-through layer has no grain.
        float cover = material.transparent ? saturate( photo.a ) : 1.0;
        vec3 light = inverseToneCurve( saturate( photo.rgb ) ) * photoGain;
        if ( photoShadow > 0.0 && state.transmissiveRay ) {
          light *= photoLight(
            state,
            stepRayOrigin( ray.origin, ray.direction, surfaceHit.faceNormal, surfaceHit.dist ),
            surfaceHit.faceNormal
          );
        }
        gl_FragColor.rgb += state.throughputColor * cover * light;
        state.throughputColor *= 1.0 - cover;
        if ( kind == ${SURFACE.MAP_LAYER} ) seenMapLayer = true;
        if ( cover > 0.99 ) break;
      }
      ray.origin = stepRayOrigin( ray.origin, ray.direction, - surfaceHit.faceNormal, surfaceHit.dist );
      if ( photoLayers ++ < 24 ) i --;
      continue;
    }

    // early out if this is a matte material`,
    name
  );
  out = replace(
    out,
    'RenderState state = initRenderState();',
    `RenderState state = initRenderState();
    bool seenMapLayer = false;
    int photoLayers = 0;`,
    name
  );
  // Rays towards the light: photos already show the real world's shadows,
  // and paint lies on its road.
  out = replace(
    out,
    'int transmissiveTraversals = state.transmissiveTraversals;',
    `int transmissiveTraversals = state.transmissiveTraversals;
    int ignored = 0;
    bool towardsSun = sunShare > 0.0 && dot( ray.direction, sunDirection ) > 0.9995;`,
    name
  );
  out = replace(
    out,
    'bool isEntering = surfaceHit.side == 1.0;',
    `bool isEntering = surfaceHit.side == 1.0;
    int kind = surfaceKind( material );
    if ( ignored < 32 && ( kind == ${SURFACE.MARKING} || isPhoto( kind ) && ( throughPhotos || towardsSun ) ) ) {
      ignored ++;
      i --;
      ray.origin = stepRayOrigin( ray.origin, ray.direction, - surfaceHit.faceNormal, surfaceHit.dist );
      continue;
    }`,
    name
  );
  // The sky in view is a photo too.
  return replace(
    out,
    'return backgroundIntensity * sampleEquirectColor( backgroundMap, sampleDir );',
    'return skyGain * inverseToneCurve( sampleEquirectColor( backgroundMap, sampleDir ) );',
    name
  );
}

/**
 * Light through leaves. A leaf reflects some light and passes some on: at
 * random, treat a hit as one on the leaf's far side, seen from there.
 */
export function thinLeaves(shader) {
  const name = 'thinLeaves';
  let out = replace(
    shader,
    'scatterRec = bsdfSample( - ray.direction, surf );',
    /* glsl */ `
    vec3 seenFrom = - ray.direction;
    if ( kind == ${SURFACE.LEAF} ) {
      surf.specularIntensity *= 0.35;
      if ( rand( 17 ) < leafLight ) {
        // Light that went through a leaf comes out yellower.
        surf.color *= vec3( 1.25, 1.2, 0.55 );
        seenFrom = reflect( seenFrom, surf.normal );
        surf.normal = - surf.normal;
        surf.faceNormal = - surf.faceNormal;
        surf.clearcoatNormal = - surf.clearcoatNormal;
        surf.normalBasis = getBasisFromNormal( surf.normal );
        surf.normalInvBasis = inverse( surf.normalBasis );
        surf.clearcoatBasis = surf.normalBasis;
        surf.clearcoatInvBasis = surf.normalInvBasis;
      }
    }
    scatterRec = bsdfSample( seenFrom, surf );`,
    name
  );
  out = replace(
    out,
    'directLightContribution( - ray.direction, surf, state, hitPoint )',
    'directLightContribution( seenFrom, surf, state, hitPoint )',
    name
  );
  return out;
}

/**
 * Catalog colours are more saturated than real materials, so light reflected
 * off a lawn stains white walls green. Take some colour out of bounced light.
 */
export function calmBounceLight(shader) {
  return replace(
    shader,
    'state.throughputColor *= scatterRec.color / scatterRec.pdf;',
    `vec3 bounced = scatterRec.color / scatterRec.pdf;
    if ( surf.metalness < 0.5 && surf.transmission < 0.5 )
      bounced = mix( vec3( luminance( bounced ) ), bounced, bounceSaturation );
    state.throughputColor *= bounced;`,
    'calmBounceLight'
  );
}

/**
 * Patch a path tracing material and give it its uniforms.
 * @param {THREE.ShaderMaterial} material
 * @param {Object} light
 * @param {THREE.Texture} light.sharpColor - from guides.js
 * @param {{direction: THREE.Vector3}|null} light.sun
 * @param {number} light.sunRadius - radians
 * @param {number} light.sunShare - of the light on level ground, 0 to 1
 * @param {number} light.photoGain - radiance of a photo's white
 * @param {number} light.photoShadow - how much shadows darken photos, 0 to 1
 * @param {number} light.skyGain - radiance of the background image's white
 * @param {number} light.leafLight - share of light that passes a leaf
 * @param {number} light.bounceSaturation - 1 keeps the colour of bounce light
 */
export function patchTracer(material, { sun, ...numbers }) {
  material.fragmentShader = patchShader(material.fragmentShader);
  const values = {
    ...numbers,
    sunDirection: sun?.direction ?? new THREE.Vector3(0, 1, 0)
  };
  for (const [name, value] of Object.entries(values)) {
    material.uniforms[name] = { value };
  }
}

export function patchShader(source) {
  let shader = replace(
    source,
    '// globals',
    `${HELPERS}\n// globals`,
    'HELPERS'
  );
  for (const patch of [
    smoothSunSampling,
    photoSurfaces,
    thinLeaves,
    calmBounceLight,
    sharpTextures
  ]) {
    shader = patch(shader);
  }
  return shader;
}
