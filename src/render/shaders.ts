// Eén lichtmodel voor alles: vooraf berekend licht (lichtkaart of peilpunten) + richting + weerspiegeling + enkele echte lampen
export const COMMON = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2DArray; precision highp samplerCube;
#define NL 4
uniform samplerCube tEnv; uniform vec4 uLP[NL]; uniform vec3 uLC[NL]; uniform vec3 uFogA, uFogB; uniform vec4 uFogD; uniform float uExp;
vec3 fog(vec3 c, vec3 p){ vec3 d=p-cameraPosition; float l=length(d); float f=1.-exp(-l*uFogD.w); float w=pow(max(dot(d/l,uFogD.xyz),0.),3.)*smoothstep(-26.,30.,dot(p,uFogD.xyz)); return mix(c, mix(uFogA,uFogB,w), f); }
vec3 lamps(vec3 p, vec3 n){ vec3 s=vec3(0.); for(int i=0;i<NL;i++){ vec4 q=uLP[i]; if(q.y<-90.) break; vec3 d=q.xyz-p; float r=dot(d,d)*q.w; if(r<1.){ float a=1.-r; s+=uLC[i]*a*a*(.25+.75*max(dot(n,normalize(d)),0.))/(.12+r*6.); } } return s; }
float ggx(float nh, float r){ float a=r*r; a*=a; float d=nh*nh*(a-1.)+1.; return a/(3.14*d*d+1e-4); }
// kapotte lampen: groepen 1 t/m 3 vallen af en toe kort uit
float flick(float t, float g){ if(g<.5) return 1.; float w=fract(sin(floor(t*.8+g*3.7)*78.233)*4375.85), s=fract(sin(floor(t*13.)*12.9898+g)*43758.55); return w>.52?.18+.82*step(.42,s):.93+.07*s; }
// kaal: albedo, metaal, ruwheid, E = invallend licht, Ld = hoofdrichting, dk = sterkte van die richting
vec3 shade(vec3 al, float me, float ro, vec3 n, vec3 v, vec3 E, vec3 Ld, float dk, float eo){
  vec3 f0=mix(vec3(.04),al,me); float nv=clamp(dot(n,v),.02,1.); vec3 F=f0+(max(vec3(1.-ro),f0)-f0)*pow(1.-nv,5.)*.3;
  vec3 r=reflect(-v,n); vec3 en=textureLod(tEnv,r,ro*5.5).rgb*eo; vec3 h=normalize(Ld+v); float sp=min(ggx(max(dot(n,h),0.),max(ro,.18)),14.)*.22*dk*max(dot(n,Ld),0.);
  return al*(1.-me)*E + F*(en+E*sp*2.2);
}
`
export const WORLD_VS = /* glsl */ `
in vec2 uv1; in vec4 aEm; in float aLay; out vec2 vT, vL; out vec3 vN, vP; flat out float vLay; out vec4 vE;
void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=mat3(modelMatrix)*normal; vT=(uv-.5)*40.; vL=uv1; vLay=aLay; vE=aEm; gl_Position=projectionMatrix*viewMatrix*w; }`
export const WORLD_FS =
  COMMON +
  /* glsl */ `
