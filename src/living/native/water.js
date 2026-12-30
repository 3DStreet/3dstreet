// Adapted from RealMithrandir/living-boston web/src/engine/water.ts
// Copyright 2026 Living Boston contributors (MIT). See ../LIVING-BOSTON-LICENSE.txt.
import * as THREE from 'three';
import { COMMON_FRAG, COMMON_VERT } from './env.js';
const FRAG =
  COMMON_FRAG +
  /* glsl */ `
varying vec3 vW; varying vec2 vL;
uniform float uMode,uMaskLo,uInland; uniform sampler2D uShore,uReflTex; uniform vec4 uShoreBox; uniform vec2 uRes;

// Surface slope from three drifting octaves of the shared noise.
vec2 slope(vec2 p,float t){
  const float e=1./256.; vec2 w=uWind, s=vec2(0.);
  vec2 a=p*.011+w*t*1.1;        float a0=noise(a); s+=vec2(noise(a+vec2(e,0.))-a0,noise(a+vec2(0.,e))-a0)*.9;
  vec2 b=p*.027-w.yx*t*.7+.37;  float b0=noise(b); s+=vec2(noise(b+vec2(e,0.))-b0,noise(b+vec2(0.,e))-b0)*.6;
  vec2 c=p*.0041+w*t*.5;        float c0=noise(c); s+=vec2(noise(c+vec2(e,0.))-c0,noise(c+vec2(0.,e))-c0)*1.4;
  return s*2.;
}
void main(){
  if(uMode>1.5&&farMasked(vL,uMaskLo)) discard;
  vec3 V=normalize(cameraPosition-vW); float dist=distance(cameraPosition,vW), px=max(length(dFdx(vW)),length(dFdy(vW)));
  float calm=uInland>.5?.55:1., chop=mix(.5,1.7,uWave)*calm, fade=1./(1.+px*.09);
  vec2 sl=slope(vW.xz,uTime*.012)*chop*(.25+.75*fade)*1.7; vec3 N=normalize(vec3(-sl.x,1.,-sl.y));
  float sd=uInland>.5?.12:texture(uShore,(vW.xz-uShoreBox.xy)/uShoreBox.zw).r;

  // body: green-grey in the shallows, deepening to a cold Atlantic blue
  vec3 wc=mix(vec3(.100,.200,.205),vec3(.040,.118,.150),smoothstep(0.,.13,sd)); wc=mix(wc,vec3(.020,.066,.104),smoothstep(.2,1.,sd));
  wc*=.94+.12*noise(vW.xz*.0006+uCloudOff*.3);
  float sh=shadowAt(vW,vec3(0.,1.,0.)); sh=mix(1.,sh,clamp(dot(uSunCol,vec3(.333))*.75-.1,0.,1.))*cloudShadow(vW); /* tower shadows leave the water as the sun does */
  vec3 c=wc*(uSunCol*(.22+.5*max(uSunDir.y,0.))*(.35+.65*sh)+uSkyCol*1.05);

  // sky, then the city itself: the scene mirrored about the waterline, broken by the waves and drawn out toward the viewer
  float fr=.02+.98*pow(1.-max(dot(N,V),0.),5.); vec3 R=reflect(-V,N); R.y=abs(R.y);
  vec3 env=sky(R)*(.8+.2*sh); float k=clamp(fr*1.25+.06,0.,1.);
  float rk=uReflOn*(1.-smoothstep(2.5,5.,abs(vW.y-uTide))); vec3 tail=vec3(0.);
  if(rk>.01){
    vec2 q=gl_FragCoord.xy/uRes; q.y=1.-q.y; float amp=(.010+.022*uWave)*calm/(1.+dist*.00022); vec2 d0=sl*amp*7.; vec4 acc=vec4(0.);
    for(int i=0;i<3;i++){ float t=float(i)*.5-.5; acc+=texture(uReflTex,q+d0*(1.+t*.8)+vec2(0.,t*amp*(1.2+abs(sl.y)*14.))); }
    acc/=3.; float w=acc.a*rk; env=mix(env,acc.rgb,w); k=mix(k,clamp(fr*1.6+.16+.14*uLamps,0.,1.),w);
    // Waves tilt toward the viewer and catch lights from far up the shore: each lamp and window becomes a broken column across the water.
    // Only true light sources carry; sunlit walls do not.
    float thr=.2+1.9*dot(uSunCol,vec3(.333)), len=(.09+.15*uWave)*calm*(1.-.55*smoothstep(.45,.95,V.y)), tw=0.;
    for(int i=1;i<=7;i++){ float f=float(i)/7., wt=exp(-f*2.4); vec4 s=texture(uReflTex,q+d0*(1.+f*2.)+vec2(sl.x*amp*9.*f,-f*f*len)); tail+=max(s.rgb-thr,0.)*s.a*wt; tw+=wt; }
    tail*=rk/tw*(.3+1.5*smoothstep(.34,.72,noise(vW.xz*.05+uWind*uTime*.02)+sl.y*3.));
  }
  c=mix(c,env,k)+tail*1.9;

  // sun: a broad glint and a field of sparkle; moon: a soft path
  vec3 Hv=normalize(V+uSunDir); float nh=max(dot(N,Hv),0.), day=smoothstep(-.02,.1,uSunDir.y)*(1.-uCloud*.8)*sh;
  float spark=smoothstep(.56,.9,noise(vW.xz*.23+uWind*uTime*.045))*fade;
  c+=uSunCol*(pow(nh,mix(90.,420.,fade))*.5+pow(nh,700.)*spark*5.)*day;
  c+=vec3(.5,.6,.85)*uMoon*pow(max(dot(N,normalize(V+uMoonDir)),0.),160.)*.4;

  if(uInland<.5){
    float foam=smoothstep(.035,0.,sd)*smoothstep(.42,.75,noise(vW.xz*.02+vec2(uTime*.01,sin(uTime*.4)*.02)))*smoothstep(14.,2.,px);
    float cap=smoothstep(.80-uWave*.16,.94-uWave*.1,noise(vW.xz*.016+uWind*uTime*.006)*.6+noise(vW.xz*.06-uWind*uTime*.02)*.4)*smoothstep(8.,1.,px)*uWave;
    c+=(vec3(.8)*foam*.22+vec3(.75)*cap)*(uSunCol*.19+uSkyCol*.6);
  }
  if(uXray>.01) c=mix(c,c*.3+vec3(.008,.016,.026),uXray);
  gl_FragColor=vec4(fog(c,vW,cameraPosition),1.);
}`;
const VERT =
  COMMON_VERT +
  'attribute vec4 pos4; varying vec3 vW; varying vec2 vL; void main(){ vec4 w=modelMatrix*vec4(pos4.xyz,1.); vW=w.xyz; vL=pos4.xz*2047.9375; gl_Position=projectionMatrix*viewMatrix*w; }';
export const shore = {
  uShore: { value: null },
  uShoreBox: { value: new THREE.Vector4(0, 0, 1, 1) }
};
export function waterMaterial(kind) {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      ...shore,
      uInland: { value: kind === 'sea' ? 0 : 1 },
      uMode: { value: kind === 'far' ? 2 : 0 },
      uMaskLo: { value: 0 }
    },
    vertexShader: VERT,
    fragmentShader: FRAG
  });
  if (kind === 'sea') {
    m.polygonOffset = true;
    m.polygonOffsetFactor = 2.5;
    m.polygonOffsetUnits = 16;
  } else m.side = THREE.DoubleSide;
  return m;
}
