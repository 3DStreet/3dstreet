// Adapted from RealMithrandir/living-boston web/src/engine/ground.ts
// Copyright 2026 Living Boston contributors (MIT). See ../LIVING-BOSTON-LICENSE.txt.
import * as THREE from 'three';
import { COMMON_FRAG, COMMON_VERT } from './env.js';
// index order must match MAT in tools/bake/bake.py  [day colour]
export const PAL = [
  ['land', '#cdc5b3'],
  ['park', '#a3b57c'],
  ['wood', '#869b68'],
  ['grass', '#adbb85'],
  ['pitch', '#93b070'],
  ['cemetery', '#a9b68c'],
  ['golf', '#a6ba7d'],
  ['beach', '#e6d8b4'],
  ['wetland', '#a5ad84'],
  ['rock', '#b3ada2'],
  ['residential', '#c9c4ae'],
  ['commercial', '#d4cabb'],
  ['industrial', '#c9c3b8'],
  ['campus', '#d2cfb4'],
  ['railyard', '#b8b0a3'],
  ['construction', '#cdb997'],
  ['parking', '#b9b4aa'],
  ['plaza', '#d9cbb3'],
  ['aerodrome', '#b9bd96'],
  ['apron', '#bdb9b0'],
  ['pier', '#b39f84'],
  ['seawall', '#a1988a'],
  ['track', '#b56a50'],
  ['playground', '#cdb58b'],
  ['scrub', '#9ba878'],
  ['reserve', '#9fb07c'],
  ['pool', '#6fb7c4'],
  ['sidewalk', '#c3bbac'],
  ['footpath', '#d6cbb4'],
  ['service', '#a19b90'],
  ['street', '#86837f'],
  ['avenue', '#7a7774'],
  ['highway', '#6f6d6b'],
  ['runway', '#6e6f72'],
  ['taxiway', '#8a8987'],
  ['rail', '#8d8274'],
  ['breakwater', '#9c948a'],
  ['water', '#4f7f8e'],
  ['deckside', '#b2aca2'],
  ['busway', '#a0685a'],
  ['concourse', '#c8c0b0'],
  // Added by Living Okanagan (MIT), in its order.
  ['piste', '#a9b487'],
  ['orchard', '#a3b27c'],
  ['vineyard', '#b1b288'],
  ['kerbside', '#86837f'],
  ['paint', '#efece4'],
  ['trail', '#d6cbb4'],
  ['cycleway', '#d6cbb4'],
  ['infield', '#c39b72'],
  ['turf', '#6d9a5c'],
  ['shingle', '#b9b1a2'],
  ['rough', '#9aaf72'],
  ['fairway', '#89ae62'],
  ['green', '#74aa57'],
  ['tee', '#82ad60'],
  ['bunker', '#ecdfbd']
];
const col = PAL.map(([, c]) => {
  const k = new THREE.Color(c);
  return new THREE.Vector3(k.r, k.g, k.b);
});
export const MATS = Object.fromEntries(PAL.map(([n], i) => [n, i]));
const VERT =
  COMMON_VERT +
  /* glsl */ `
attribute vec4 pos4; attribute vec4 attr; varying vec3 vW; varying float vAlong; varying float vMat; varying float vW8; varying float vInfo; varying float vAcross; varying vec2 vL;
void main(){ vec4 A=floor(attr*255.+.5); vec4 w=modelMatrix*vec4(pos4.xyz,1.); vW=w.xyz; vL=pos4.xz*2047.9375; vMat=A.x; vAcross=A.y/127.5-1.; vW8=A.z*.25; vInfo=A.w; vAlong=pos4.w*8191.75; gl_Position=projectionMatrix*viewMatrix*w; }`;
const FRAG =
  COMMON_FRAG +
  /* glsl */ `
varying vec3 vW; varying float vAlong; varying float vMat; varying float vW8; varying float vInfo; varying float vAcross; varying vec2 vL;
uniform vec3 uPal[${PAL.length}]; uniform float uMode; uniform vec2 uFarO; uniform float uMaskLo,uTrafficTime;
float band(float x,float c,float w,float aa){return 1.-smoothstep(w,w+aa,abs(x-c));}
void main(){
  int m=min(int(vMat+.5),${PAL.length - 1});
  ${'' /* far tiles give way, cell by cell, to loaded near tiles */}
  REFLCLIP
  if(uMode>1.5&&farMasked(vL,uMaskLo)) discard;
  float px=max(length(dFdx(vW)),length(dFdy(vW)));
  vec3 alb=uPal[m]; vec3 N=terrainN(vW.xz,2.1); float rough=noise(vW.xz*.011)*.6+noise(vW.xz*.0017)*.4; vec3 emit=vec3(0.); float road=0.;
  bool veg=(m>=1&&m<=6)||m==8||m==18||m==24||m==25||m>=41&&m<=43||m==49||m>=51&&m<=54;
  if(m==21||m==38||m==20&&abs(normalize(cross(dFdx(vW),dFdy(vW))).y)<.4){ N=normalize(cross(dFdx(vW),dFdy(vW))); if(m==21) alb*=.82+.18*step(.12,fract(vW.y*.8)); }
  if(veg||m==10||m==13){
    float g=veg?1.:.35; float s=noise(vW.xz*.05);
    vec3 dorm=mix(vec3(.47,.45,.29),vec3(.40,.41,.27),s); alb=mix(alb,dorm,(1.-uGrass)*.5*g);
    if(m==2||m==24||m==25) alb=mix(alb,mix(vec3(.44,.25,.09),vec3(.50,.36,.12),s),uAutumn*uLeaf*.4);
    alb*=.86+.26*rough; if(m==4&&px<2.) alb*=.97+.06*step(.5,fract(dot(vW.xz,vec2(.7,.7))*.1));
  } else if(m==0||m==11||m==12||m==15||m==16) alb*=.93+.13*rough;
  if(m==20){ alb*=.9+.14*step(.5,fract(vW.x*.35+vW.z*.2))*smoothstep(1.5,.2,px); }
  if(m==7) alb*=.95+.1*rough;
  if(m>=28&&m<=34||m==39){
    road=1.; float ax=abs(vAcross), hw=vW8*.5, d=vAcross*hw, aa=px*.9; float n=floor(mod(vInfo,16.)+.5), one=step(15.5,mod(vInfo,32.));
    alb*=.94+.1*noise(vW.xz*.021);
    if(m>=30&&m<=32){
      float vis=smoothstep(1.3,.25,px), dash=step(.6,fract(vAlong/12.)); vec3 wl=vec3(.93,.91,.86), yl=vec3(.86,.66,.2);
      float lw=(hw*2.-(m==32?2.4:m==31?1.6:2.))/max(n,1.);
      if(n>1.5){ for(float k=1.;k<n;k++){ float c=-lw*n*.5+lw*k; bool ctr=one<.5&&abs(k-floor(n*.5))<.1; if(ctr) alb=mix(alb,yl,(band(d,c-.16,.05,aa)+band(d,c+.16,.05,aa))*.8*vis*step(30.5,float(m)+.6)); else alb=mix(alb,wl,band(d,c,.07,aa)*dash*.75*vis); } }
      if(m>=31) alb=mix(alb,wl,band(abs(d),hw-.55,.07,aa)*.5*vis);
    } else if(m==33){ float c=band(d,0.,.45,aa)*step(.45,fract(vAlong/60.)); alb=mix(alb,vec3(.95),max(c,band(abs(d),hw-1.2,.4,aa))*.8*smoothstep(6.,1.,px)); float el=step(.93,fract(vAlong/60.))*step(.96,ax); emit+=vec3(1.,.95,.7)*el*uLamps*6.; }
    else if(m==34){ alb=mix(alb,vec3(.8,.62,.15),band(d,0.,.18,aa)*.8*smoothstep(2.5,.5,px)); float el=step(.9,fract(vAlong/30.))*step(.93,ax); emit+=vec3(.15,.35,1.)*el*uLamps*3.; }
    if(m==39) alb=mix(vec3(.52,.36,.31),vec3(.45),.35);
  }
  if(m==35){ road=.3; float vis=smoothstep(1.4,.3,px); float tie=step(.55,fract(vAlong/1.6)); float ra=band(abs(vAcross*1.5),.72,.06,px*.6); alb=mix(mix(alb,vec3(.50,.46,.40),.5),mix(vec3(.52,.47,.41)*(.75+.35*tie),vec3(.40,.38,.37),ra),vis); }
  ${'' /* winter */}
  float plow=road>.5?mix(.55,.12,smoothstep(28.5,31.5,float(m))):1.; float sn=uSnow*plow*smoothstep(.2,.75,N.y)*(.72+.28*smoothstep(.2,.7,rough)); if(m==26||m==37) sn*=.15;
  alb=mix(alb,vec3(.86,.88,.92),clamp(sn,0.,1.)); alb*=1.-.34*uWet*(1.-sn)*(road>.5||!veg?1.:.45);
  vec3 c=lit(alb,N,vW,1.);
  if(uWet>.02&&!veg&&sn<.5){ vec3 V=normalize(cameraPosition-vW); vec3 R=reflect(-V,normalize(N+vec3(noise(vW.xz*.09)-.5,0.,noise(vW.zx*.09+.4)-.5)*.05)); float fr=.03+.6*pow(1.-max(V.y,0.),5.); c+=sky(R)*fr*uWet*(road>.5?1.:.35); }
  ${'' /* street lamps */}
  if(road>.5&&m!=33&&m!=34&&uLamps>.01){
    float sp=m==32?46.:m==31?36.:44.; float a=fract(vAlong/sp)-.5; float sd=m==32?vAcross*.4:vAcross*vW8*.5; float q=exp(-(a*a*sp*sp+sd*sd)/(m==32?260.:120.));
    ${'' /* arterials carry the light; side streets are dim; paths in parks are dark */}
    float far=smoothstep(1.,6.,px), lum=mix(q,.24,far), k=m==28?0.:m==29?.13:m==30?.56:m==31?.98:m==39?.6:1.;
    vec3 lc=m==32?vec3(1.,.70,.40):mix(vec3(1.,.62,.30),vec3(1.,.83,.60),smoothstep(.35,.65,noise(vW.xz*.0006+.37)));
    emit+=lc*lum*k*uLamps*.8*(alb+.12);
  } else if(uLamps>.01&&(m==27||m==16||m==17||m==19||m==20||m==11)) emit+=vec3(1.,.75,.5)*alb*uLamps*(m==19?.22:m==27?.09:.045);
  ${'' /* representative traffic: simulated, density follows observed/typical conditions */}
  if(uTrafficOn>.5&&m>=30&&m<=32&&vInfo<250.){
    float n=max(1.,floor(mod(vInfo,16.)+.5)), one=step(15.5,mod(vInfo,32.)), hw=vW8*.5, lw=(hw*2.-(m==32?2.4:m==31?1.6:2.))/n, d=vAcross*hw+lw*n*.5, ln=floor(d/lw);
    if(ln>=0.&&ln<n){
      float dir=one>.5?1.:(ln>=n*.5?1.:-1.); float spd=(m==32?24.:m==31?10.:7.5)*(.9+.2*h11(ln+3.)); float gap=m==32?42.:m==31?38.:74.;
      float s=dir*vAlong-uTrafficTime*spd; float cell=floor(s/gap); float r=h21(vec2(cell+ln*17.,floor(vInfo)+7.)); float den=uTraffic*(m==32?.95:m==31?.7:.42);
      if(r<den){
        float o=fract(s/gap)*gap-gap*.5+(h11(cell*3.7+ln)-.5)*gap*.4, x=d-(ln+.5)*lw, big=step(.93,h11(cell+9.)); float L=2.2+big*2.4, W=.92+big*.25;
        float vis=smoothstep(2.6,.9,px); float body=(1.-smoothstep(L-.1,L+px*.6,abs(o)))*(1.-smoothstep(W-.1,W+px*.6,abs(x)));
        float sh=(1.-smoothstep(L,L+.6+px,abs(o+.3)))*(1.-smoothstep(W,W+.6+px,abs(x-.3))); c*=1.-sh*.4*vis;
        vec3 cc=h11(cell*7.3)<.24?vec3(.82):h11(cell*5.1)<.35?vec3(.12,.13,.15):h11(cell*2.9)<.4?vec3(.42,.44,.47):mix(vec3(.36,.07,.06),vec3(.10,.17,.32),step(.5,h11(cell*1.7)));
        float cab=(1.-smoothstep(1.1,1.2,abs(o+.2)))*(1.-smoothstep(.7,.8,abs(x))); cc=mix(cc,vec3(.05,.06,.08),cab*.55); c=mix(c,lit(cc,vec3(0.,1.,0.),vW,1.),body*vis);
        ${'' /* head and tail lamps */}
        float hl=exp(-pow(max(0.,o-L)/7.,2.)-x*x*.5)*step(L-.3,o); float tl=exp(-pow((o+L)/1.1,2.)-x*x*.9); float gl=max(uLamps,uWet*.35); float k=mix(1.,2.1,smoothstep(1.,5.,px));
        emit+=(vec3(1.,.92,.76)*hl*.8+vec3(1.,.06,.03)*tl*.9)*gl*k;
      }
    }
  }
  c+=emit;
  if(uXray>.01){ float g=max(0.,1.-abs(fract(vW.x/200.)-.5)*200./max(px*1.2,.6))*0.; c=mix(c,c*.32+vec3(.012,.018,.026),uXray); }
  gl_FragColor=vec4(fog(c,vW,cameraPosition),1.);
}`;
export function groundMaterial(mode) {
  const far = mode.startsWith('far');
  const ov = mode === 'overlay' || mode === 'faroverlay';
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uPal: { value: col },
      uMode: { value: far ? 2 : 0 },
      uMaskLo: { value: 0 },
      uFarO: { value: new THREE.Vector2() }
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    side:
      mode === 'structure' || mode === 'base' || mode === 'far'
        ? THREE.DoubleSide
        : THREE.FrontSide
  });
  if (ov) {
    m.depthWrite = false;
    m.polygonOffset = true;
    m.polygonOffsetFactor = -1.5;
    m.polygonOffsetUnits = -6;
  } else if (mode === 'structure') {
    m.polygonOffset = true;
    m.polygonOffsetFactor = -1;
    m.polygonOffsetUnits = -1600;
  } else {
    m.polygonOffset = true;
    m.polygonOffsetFactor = 1;
    m.polygonOffsetUnits = 4;
  }
  return m;
}
