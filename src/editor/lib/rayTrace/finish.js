/**
 * Turns the path tracer's noisy HDR image into the picture.
 *
 * The filter works on the light, not on the colours: the surfaces' own colours
 * (guides.js) are divided out first and put back last, so textures stay sharp
 * however hard the light is smoothed. What is averaged is limited to the same
 * surface (direction, distance) and to light of about the same strength.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { toneCurveGLSL } from './toneCurve.js';

// Each pass reaches twice as far as the one before.
const PASSES = 5;

const vertexShader =
  'void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

const common = /* glsl */ `
  uniform sampler2D map;
  uniform sampler2D guideColor;
  uniform sampler2D guideShape;
  ivec2 size;
  ivec2 inside( ivec2 p ) { return clamp( p, ivec2( 0 ), size - 1 ); }
  // Every surface also reflects some 4% of any colour. Leaving that out would
  // read as purple light on a green lane, and stain the white paint next to it.
  vec3 ownColor( ivec2 p ) { return texelFetch( guideColor, inside( p ), 0 ).rgb * 0.96 + 0.04; }
`;

// Light alone, without lone bright pixels.
const splitShader = /* glsl */ `
  ${common}
  uniform float exposure;

  vec3 lightAt( ivec2 p ) {
    p = inside( p );
    vec3 c = texelFetch( map, p, 0 ).rgb;
    if ( any( isnan( c ) ) || any( isinf( c ) ) ) c = vec3( 0.0 );
    return max( c, 0.0 ) * exposure / ownColor( p );
  }

  // On the edge between two colours, how much of each the few samples of a
  // pixel saw is down to chance, and dividing by the right mix leaves an error
  // the larger the more the colours differ.
  float colorContrast( ivec2 p ) {
    vec3 here = ownColor( p );
    float most = 0.0;
    for ( int i = 0; i < 4; i ++ ) {
      ivec2 offset = i < 2 ? ivec2( i * 2 - 1, 0 ) : ivec2( 0, i * 2 - 5 );
      most = max( most, distance( ownColor( p + offset ), here ) / luminance( here ) );
      // An outline counts as well: the light on both sides has nothing in common.
      most = max( most, 2.0 * ( 1.0 - length( texelFetch( guideShape, inside( p ), 0 ).xyz ) ) );
    }
    return min( most, 4.0 );
  }

  // Limit a pixel to its second-brightest neighbour: a lone bright path is
  // noise, a highlight has company.
  void main() {
    size = textureSize( map, 0 );
    ivec2 p = ivec2( gl_FragCoord.xy );
    vec3 c = lightAt( p );
    float first = 0.0;
    float second = 0.0;
    for ( int y = -1; y <= 1; y ++ ) {
      for ( int x = -1; x <= 1; x ++ ) {
        if ( x == 0 && y == 0 ) continue;
        float l = luminance( lightAt( p + ivec2( x, y ) ) );
        if ( l > first ) { second = first; first = l; }
        else second = max( second, l );
      }
    }
    c *= min( 1.0, ( second * 1.25 + 0.01 ) / max( luminance( c ), 1e-5 ) );
    gl_FragColor = vec4( min( c, 1000.0 ), colorContrast( p ) );
  }
`;

const smoothShader = /* glsl */ `
  ${common}
  uniform int reach;
  uniform float noise;

  vec3 compress( vec3 c ) { return sqrt( c / ( 1.0 + c ) ); }
  vec3 expand( vec3 c ) { c = min( c * c, 0.9995 ); return c / ( 1.0 - c ); }
  vec3 lightAt( ivec2 p ) { return compress( texelFetch( map, inside( p ), 0 ).rgb ); }
  vec4 shapeAt( ivec2 p ) { return texelFetch( guideShape, inside( p ), 0 ); }
  float gentler( float a, float b ) { return abs( a ) < abs( b ) ? a : b; }

  void main() {
    size = textureSize( map, 0 );
    ivec2 p = ivec2( gl_FragCoord.xy );
    vec3 center = lightAt( p );
    vec4 shape = shapeAt( p );
    gl_FragColor = texelFetch( map, p, 0 );
    float contrast = gl_FragColor.a;
    // The sky has no noise.
    if ( dot( shape.xyz, shape.xyz ) < 0.01 ) return;

    // How fast the distance changes across the surface.
    vec2 slope = vec2(
      gentler( shapeAt( p + ivec2( 1, 0 ) ).w - shape.w, shape.w - shapeAt( p - ivec2( 1, 0 ) ).w ),
      gentler( shapeAt( p + ivec2( 0, 1 ) ).w - shape.w, shape.w - shapeAt( p - ivec2( 0, 1 ) ).w )
    );
    // Compare small averages, not single noisy pixels.
    vec3 key = vec3( 0.0 );
    for ( int y = -1; y <= 1; y ++ )
      for ( int x = -1; x <= 1; x ++ )
        key += lightAt( p + ivec2( x, y ) );
    key = mix( center, key / 9.0, 0.6 );

    vec3 own = ownColor( p );
    vec3 sum = vec3( 0.0 );
    float total = 0.0;
    for ( int y = -2; y <= 2; y ++ ) {
      for ( int x = -2; x <= 2; x ++ ) {
        ivec2 offset = ivec2( x, y ) * reach;
        vec4 light = texelFetch( map, inside( p + offset ), 0 );
        vec3 c = compress( light.rgb );
        vec4 there = shapeAt( p + offset );
        float expected = shape.w + dot( slope, vec2( offset ) );
        float apart = abs( there.w - expected ) / ( 0.01 + 0.5 * length( slope * vec2( offset ) ) );
        float sameWay = saturate( dot( normalize( shape.xyz ), there.xyz ) );
        // Glossy light is not divided out exactly, so keep paint and road apart.
        vec3 other = ( ownColor( p + offset ) - own ) / ( 0.03 + 0.4 * luminance( own ) );
        vec3 d = ( c - key ) / ( noise * ( 1.0 + 2.0 * contrast ) );
        float w = exp( - dot( d, d ) - dot( other, other ) - apart - float( x * x + y * y ) / 4.0 )
          * pow( sameWay, 24.0 );
        if ( x == 0 && y == 0 ) w = 1.0;
        w /= 1.0 + 4.0 * light.a * light.a;
        sum += c * w;
        total += w;
      }
    }
    gl_FragColor = vec4( expand( sum / total ), contrast * 0.5 );
  }
`;