uniform sampler2DArray tA, tB; uniform sampler2D tL, tD, tN; uniform vec4 uCap[6]; uniform float uT; uniform vec3 uAmb[6];
in vec2 vT, vL; in vec3 vN, vP; flat in float vLay; in vec4 vE; out vec4 o;
void main(){
  vec3 N=normalize(vN), aN=abs(N), T, B; if(aN.x>aN.y&&aN.x>aN.z){T=vec3(0.,0.,-1.);B=vec3(0.,1.,0.);} else if(aN.z>=aN.y){T=vec3(1.,0.,0.);B=vec3(0.,1.,0.);} else {T=vec3(1.,0.,0.);B=vec3(0.,0.,-1.);}
  vec3 al=texture(tA,vec3(vT,vLay)).rgb; vec4 b=texture(tB,vec3(vT,vLay));
  // grove vlekken breken de herhaling van de tegels
  // vuil, roeststrepen en olie over de naden heen, los van de tegels
  float me=b.w, rr=b.z;
#ifdef DYN
  vec2 g2=vT*3.; float hy=3.;
#else
  vec2 g2=aN.y>.6?vP.xz:vec2(dot(vP,T),vP.y); float hy=vP.y<4.6?vP.y:vP.y<9.3?vP.y-5.:vP.y-9.5;
#endif
  vec2 nn=texture(tN,g2*.093+.17).rg; float n1=nn.x; al*=.50+n1*.95;
  if(aN.y>.6){ float n2=nn.y, oil=smoothstep(.53,.62,n1*.62+n2*.38), dust=smoothstep(.50,.30,n1*.5+n2*.5); al=mix(al,al*vec3(.30,.27,.25),oil*.85); rr=mix(rr,.20,oil*.8); al=mix(al,al*.6+vec3(.040,.031,.023)*(.5+n2),dust*.6); rr=mix(rr,.95,dust*.6); me*=1.-.5*dust; }
  else { float n2=texture(tN,vec2(g2.x*.62,g2.y*.05)).r, st=smoothstep(.50,.66,n2*.68+n1*.36), low=exp(-max(hy,0.)*1.5)*(.35+n1*1.1); al=mix(al,vec3(.115,.042,.016)*(.5+n1),st*.72); me*=1.-.8*st; rr=mix(rr,.92,st); al*=1.-min(.7,low*.75); rr=mix(rr,.95,min(1.,low)); }
  vec2 q=(b.xy*2.-1.)*1.25; vec3 n=normalize(T*q.x+B*q.y+N*sqrt(max(.05,1.-dot(q,q))));
  vec3 v=normalize(cameraPosition-vP);
#ifdef DYN
  vec3 n2=n*n; vec3 E=n2.x*(n.x>0.?uAmb[0]:uAmb[1])+n2.y*(n.y>0.?uAmb[2]:uAmb[3])+n2.z*(n.z>0.?uAmb[4]:uAmb[5]); vec3 Ld=normalize(N+vec3(.4,.6,0.)); float dk=.4;
#else
  vec3 l=texture(tL,vL).rgb; vec3 E=l*l*8.+vec3(.012,.0155,.021)*(.7+.3*N.y); vec3 g=texture(tD,vL).rgb*2.-1.; E*=clamp(1.+dot(g,n-N)*1.35,.25,2.4);
  vec3 Ld=normalize(N*.55+g*1.6); float dk=clamp(length(g)*1.3,0.,1.);
#endif
  float lum=dot(E,vec3(.3,.6,.1));
  // schaduw van spelers als capsule langs de hoofdlichtrichting
  float oc=1.;
#ifndef LEEG
  for(int i=0;i<6;i++){ vec4 c=uCap[i]; if(c.w<=0.) break; vec3 d=c.xyz-vP; if(dot(d.xz,d.xz)>12.||abs(d.y)>4.) continue;
    float up=clamp(-d.y,0.,1.35); vec3 e=d+vec3(0.,up,0.); float r2=dot(e,e); float ao=clamp(1.-.20*max(dot(N,e/sqrt(r2+1e-4)),0.)/(r2+.10),0.,1.);
    vec3 L=normalize(Ld+vec3(0.,.35,0.)); float t=max(0.,dot(d+vec3(0.,.9,0.),L)); vec3 c2=d+vec3(0.,.9,0.)-L*t; c2.y*=.42; float s=smoothstep(.16,.46+t*.10,length(c2)); oc*=min(ao,mix(1.,s,.55*c.w*step(.05,t))); }
#endif
  E*=oc;
  vec3 Ed=E+lamps(vP,n); float ro=clamp(rr,.08,1.), eo=clamp(lum*1.5,.04,1.4)*mix(1.,.6,ro);
  vec3 c=shade(al,me,ro,n,v,Ed,Ld,dk,eo);
  if(vE.a>.5){ vec3 em=vE.rgb*vE.rgb; float k=vE.a>.9?1.:flick(uT,floor(vE.a*10.-4.5)); c=em*3.6*k; }
  o=vec4(fog(c,vP)*uExp,1.);
}`
export const MODEL_VS = /* glsl */ `
#ifdef SKIN
in vec4 skinIndex, skinWeight; uniform mat4 uB[18];
#endif
#ifdef FP
uniform mat4 uFP;
#endif
out vec2 vT; out vec3 vN, vP, vO;
void main(){ vec4 p=vec4(position,1.); vec3 n=normal; vO=position;
#ifdef SKIN
  ivec4 i=ivec4(skinIndex+.5); mat4 m=uB[i.x]*skinWeight.x+uB[i.y]*skinWeight.y+uB[i.z]*skinWeight.z+uB[i.w]*skinWeight.w; p=m*p; n=mat3(m)*n;
#endif
  vec4 w=modelMatrix*p; vP=w.xyz; vN=mat3(modelMatrix)*n; vT=uv;
#ifdef FP
  // eigen beeldhoek, en altijd voor de wereld in de diepte
  gl_Position=uFP*viewMatrix*w; gl_Position.z=gl_Position.z*.01-.99*gl_Position.w;
#else
  gl_Position=projectionMatrix*viewMatrix*w;
#endif
}`
export const MODEL_FS =
  COMMON +
  /* glsl */ `
