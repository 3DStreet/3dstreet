// Daylight AgX from Living Boston post.ts (MIT, see ../LIVING-BOSTON-LICENSE.txt).
export const grade = `    vec3 agx(vec3 v){
      const mat3 M=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
      const mat3 I=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
      v=M*v; v=clamp((log2(max(v,1e-10))+12.47393)/16.5,0.,1.); vec3 x2=v*v,x4=x2*x2; v=15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232;
      // look: a firmer toe by day for clarity, a gentler one at night so the dark keeps its colour
      float l=dot(v,vec3(.2126,.7152,.0722)); v=pow(max(v,0.),vec3(1.44)); v=l+(v-l)*1.34; return I*clamp(v,0.,1.); }
`;