const gradeShader = /* glsl */ `
  ${common}
  uniform float contrast;
  uniform float saturation;
  uniform float vignette;
  ${toneCurveGLSL}

  // What noise is left sits on outlines, as dots darker or brighter than
  // anything around them. Keep the light within that of the neighbours, bar
  // the most extreme one. Fine detail is in the colours, so it is not at risk.
  vec3 withoutDots( ivec2 p ) {
    vec3 low = vec3( 1e4 );
    vec3 low2 = low;
    vec3 high = vec3( 0.0 );
    vec3 high2 = high;
    for ( int y = -1; y <= 1; y ++ ) {
      for ( int x = -1; x <= 1; x ++ ) {
        if ( x == 0 && y == 0 ) continue;
        vec3 c = texelFetch( map, inside( p + ivec2( x, y ) ), 0 ).rgb;
        low2 = min( low2, max( low, c ) );
        low = min( low, c );
        high2 = max( high2, min( high, c ) );
        high = max( high, c );
      }
    }
    return clamp( texelFetch( map, p, 0 ).rgb, low2, high2 );
  }

  void main() {
    size = textureSize( map, 0 );
    ivec2 p = ivec2( gl_FragCoord.xy );
    vec3 c = withoutDots( p ) * ownColor( p );
    vec2 fromCenter = gl_FragCoord.xy / vec2( size ) - 0.5;
    c *= 1.0 - vignette * smoothstep( 0.1, 0.5, dot( fromCenter, fromCenter ) );
    c = toneCurve( c );
    c = sRGBTransferOETF( vec4( saturate( c ), 1.0 ) ).rgb;
    c = mix( c, c * c * ( 3.0 - 2.0 * c ), contrast );
    c = mix( vec3( luminance( c ) ), c, saturation );
    gl_FragColor = vec4( saturate( c ), 1.0 );
  }
`;

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {{color: THREE.Texture, shape: THREE.Texture}} guides
 * @param {Object} look - see look.js
 * @param {number} exposure
 */
export function createFinish(renderer, guides, look, exposure, width, height) {
  const uniforms = {
    map: { value: null },
    guideColor: { value: guides.color },
    guideShape: { value: guides.shape },
    exposure: { value: exposure },
    reach: { value: 1 },
    noise: { value: 1 },
    contrast: { value: look.contrast },
    saturation: { value: look.saturation },
    vignette: { value: look.vignette }
  };
  const stage = (fragmentShader) =>
    new FullScreenQuad(
      new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.NoBlending,
        uniforms,
        vertexShader,
        fragmentShader: `#include <common>\n${fragmentShader}`
      })
    );
  const split = stage(splitShader);
  const smooth = stage(smoothShader);
  const grade = stage(gradeShader);
  let [from, to] = [0, 1].map(
    () =>
      new THREE.WebGLRenderTarget(width, height, {
        type: THREE.HalfFloatType,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        depthBuffer: false
      })
  );
  const draw = (quad, texture, target) => {
    uniforms.map.value = texture;
    renderer.setRenderTarget(target);
    quad.render(renderer);
  };

  return {
    /** Draw `texture`, the average of `samples` samples, to the canvas. */
    show(texture, samples) {
      draw(split, texture, from);
      const noise = look.denoise / Math.sqrt(Math.max(1, samples));
      const passes = noise > 0 ? PASSES : 0;
      for (let pass = 0; pass < passes; pass++) {
        uniforms.reach.value = 2 ** pass;
        // What is left after each pass is less noisy.
        uniforms.noise.value = noise * 0.7 ** pass;
        draw(smooth, from.texture, to);
        [from, to] = [to, from];
      }
      draw(grade, from.texture, null);
    },
    dispose() {
      from.dispose();
      to.dispose();
      for (const quad of [split, smooth, grade]) {
        quad.material.dispose();
        quad.dispose();
      }
    }
  };
}