uniform sampler2D tA, tB; uniform vec3 uAmb[6]; uniform vec3 uGlow; uniform vec4 uTint, uTeam; uniform float uBlood, uFade, uEm, uT, uLift;
in vec2 vT; in vec3 vN, vP, vO; out vec4 o;
float h3(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float ns(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
void main(){
  vec4 a=texture(tA,vT); vec4 b=texture(tB,vT); vec3 N=normalize(gl_FrontFacing?vN:-vN);
  vec3 dp1=dFdx(vP), dp2=dFdy(vP); vec2 u1=dFdx(vT), u2=dFdy(vT); vec3 p2=cross(dp2,N), p1=cross(N,dp1); vec3 T=p2*u1.x+p1*u2.x, B=p2*u1.y+p1*u2.y; float im=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-12));
  vec2 q=b.xy*2.-1.; vec3 n=normalize(T*im*q.x-B*im*q.y+N*sqrt(max(.05,1.-dot(q,q)))); vec3 v=normalize(cameraPosition-vP);
  // personages: alfa rond de helft is lak die de teamkleur kan krijgen, daarboven is het licht
  float gl=a.a; if(uTeam.a>.5){ gl=smoothstep(.70,.95,a.a); if(uTeam.a>1.5){ float pm=smoothstep(.15,.40,a.a)*(1.-smoothstep(.60,.72,a.a)), lu=dot(a.rgb,vec3(.3,.6,.1)); a.rgb=mix(a.rgb,uTeam.rgb*(.05+1.75*lu/(.5+lu)),pm); a.rgb=mix(a.rgb,(uTeam.rgb*.8+.12)*(.4+lu),gl); } }
  vec3 al=a.rgb*uTint.rgb*1.25; float ro=clamp(b.z,.1,1.), me=b.w;
  if(uBlood>0.){ float s=smoothstep(1.-uBlood*.55,1.-uBlood*.55+.07,ns(vO*9.)*.65+ns(vO*31.)*.35); al=mix(al,vec3(.055,.0025,.002),s); ro=mix(ro,.22,s); me=mix(me,0.,s); }
  vec3 n2=n*n; vec3 E=n2.x*(n.x>0.?uAmb[0]:uAmb[1])+n2.y*(n.y>0.?uAmb[2]:uAmb[3])+n2.z*(n.z>0.?uAmb[4]:uAmb[5]);
  vec3 W=vec3(.3,.6,.1); vec3 Ld=vec3(dot(uAmb[0]-uAmb[1],W),dot(uAmb[2]-uAmb[3],W),dot(uAmb[4]-uAmb[5],W)); float ll=length(Ld); Ld=ll>1e-4?Ld/ll:vec3(0.,1.,0.);
  float av=dot((uAmb[0]+uAmb[1]+uAmb[2]+uAmb[3]+uAmb[4]+uAmb[5])/6.,W);
  
  // volglicht schuin boven de kijker: geeft vorm in het donker in plaats van een vlakke gloed
  vec3 Kd=normalize(v+vec3(0.,.9,0.)+cross(v,vec3(0.,1.,0.))*.9); float kd=max(dot(n,Kd),0.); vec3 key=uLift*vec3(1.08,1.,.88)*(.12+2.1*kd*kd);
  E=E*1.25+key; E+=lamps(vP,n);
  vec3 c=shade(al,me,ro,n,v,E,Ld,clamp(ll/(av+.05)*.6,0.,1.),clamp(av*1.9+uLift,.12,1.5));
  float rim=pow(1.-max(dot(N,v),0.),3.); c+=rim*(.25+.75*max(n.y,0.))*(av*.16+uLift*.10)*vec3(.72,.86,1.);
  c+=mix(vec3(.04),al,me)*key*min(ggx(max(dot(n,normalize(Kd+v)),0.),max(ro,.34)),6.)*.55; c+=uGlow*(.25+rim*1.6);
  c+=a.rgb*gl*gl*uEm; if(uTeam.a>1.5) c+=uTeam.rgb*rim*.07;
#ifdef FADE
  if(h3(floor(vO*140.))<uFade) discard;
#endif
  o=vec4(fog(c,vP)*uExp,1.);
}`
export const PART_VS = /* glsl */ `
in vec4 aP, aV, aC, aS; uniform float uT; uniform vec3 uR, uU; out vec2 vQ; out vec4 vC; flat out float vK; out float vAge;
// aP: plek+tijd, aV: snelheid+levensduur, aC: kleur+felheid, aS: maat begin/eind, zwaartekracht, soort
void main(){ float t=uT-aP.w, k=t/aV.w; if(k<0.||k>=1.||aV.w<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  float kind=floor(aS.w), rnd=fract(aS.w)*6.283; float dr=kind==1.?2.2:kind==0.?.6:.25; float e=(1.-exp(-dr*t))/dr; vec3 c=aP.xyz+aV.xyz*e+vec3(0.,-.5*aS.z*t*t,0.);
  float s=mix(aS.x,aS.y,kind==1.?sqrt(k):k); vec2 q=position.xy; vec3 w;
  if(kind==2.||kind==4.){ vec3 vel=aV.xyz*exp(-dr*t)+vec3(0.,-aS.z*t,0.); vec3 d=normalize(vel+1e-4), sd=normalize(cross(d,cameraPosition-c)); float st=kind==4.?.62:1.; w=c+d*q.y*s*st*(1.+length(vel)*(kind==4.?.32:.9))+sd*q.x*s*st; }
  else { float a=rnd+t*(kind==1.?.5:0.); mat2 m=mat2(cos(a),-sin(a),sin(a),cos(a)); q=m*q; w=c+(uR*q.x+uU*q.y)*s; }
  vQ=position.xy; vK=kind; vAge=k; float al=kind==1.?smoothstep(0.,.12,k)*(1.-k)*(1.-k*.4):1.-k*k; vC=vec4(aC.rgb,aC.a*al); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`
export const PART_FS = /* glsl */ `
precision highp float; uniform sampler2D tN; uniform float uExp; in vec2 vQ; in vec4 vC; flat in float vK; in float vAge; out vec4 o;
void main(){ float r=length(vQ); if(r>1.) discard; float a;
  if(vK==1.||vK==3.){ float n=texture(tN,vQ*.33+vec2(vK*.3+vAge*.12,vAge*.2)).r*.65+texture(tN,vQ*.8+.4).r*.35; a=smoothstep(1.,.15,r+(.5-n)*1.3); if(vK==3.){ float h=smoothstep(.25+vAge*.6,.95,n+(1.-r)*.35); vec3 c=mix(vC.rgb*.35,mix(vC.rgb,vec3(1.,.9,.65),h),h); o=vec4(c*vC.a*a*uExp*(.3+h*3.),0.); return; } o=vec4(vC.rgb*uExp,1.)*(a*vC.a); return; }
  a=vK==2.?(1.-abs(vQ.x))*(1.-r):pow(1.-r,1.7); if(vK==4.){ a=smoothstep(1.,.75,r); o=vec4(vC.rgb*uExp,1.)*(a*vC.a); return; } o=vec4(vC.rgb*a*vC.a*uExp,0.); }`
export const BEAM_VS = /* glsl */ `
in vec4 aA, aB, aC; uniform float uT; out vec2 vQ; out vec4 vC; out float vL;
void main(){ float k=(uT-aA.w)/aB.w; if(k<0.||k>=1.||aB.w<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; } vec3 d=aB.xyz-aA.xyz, p=aA.xyz+d*(position.y*.5+.5); vec3 s=normalize(cross(d,cameraPosition-p)); float w=aC.a*(1.-k*.65)+length(cameraPosition-p)*.0009; p+=s*position.x*w; vQ=position.xy; vL=length(d)*(position.y*.5+.5); vC=vec4(aC.rgb,(1.-k)*(1.-k)); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`
export const BEAM_FS = /* glsl */ `
precision highp float; uniform float uExp; in vec2 vQ; in vec4 vC; in float vL; out vec4 o; void main(){ float x=abs(vQ.x); float c=pow(1.-x,2.)*.7+smoothstep(.32,.1,x)*1.6; vec3 k=mix(vC.rgb,vec3(1.),smoothstep(.3,.05,x)*.7); o=vec4(k*c*vC.a*uExp*2.6,0.); }`
export const DECAL_VS = /* glsl */ `
in vec4 aP, aN, aS; out vec2 vQ; out vec3 vP; flat out vec4 vS; flat out float vA; uniform float uT; void main(){ float t=uT-aS.y; if(aS.x<=0.||t>aS.z){ gl_Position=vec4(2.,2.,2.,1.); return; } vec3 n=aN.xyz, u=normalize(abs(n.y)>.9?vec3(1.,0.,0.):cross(vec3(0.,1.,0.),n)); u=normalize(u-n*dot(u,n)); vec3 b=cross(n,u); float c=cos(aP.w), s=sin(aP.w); vec2 q=mat2(c,-s,s,c)*position.xy; float g=aS.x*(aS.w<1.?min(1.,.35+t*5.):1.); vP=aP.xyz+(u*q.x+b*q.y)*g+n*.012; vQ=position.xy; vS=vec4(aN.w,aS.w,t,fract(aP.w*7.)); vA=smoothstep(aS.z,aS.z*.7,t); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); gl_Position.z-=.0006*gl_Position.w; }`
export const DECAL_FS = /* glsl */ `
precision highp float; uniform sampler2D tN; uniform float uExp; in vec2 vQ; in vec3 vP; flat in vec4 vS; flat in float vA; out vec4 o;
void main(){ float r=length(vQ); if(r>1.) discard; float a0=atan(vQ.y,vQ.x); float n=texture(tN,vQ*.35+vS.w).r, m=texture(tN,vec2(a0*.9+vS.w*3.,.3+vS.w)).r;
  if(vS.y<1.){ float e=.30+m*.62; float a=smoothstep(e+.05,e-.03,r+(n-.5)*.35); a=max(a,smoothstep(.72,.80,texture(tN,vQ*1.1+vS.w).r)*(1.-r)); vec3 v=normalize(cameraPosition-vP); float sp=pow(max(0.,1.-abs(dot(v,normalize(vec3(.2,1.,.1))))),3.); o=vec4((vec3(.092,.0035,.003)*vS.x*(.55+n*.9)+sp*.02*vS.x)*uExp*a,a*.93)*vA; }
  else if(vS.y<2.){ float a=smoothstep(1.,.1,r+(n-.5)*.7)*.8; float g=max(0.,1.-vS.z*1.4)*smoothstep(.45,0.,r); o=vec4(vec3(1.,.25,.03)*g*2.*uExp,a)*vA; }
  else { float a=smoothstep(.42,.25,r)*.95+smoothstep(1.,.2,r)*.4; float g=max(0.,1.-vS.z*2.2)*smoothstep(.45,0.,r); o=vec4(vec3(1.,.5,.2)*g*3.*uExp,a)*vA; } }`
export const POST_VS = /* glsl */ `out vec2 vU; void main(){ vU=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`
export const DOWN_FS = /* glsl */ `precision highp float; uniform sampler2D t; uniform vec2 px; uniform float th; in vec2 vU; out vec4 o; vec3 s(vec2 d){ vec3 c=min(texture(t,vU+d*px).rgb,vec3(30.)); if(th>0.){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(th*.6,th*1.6,l); } return c; } void main(){ o=vec4((s(vec2(0.))*4.+s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))/8.,1.); }`
export const UP_FS = /* glsl */ `precision highp float; uniform sampler2D t; uniform vec2 px; uniform float k; in vec2 vU; out vec4 o; vec3 s(vec2 d){ return texture(t,vU+d*px).rgb; } void main(){ o=vec4((s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,2.))+s(vec2(0.,-2.))+2.*(s(vec2(-1.,1.))+s(vec2(1.,1.))+s(vec2(1.,-1.))+s(vec2(-1.,-1.))))/12.*k,1.); }`
export const FINAL_FS = /* glsl */ `
precision highp float; uniform sampler2D t, tB; uniform vec2 px; uniform float uT, uHurt, uLow, uSharp, uBloom, uZoom; uniform vec3 uFlash; in vec2 vU; out vec4 o;
// AgX-benadering (Benjamin Wrensch, MIT) met filmisch contrast
vec3 agx(vec3 c){ const mat3 m=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104); c=m*c; c=clamp(log2(max(c,1e-10)),-12.47393,4.026069); c=(c+12.47393)/16.5; vec3 x2=c*c,x4=x2*x2; c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232;
  float l=dot(c,vec3(.2126,.7152,.0722)); c=pow(max(c,0.),vec3(1.22)); c=l+(c-l)*1.28; const mat3 w=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116); return clamp(w*c,0.,1.); }
