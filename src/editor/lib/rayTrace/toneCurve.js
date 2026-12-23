/**
 * The tone curve of a ray traced render, and its inverse.
 *
 * Colours are left alone up to CURVE_START and roll off smoothly to white
 * above it. Unlike film emulations (AgX, ACES) this keeps catalog colours the
 * colours people picked, and it can be undone exactly: a photograph is given
 * the light that makes it come out of the curve as the photograph it was.
 */
export const CURVE_START = 0.62;

export const toneCurveGLSL = /* glsl */ `
  #define CURVE_START ${CURVE_START.toFixed(3)}
  #define CURVE_SPAN ( 1.0 - CURVE_START )

  float brightest( vec3 c ) { return max( c.r, max( c.g, c.b ) ); }

  vec3 toneCurve( vec3 c ) {
    float peak = brightest( c );
    if ( peak <= CURVE_START ) return c;
    float shown = 1.0 - CURVE_SPAN * CURVE_SPAN / ( peak + CURVE_SPAN - CURVE_START );
    c *= shown / peak;
    // Very bright colours fade to white, as on film and in the eye.
    float fade = 1.0 - 1.0 / ( 0.08 * ( peak - shown ) + 1.0 );
    return mix( c, vec3( shown ), fade );
  }

  // Undoes toneCurve. Just short of white, which would take endless light and
  // eat into everything it borders.
  vec3 inverseToneCurve( vec3 c ) {
    float shown = min( brightest( c ), 0.93 );
    if ( shown <= CURVE_START ) return c;
    float peak = CURVE_SPAN * CURVE_SPAN / ( 1.0 - shown ) - CURVE_SPAN + CURVE_START;
    return c * peak / shown;
  }
`;

/** toneCurve for a gray value, for tests and exposure. */
export function toneCurve(value) {
  const span = 1 - CURVE_START;
  if (value <= CURVE_START) return value;
  return 1 - (span * span) / (value + span - CURVE_START);
}
