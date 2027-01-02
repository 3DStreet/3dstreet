// Daylight AgX from Living Boston post.ts (MIT, see ../LIVING-BOSTON-LICENSE.txt).
export const grade = `    vec3 agx(vec3 v,float night){
      const mat3 M=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
      const mat3 I=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
      v=M*v; v=clamp((log2(max(v,1e-10))+12.47393)/16.5,0.,1.); vec3 x2=v*v,x4=x2*x2; v=15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232;
      // look: a firmer toe by day for clarity, a gentler one at night so the dark keeps its colour
      float l=dot(v,vec3(.2126,.7152,.0722)); v=pow(max(v,0.),vec3(mix(1.44,1.27,night))); v=l+(v-l)*mix(1.34,1.42,night); return I*clamp(v,0.,1.); }
`;

// Adapted from Living Boston post.ts. The city writes its own depth in the
// shared framebuffer. Only map fragments sample the private blur pyramid.
export const lens = /* glsl */ `
// The native contrast-adaptive filter as a per-pixel correction. Applying
// only the difference preserves the actual geometry and coverage of each
// fragment when an authored object overlaps the city.
uniform sampler2D uCityGrade;
uniform float uCitySharpen;
vec3 cityContrast(vec2 uv) {
  vec2 px = 1. / vec2(textureSize(uCityGrade, 0));
  vec3 c = texture2D(uCityGrade, uv).rgb;
  vec3 n = texture2D(uCityGrade, uv + vec2(0., px.y)).rgb;
  vec3 s = texture2D(uCityGrade, uv - vec2(0., px.y)).rgb;
  vec3 e = texture2D(uCityGrade, uv + vec2(px.x, 0.)).rgb;
  vec3 w = texture2D(uCityGrade, uv - vec2(px.x, 0.)).rgb;
  vec3 mn = min(c, min(min(n, s), min(e, w)));
  vec3 mx = max(c, max(max(n, s), max(e, w)));
  vec3 k = -sqrt(clamp(min(mn, 1. - mx) / max(mx, vec3(1e-4)), 0., 1.)) / 6.8;
  return (n + s + e + w - 4. * c) * k / (1. + 4. * k);
}
uniform sampler2D uCityBlur;
uniform vec2 uCityOptics;
uniform float uBlurPass;
// Reconstruct the native 1-2-1 tent from four bilinear taps. Limit the
// influence of bright windows as in post.ts, without another render target.
vec4 citySoftFocus(vec2 uv) {
  vec2 d = .5 / vec2(textureSize(uCityBlur, 0));
  vec4 sum = vec4(0.);
  float weight = 0.;
  for (int i = -1; i <= 1; i += 2) {
    for (int j = -1; j <= 1; j += 2) {
      vec4 sampleColor = textureLod(uCityBlur, uv + d * vec2(i, j), 0.);
      float k = 1. / (1. + dot(sampleColor.rgb, vec3(.3)));
      sum += sampleColor * k;
      weight += k;
    }
  }
  return sum / weight;
}
vec3 cityOptics(vec3 color, vec2 uv, float focus, float night) {
  vec2 p = uv - .5;
  if (uCityOptics.x > .5) {
    float z = 1. / gl_FragCoord.w;
    float df = .8 * smoothstep(.22, .74, abs(z - focus) / focus * 1.6 + abs(p.y) * .3 - .10);
    if (df > .01) {
      vec4 m1 = citySoftFocus(uv);
      color = mix(color, m1.rgb, smoothstep(0., .55, df) * min(m1.a, 1.));
      if (df > .55) {
        vec4 m2 = textureLod(uCityBlur, uv, 1.45);
        color = mix(color, m2.rgb, smoothstep(.55, 1.2, df) * min(m2.a, 1.));
      }
    }
  }
  if (uCityOptics.y > .5) {
    vec3 glow = vec3(0.);
    for (int i = 0; i < 6; i++) {
      glow += textureLod(uCityBlur, uv, float(i) + .45).rgb;
    }
    color += glow * (.012 + .03 * night);
  }
  if (uCityOptics.x > .5) {
    p.x *= .9;
    color *= 1. - dot(p, p) * .36;
  }
  return color;
}`;
