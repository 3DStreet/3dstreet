import * as THREE from 'three';

/**
 * Turns the accumulated HDR image into the picture: firefly removal, noise
 * filter, exposure, film-like tone curve and grade. The filter compares
 * tone-mapped values, so it is as gentle in shadows as in sunlight.
 */
export function createFinishMaterial() {
  return new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      map: { value: null },
      exposure: { value: 1 },
      noise: { value: 0 },
      contrast: { value: 0 },
      saturation: { value: 1 },
      vignette: { value: 0 },
      toneMappingExposure: { value: 1 }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4( position.xy, 0.0, 1.0 );
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      uniform float exposure;
      uniform float noise;
      uniform float contrast;
      uniform float saturation;
      uniform float vignette;
      varying vec2 vUv;

      #include <tonemapping_pars_fragment>

      ivec2 size;

      vec3 hdr( ivec2 p ) {
        vec3 c = texelFetch( map, clamp( p, ivec2( 0 ), size - 1 ), 0 ).rgb;
        return any( isnan( c ) ) || any( isinf( c ) )
          ? vec3( 0.0 ) : max( c, 0.0 ) * exposure;
      }

      // Limit a pixel to its second-brightest neighbour: a lone bright path
      // is noise, a highlight has company.
      vec3 despeckled( ivec2 p ) {
        vec3 c = hdr( p );
        float first = 0.0;
        float second = 0.0;
        for ( int y = -1; y <= 1; y ++ ) {
          for ( int x = -1; x <= 1; x ++ ) {
            if ( x == 0 && y == 0 ) continue;
            float l = luminance( hdr( p + ivec2( x, y ) ) );
            if ( l > first ) { second = first; first = l; }
            else second = max( second, l );
          }
        }
        return c * min( 1.0, ( second * 1.25 + 0.01 ) / max( luminance( c ), 1e-5 ) );
      }

      vec3 compress( vec3 c ) { return sqrt( c / ( 1.0 + c ) ); }
      vec3 expand( vec3 c ) { c = min( c * c, 0.9999 ); return c / ( 1.0 - c ); }

      vec3 filtered( ivec2 p ) {
        vec3 center = compress( despeckled( p ) );
        if ( noise <= 0.0 ) return expand( center );
        // Compare small averages, not single noisy pixels.
        vec3 key = vec3( 0.0 );
        for ( int y = -1; y <= 1; y ++ )
          for ( int x = -1; x <= 1; x ++ )
            key += compress( hdr( p + ivec2( x, y ) ) );
        key = mix( center, key / 9.0, 0.5 );
        vec3 sum = center;
        float total = 1.0;
        for ( int y = -3; y <= 3; y ++ ) {
          for ( int x = -3; x <= 3; x ++ ) {
            if ( x == 0 && y == 0 ) continue;
            vec3 c = compress( hdr( p + ivec2( x, y ) ) );
            vec3 d = ( c - key ) / noise;
            float w = exp( - dot( d, d ) - float( x * x + y * y ) / 8.0 );
            sum += c * w;
            total += w;
          }
        }
        return expand( sum / total );
      }

      void main() {
        size = textureSize( map, 0 );
        vec3 c = filtered( ivec2( vUv * vec2( size ) ) );
        vec2 fromCenter = vUv - 0.5;
        c *= 1.0 - vignette * smoothstep( 0.1, 0.5, dot( fromCenter, fromCenter ) );
        c = AgXToneMapping( c );
        c = sRGBTransferOETF( vec4( saturate( c ), 1.0 ) ).rgb;
        c = mix( c, c * c * ( 3.0 - 2.0 * c ), contrast );
        c = mix( vec3( luminance( c ) ), c, saturation );
        gl_FragColor = vec4( saturate( c ), 1.0 );
      }
    `
  });
}