void main(){ vec3 c=texture(t,vU).rgb;
  // scherpen tegen vervaging bij een lagere rekenresolutie (idee van AMD CAS)
  vec3 a=texture(t,vU+vec2(px.x,0.)).rgb,b=texture(t,vU-vec2(px.x,0.)).rgb,d=texture(t,vU+vec2(0.,px.y)).rgb,e=texture(t,vU-vec2(0.,px.y)).rgb; vec3 mn=min(c,min(min(a,b),min(d,e))),mx=max(c,max(max(a,b),max(d,e))); vec3 w=sqrt(clamp(mn/max(mx,1e-3),0.,1.))*-uSharp; c=clamp((c+(a+b+d+e)*w)/(1.+4.*w),mn*.7,mx*1.2);
  c+=texture(tB,vU).rgb*uBloom; vec2 q=vU-.5; float r=dot(q,q); c*=1.-r*(.95+uZoom*1.8); c+=uFlash*(.25+r*2.);
  c=agx(c*1.02); float l=dot(c,vec3(.3,.6,.1)); c=mix(c,vec3(l)*vec3(1.05,.92,.9),uLow*.55); c=mix(c,vec3(.45,.01,.0),clamp(uHurt*smoothstep(.06,.42,r),0.,.85));
  float g=fract(sin(dot(gl_FragCoord.xy+fract(uT)*91.7,vec2(12.9898,78.233)))*43758.5453); c+=(g-.5)*.022; o=vec4(c,1.); }`
export const SHAFT_VS = /* glsl */ `out vec2 vQ; out vec3 vP; void main(){ vQ=uv; vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`
export const SHAFT_FS = /* glsl */ `precision highp float; uniform sampler2D tN; uniform float uT,uExp; in vec2 vQ; in vec3 vP; out vec4 o; void main(){ float a=smoothstep(0.,.3,vQ.y)*smoothstep(1.,.6,vQ.y)*pow(1.-vQ.x,1.4); float n=texture(tN,vQ*vec2(.7,1.3)+vec2(uT*.006,0.)).r; vec3 vd=cameraPosition-vP; float d=smoothstep(.5,7.,length(vd)); a*=smoothstep(.05,.5,abs(dot(normalize(cross(dFdx(vP),dFdy(vP))),normalize(vd))))*smoothstep(0.,.2,vQ.x); o=vec4(vec3(1.,.82,.62)*a*(.4+n)*.028*d*uExp,0.); }`
/** Lichtkegels onder lampen en ramen, alle in één tekenopdracht */
export const CONE_VS = /* glsl */ `in vec4 aC; in vec2 aH; out vec3 vN, vP; out vec4 vC; out vec2 vH; void main(){ vP=position; vN=normal; vC=aC; vH=aH; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`
export const CONE_FS = /* glsl */ `precision highp float; uniform sampler2D tN; uniform float uT,uExp; in vec3 vN, vP; in vec4 vC; in vec2 vH; out vec4 o; FLICK
void main(){ vec3 d=cameraPosition-vP; float l=length(d); float f=abs(dot(normalize(vN),d/l)); float n=texture(tN,vec2(vP.x+vP.z,vP.y*.8)*.13+vec2(uT*.012,uT*.02)).r; float h=vH.x; float a=f*f*f*pow(1.-h,1.6)*smoothstep(0.,.04,h)*smoothstep(.4,3.5,l)*(.25+n*1.5); o=vec4(vC.rgb*a*vC.a*.17*flick(uT,vH.y)*uExp,0.); }`
/** Haze uit de oppakpunten: per punt een opstijgende sliert die naar de kijker draait, en een laag die over de vloer uitloopt */
export const HAZE_VS = /* glsl */ `in vec4 aP, aC; uniform float uK[32]; out vec2 vQ; out vec4 vC; out float vK, vS;
void main(){ int id=int(aP.w+.5); vK=uK[id]; vS=float(id); if(vK<.01){ gl_Position=vec4(2.,2.,2.,1.); return; } vec3 c=aP.xyz, w; vC=aC; vQ=position.xy; vec3 s=normalize(vec3(cameraPosition.z-c.z,0.,c.x-cameraPosition.x)+1e-4);
  if(position.z<.5) w=c+s*position.x*aC.a*.95+vec3(0.,(position.y*.5+.5)*aC.a*2.7+.03,0.); else w=c+vec3(position.x,.0,position.y)*aC.a*1.7+vec3(0.,.075,0.);
  vC.a=position.z*2.; float l=distance(cameraPosition,w); vK*=smoothstep(.35,1.8,l); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); if(position.z>.5) gl_Position.z-=.0006*gl_Position.w; }`
export const HAZE_FS = /* glsl */ `precision highp float; uniform sampler2D tN; uniform float uT,uExp; in vec2 vQ; in vec4 vC; in float vK, vS; out vec4 o;
void main(){ float a; if(vC.a>1.){ float r=length(vQ); if(r>1.) discard; vec2 u=vQ*.42+vS*.37; float n=texture(tN,u-vQ*.0+vec2(uT*.018,-uT*.013)).r, m=texture(tN,vQ*.9-vec2(uT*.03,-uT*.021)+vS*.11).r; a=(1.-r*r)*(1.-r)*smoothstep(.30,.72,n*.6+m*.5)*1.15; }
  else { float y=vQ.y*.5+.5; vec2 u=vec2(vQ.x*.30+vS*.37,y*.55-uT*.085); float n=texture(tN,u).r, x=vQ.x+(n-.5)*1.1*y, m=texture(tN,vec2(x*.62-vS*.21,y*1.05-uT*.15)).r; float w=.42+.42*y; a=pow(smoothstep(1.,0.,abs(x)/w),1.5)*smoothstep(0.,.07,y)*pow(1.-y,1.25)*(.22+1.9*smoothstep(.34,.70,n*.45+m*.62))*smoothstep(1.,.75,abs(vQ.x)); }
  a*=vK; o=vec4(vC.rgb*a*.58*uExp,min(.45,a*.32)); }`
/** Gesmolten metaal of koelvloeistof: twee lagen ruis die langs elkaar schuiven, met donkere korst */
export const LIQ_VS = /* glsl */ `out vec3 vP; void main(){ vP=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`
export const LIQ_FS = /* glsl */ `precision highp float; uniform sampler2D tN; uniform float uT,uExp; uniform vec3 uHot,uCold,uFogA; uniform vec4 uFogD; in vec3 vP; out vec4 o; void main(){ vec2 u=vP.xz*.11; vec2 w=texture(tN,u*.7+vec2(uT*.006,-uT*.011)).rg-.5; float a=texture(tN,u+w*.55+vec2(-uT*.009,uT*.021)).r, b=texture(tN,u*2.3-w*.8+vec2(uT*.013,uT*.03)).r; float k=a*.62+b*.45; float v=smoothstep(.40,.64,k), r=smoothstep(.07,.0,abs(k-.50)); vec3 c=mix(uCold*(.1+b*.6),uCold*1.6,v)+uHot*(v*v*1.7+r*.55); float l=distance(cameraPosition,vP); o=vec4(mix(c,uFogA,1.-exp(-l*uFogD.w))*uExp,1.); }`
/** Uitbarsting: stralen die omhoog spuiten; uK 0 tot 1 is de kracht */
export const JET_VS = /* glsl */ `in vec3 aP; in vec2 aS; uniform float uK,uT; out vec2 vQ; out float vS; void main(){ vec3 s=normalize(vec3(cameraPosition.z-aP.z,0.,aP.x-cameraPosition.x)+1e-4); float h=aS.x*uK*(.82+.18*sin(uT*9.+aS.y*40.)); float y=position.y; vQ=position.xy; vS=aS.y; vec3 w=aP+s*position.x*(.16+.75*y*y)*(1.+aS.y)+vec3((aS.y-.5)*3.2*y*y,y*h,(fract(aS.y*7.)-.5)*3.2*y*y); gl_Position=uK<.02?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(w,1.); }`
export const JET_FS = /* glsl */ `precision highp float; uniform sampler2D tN; uniform float uT,uExp,uK; uniform vec3 uHot,uCold; in vec2 vQ; in float vS; out vec4 o; void main(){ float n=texture(tN,vec2(vQ.x*.32+vS*3.1,vQ.y*.55-uT*1.5)).r, m=texture(tN,vec2(vQ.x*.9+vS,vQ.y*1.4-uT*2.6)).r; float x=1.-abs(vQ.x), a=x*smoothstep(.34,.62,n*.6+m*.45+(1.-vQ.y)*.16)*pow(1.-vQ.y,.55)*min(1.,uK*1.4); o=vec4((uCold*1.2+uHot*2.2*x*(1.-vQ.y*.6))*a*uExp,0.); }`
/** Sterren en een oranje maan voor wie in de open ruimte speelt */
export const STAR_VS = /* glsl */ `in float aS; out float vS; void main(){ vS=aS; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; gl_PointSize=1.3+aS*2.2; }`
export const STAR_FS = /* glsl */ `precision highp float; uniform float uExp; in float vS; out vec4 o; void main(){ o=vec4(vec3(.8,.88,1.)*(.10+vS*1.1)*uExp,1.); }`
export const MOON_VS = /* glsl */ `out vec3 vN,vO; void main(){ vO=position; vN=normalize(position); vec4 p=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); gl_Position=p.xyww; }`
export const MOON_FS = /* glsl */ `precision highp float; uniform sampler2D tN; uniform float uExp; uniform vec3 uSun; in vec3 vN,vO; out vec4 o; void main(){ vec3 n=normalize(vN); vec2 u=n.xz*1.15+n.y*.15; float w=texture(tN,u*.5+.31).r-.5; float a=texture(tN,u*vec2(.9,1.7)+w*.35).r, b=texture(tN,u*4.3+w).r, c=texture(tN,u*vec2(9.,15.)+a).r; float k=a*.55+b*.3+c*.15; vec3 al=mix(vec3(.16,.045,.014),vec3(.74,.33,.12),smoothstep(.25,.75,k)); float l=max(dot(n,uSun),0.); vec3 v=normalize(cameraPosition-(vO)); o=vec4(al*(l*.34+.012)*uExp,1.); }`
export const SKY_VS = /* glsl */ `out vec2 vQ; void main(){ vQ=uv; vec4 p=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); gl_Position=p.xyww; }`
export const SKY_FS = /* glsl */ `precision highp float; uniform sampler2D t; uniform float uExp; in vec2 vQ; out vec4 o; void main(){ vec3 c=texture(t,vQ).rgb; vec2 e=smoothstep(vec2(0.),vec2(.06),vQ)*smoothstep(vec2(1.),vec2(.94),vQ); float k=smoothstep(.10,.24,max(c.r,c.g)); o=vec4(pow(c,vec3(2.2))*k*.62*e.x*e.y*uExp,1.); }`
/** Plasmaveld op de vloer: wervelend, met een felle rand */
export const FIELD_VS = /* glsl */ `out vec2 vQ; void main(){ vQ=position.xz; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); gl_Position.z-=.0005*gl_Position.w; }`
export const FIELD_FS = /* glsl */ `precision highp float; uniform sampler2D tN; uniform float uT,uExp,uK; in vec2 vQ; out vec4 o; void main(){ float r=length(vQ); if(r>1.) discard; float a=atan(vQ.y,vQ.x); float n=texture(tN,vQ*.55+vec2(uT*.07,-uT*.05)).r, m=texture(tN,vQ*1.3-vec2(uT*.11,uT*.04)).r; float v=smoothstep(.22,.0,abs(n-m*.9-.02)); float e=smoothstep(.80,.93,r+(n-.5)*.14)*smoothstep(1.,.94,r); float g=(1.-r)*.25; vec3 c=vec3(1.,.09,.36)*(v*.9*(1.-r*.6)+e*1.7+g)+vec3(1.,.7,.85)*(v*v*.5*(1.-r)+e*e*.5); o=vec4(c*uK*uExp*1.5,(v*.3+.35)*uK*(1.-r*r)); }`
/** Zwart gat: zwarte kern met een dunne gouden rand; de schijf eromheen draait */
export const HOLE_VS = /* glsl */ `out vec3 vN, vW; out vec2 vQ; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=mat3(modelMatrix)*normal; vQ=position.xz; gl_Position=projectionMatrix*viewMatrix*w; }`
export const HOLE_FS = /* glsl */ `precision highp float; uniform sampler2D tN; uniform float uT,uExp,uK; in vec3 vN, vW; in vec2 vQ; out vec4 o; void main(){
#ifdef DISC
  float r=length(vQ); float t=(r-.42)/.58; if(t<0.||t>1.) discard; float a=atan(vQ.y,vQ.x); float n=texture(tN,vec2(a*.4774+uT*.9/(r+.1),r*2.2)).r; float b=pow(1.-t,1.6)*smoothstep(0.,.08,t); vec3 c=mix(vec3(1.,.32,.04),vec3(1.,.86,.6),b)*b*(.3+n*1.9)*(1.+.6*sin(a+uT*5.)); o=vec4(c*3.4*uK*uExp,b*.55*uK);
#else
  float f=pow(1.-abs(dot(normalize(vN),normalize(cameraPosition-vW))),3.); o=vec4(vec3(1.,.55,.16)*f*2.4*uK*uExp,1.);
#endif
}`

/** Zelfde flikkering voor de kegel als voor de lamp zelf */
export const FLICK = COMMON.split('\n').find(l => l.startsWith('float flick('))!
