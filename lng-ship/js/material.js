// One shader for the whole ship. The material number of every vertex picks colour, roughness, metalness and a surface pattern.
import * as T from '../vendor/three.module.js';
import { COMMON, SHADOW } from './glsl.js';
export const shared = {
  uSunDir: { value: new T.Vector3(.5, -.5, .7) }, uSunCol: { value: new T.Vector3(1, 1, 1) }, uSH: { value: Array.from({ length: 9 }, () => new T.Vector3()) }, tEnv: { value: null }, tSky: { value: null }, uSkyRange: { value: new T.Vector4(1, .001, 1, 0) },
  uTime: { value: 0 }, uWater: { value: new T.Vector4(-1000, 0, 0, 0) }, uFogCol: { value: new T.Vector3() }, uFog: { value: 0 },
  tShadow: { value: null }, uShadowM: { value: new T.Matrix4() }, uShadowSz: { value: new T.Vector4(0, 0, .05, 0) },
  tMat: { value: null }, tNoise: { value: null }, tBump: { value: null }, tMk3: { value: null },
  uCut: { value: new T.Vector4(0, 0, 0, 0) }, uCut2: { value: new T.Vector4(0, 0, 0, 0) }, uExpose: { value: 0 }, uSee: { value: 0 }, uBare: { value: 0 }, uStudio: { value: 0 }, uLamp: { value: 1 }, uFill: { value: 0 }, uDeckLamp: { value: 0 }, uShipInv: { value: new T.Matrix4() }, uWet: { value: 11.1 }, uClipZ: { value: new T.Vector4(0, 0, 0, 1e9) }, uCaustic: { value: 0 }, tCaustic: { value: null }, uHeat: { value: 0 },
};
// clip: the graphics card can cut triangles at a plane itself, which leaves a smooth edge; without it the pixels beyond the plane are thrown away one by one
export const caps = { clip: false };
const VERT = /* glsl */`
in vec4 aBake; uniform mat4 uRest; centroid out vec3 vP; centroid out vec3 vL; centroid out vec3 vN; centroid out vec3 vNL; centroid out vec3 vBake; flat out int vMat;
#ifdef CLIP
uniform vec4 uCut,uCut2; out highp float gl_ClipDistance[2];
#endif
void main(){
  vec4 p=vec4(position,1.); vec3 n=normal;
  #ifdef USE_INSTANCING
   mat4 im=uRest*instanceMatrix;
  #else
   mat4 im=uRest;
  #endif
  vec4 l=im*p; vL=l.xyz; vNL=normalize(mat3(im)*n); vec4 w=modelMatrix*l; vP=w.xyz; vN=normalize(mat3(modelMatrix)*vNL); vBake=aBake.xyz/255.; vMat=int(aBake.w+.5); gl_Position=projectionMatrix*viewMatrix*w;
#ifdef CLIP
  gl_ClipDistance[0]=uCut.w-dot(uCut.xyz,vP); gl_ClipDistance[1]=uCut2.w>-1e8?uCut2.w-dot(uCut2.xyz,vP):1.;
#endif
}`;
const FRAG = COMMON + SHADOW + /* glsl */`
centroid in vec3 vP; centroid in vec3 vL; centroid in vec3 vN; centroid in vec3 vNL; centroid in vec3 vBake; flat in int vMat; layout(location=0) out vec4 oC;

uniform sampler2D tMat,tNoise,tBump,tMk3,tCaustic; uniform vec4 uCut,uCut2,uClipZ; uniform float uSee,uBare,uStudio,uExpose,uLamp,uFill,uDeckLamp,uWet,uOpacity,uGhost,uCaustic; uniform vec3 uTint; uniform float uTintK; uniform mat4 uShipInv; uniform float uDiv; uniform float uBuild; 
vec2 domUV(vec3 p,vec3 n,out int ax){ vec3 a=abs(n); if(a.z>=max(a.x,a.y)){ax=2;return p.xy;} if(a.x>=a.y){ax=0;return p.yz;} ax=1;return p.xz; }
vec3 bend(vec3 n,vec2 s,int ax){ vec3 g=ax==2?vec3(s,0.):ax==0?vec3(0.,s):vec3(s.x,0.,s.y); return normalize(n-g+n*dot(g,n)); }
float ln(float x,float w,float px){ float d=abs(fract(x)-.5); return (1.-smoothstep(w-px,w+px,.5-d))*sat(w*2.5/px+.0); } // line at whole numbers, half width w
// bright steel under the four work lamps hung in each tank
vec3 tankShine(vec3 p,vec3 n,vec3 v,float r,vec3 F0){
  vec2 t=p.y<-60.?vec2(-97.78,-61.82):p.y<-10.?vec2(-58.18,-12.02):p.y<39.6?vec2(-8.38,37.78):vec2(41.42,87.58); if(p.y<t.x-.2||p.y>t.y+.2||p.z<3.4||p.z>32.3||abs(p.x)>19.4) return vec3(0.);
  vec3 c=vec3(0.); float nv=max(dot(n,v),.03); for(int i=0;i<4;i++){ vec3 l=vec3((i&1)==0?-8.5:8.5,t.x+(t.y-t.x)*((i&2)==0?.25:.75),28.2)-p; float d2=dot(l,l)+1.; l/=sqrt(d2); float nl=dot(n,l); if(nl<=0.) continue; vec3 h=normalize(l+v); float nh=sat(dot(n,h)),vh=sat(dot(v,h)); vec3 F=F0+(1.-F0)*pow(1.-vh,5.); float a=r*r+.8/sqrt(d2),b=.42; c+=F*nl*(ggx(nh,a)*smithV(nl,nv,a)*.62+ggx(nh,b)*smithV(nl,nv,b)*.60)*330./d2; }
  return c*vec3(1.,.95,.87); }
// what a polished tank wall mirrors: the opposite walls, brighter where the lamps hang near
vec3 tankSees(vec3 p,vec3 d,float r,out float in_){
  vec2 t=p.y<-60.?vec2(-98.2,-61.4):p.y<-10.?vec2(-58.6,-11.6):p.y<39.6?vec2(-8.8,38.2):vec2(41.,88.); in_=p.y>t.x-.2&&p.y<t.y+.2&&p.z>3.&&p.z<32.7&&abs(p.x)<19.9?1.:0.; if(in_<.5) return vec3(0.);
  float k=1e3; vec3 n=vec3(0.),q; vec4 P[8]=vec4[8](vec4(-1,0,0,19.6),vec4(1,0,0,19.6),vec4(0,-1,0,t.y),vec4(0,1,0,-t.x),vec4(0,0,1,-3.2),vec4(0,0,-1,32.4),vec4(-.7071,0,-.7071,30.833),vec4(.7071,0,-.7071,30.833));
  for(int i=0;i<8;i++){ float dn=dot(P[i].xyz,d); if(dn<-1e-4){ float s=-(dot(P[i].xyz,p)+P[i].w)/dn; if(s>.05&&s<k){k=s;n=P[i].xyz;} } } q=p+d*k; float e=0.;
  for(int i=0;i<4;i++){ vec3 l=vec3((i&1)==0?-8.5:8.5,t.x+(t.y-t.x)*((i&2)==0?.25:.75),28.2)-q; float d2=dot(l,l)+4.; e+=(max(dot(n,l),0.)/sqrt(d2)*.8+.2)/d2; }
  float seam=(1.-smoothstep(.0,.05+k*r*.25,abs(abs(q.x)+q.z-43.6)))*.25; return vec3(1.,.965,.925)*(e*88.+.13)*(1.-seam); }
void main(){
  #if defined(CUT) && !defined(CLIP)
   if(dot(uCut.xyz,vP)>uCut.w) discard; if(uCut2.w>-1e8&&dot(uCut2.xyz,vP)>uCut2.w) discard;
  #endif
  #ifdef MIRROR
   if(vP.z<uClipZ.w) discard;
  #endif
  vec4 m0=texelFetch(tMat,ivec2(vMat,0),0),m1=texelFetch(tMat,ivec2(vMat,1),0); vec3 base=m0.rgb; float rough=m0.a,metal=m1.x; int pat=int(m1.y+.5);
  vec3 V=cameraPosition-vP; float dist=length(V); V/=dist; vec3 N=normalize(vN); float sky=vBake.x*vBake.x,lampE=vBake.y*vBake.y*6.,ao=vBake.z; vec3 emis=vec3(0.); float spec=1.; bool cap=false;
  #ifdef CUT
   #ifdef LINED
   if(true){
   #else
   if(!gl_FrontFacing){
    if(pat==11) discard;
   #endif
     // the ray starts inside a solid: this pixel is the cut face
     cap=true; vec3 cn=uCut.xyz; float k=(uCut.w-dot(uCut.xyz,cameraPosition))/dot(uCut.xyz,-V); 
     if(uCut2.w>-1e8){ float k2=(uCut2.w-dot(uCut2.xyz,cameraPosition))/dot(uCut2.xyz,-V); if(k2>k&&k2<dist){k=k2;cn=uCut2.xyz;} }
     vec3 q=cameraPosition-V*k; vec3 ls=(uShipInv*vec4(q,1.)).xyz; vec3 ln3=mat3(uShipInv)*cn;
     { vec2 t=ls.y<-60.?vec2(-98.2,-61.4):ls.y<-10.?vec2(-58.6,-11.6):ls.y<39.6?vec2(-8.8,38.2):vec2(41.,88.); float x=abs(ls.x); if(min(min(19.6-x,min(ls.z-3.2,32.4-ls.z)),min(min(43.6-x-ls.z,12.-x+ls.z)*.7071,min(ls.y-t.x,t.y-ls.y)))>.45){ /* the plane passes through the empty tank here: a sliver from behind the lining */
    #ifdef LINED
     discard;
    #else
     oC=vec4(vec3(.17,.175,.17)*(shIrr(vec3(0.,0.,1.))*.35+vec3(1.,.95,.85)*uLamp*.3),1.); return;
    #endif
    } }
     int ax; vec2 u=domUV(ls,ln3,ax); float px=length(fwidth(u))*.7+1e-5; float h=0.;
     vec3 c=mix(base,vec3(dot(base,vec3(.3,.6,.1))),.15);
     if(pat==3){ vec2 g=fract(u/.12)-.5; h=1.-smoothstep(.10,.10+px/.12*1.5,length(g)); h=mix(h,.05,smoothstep(.012,.03,px)); c=base*1.02; c=mix(c,c*.72,h);} 
     else { float s=pat==10?.05:.16; float lv=max(0.,log2(px*6./s)); float s0=s*exp2(floor(lv)); h=mix(ln((u.x+u.y)/s0,.16,px/s0*1.2),ln((u.x+u.y)/(s0*2.),.16,px/s0*.6),smoothstep(.5,1.,fract(lv))); h=mix(h,.16,smoothstep(.05,.14,px)); c=metal>.5?vec3(.23,.26,.28):base*.62+.015; c=mix(c,c*(metal>.5?1.30:1.13)+.006,h); if(pat==4) c=mix(c,vec3(.50,.51,.49),smoothstep(.0008,.008,px));} 
     vec3 E=shIrr(vec3(0.,0.,1.))*.72+uSunCol*.20; oC=vec4(c*E,1.); 
     #ifdef GHOST
      oC.a=uOpacity;
     #endif
     return; }
  #else
   
  #endif
  bool inner=false; if((pat==1||pat==14)&&!(vL.y>95.&&vL.z<12.)){ vec3 dq=vec3(vL.x,vL.y<-100.?vL.y+100.:vL.y>120.?vL.y-120.:0.,(vL.z-14.)); float iw=step(dot(dq,vNL),0.)*(1.-smoothstep(.02,.09,sky)); if(iw>.0){ base=mix(base,vec3(.40,.37,.30),iw); rough=mix(rough,.62,iw); inner=iw>.5; if(inner) pat=1; } }
  int ax; vec2 uv=domUV(vL,vNL,ax); vec4 nz=texture(tNoise,uv*.071),nf=texture(tNoise,uv*.53+.37); vec2 bs=vec2(0.); float hid=uBare>.5?(1.-smoothstep(.10,.60,ao))*(1.-smoothstep(.02,.15,sky))*(1.-smoothstep(.05,.35,lampE)):0.; float grime=sat((1.-ao)*1.35-.18)*(.55+.9*nz.r)*(1.-hid); float px=length(fwidth(uv))*.5+1e-5;
  if(pat==1||pat==14){            // shell plating: strakes, butts, slight hollows between the frames
    float st=floor(uv.y/2.9); vec2 b=vec2(uv.x/11.2+fract(st*.5)*.9,uv.y/2.9); if(ax==1) b=vec2(uv.x/6.,uv.y/2.9); if(ax==2) b=vec2(uv.y/11.2+fract(floor(uv.x/2.9)*.5)*.9,uv.x/2.9);
    float w=.016; float seam=max(ln(b.y,w/2.9,px/2.9),ln(b.x,w/11.2,px/11.2)); base*=1.-.16*seam; rough+=.05*seam; 
    float ls=1.-sat(px*3.); if(ax==0) bs+=ls*vec2(cos(uv.x*2.244)*.0034,cos(uv.y*7.48)*.0062*(.6+.8*nz.g)); bs+=(nz.ba-.5)*.012*ls;
    base*=.94+.12*nz.r; rough+=(nz.g-.5)*.10;
    if(pat==14){ float wl=uWet; base=mix(base,base*vec3(1.16,1.06,1.02)+.008,sat(nz.r*1.6-.5)*.55); float band=smoothstep(wl+.2,wl-.4,vL.z)*smoothstep(wl-3.4,wl-.6,vL.z); base=mix(base,vec3(.10,.085,.045),band*sat(nz.g*1.9-.62)*.42); rough+=.08*nf.g; float scr=smoothstep(.70,.86,texture(tNoise,vec2(uv.x*.02,uv.y*.45)).b)*smoothstep(-105.,-135.,vL.y); base=mix(base,base*1.35+.02,scr*.35); }
    else { float dr=texture(tNoise,vec2(uv.x*.11,uv.y*.011+.2)).b; base*=1.-.10*sat(dr*2.-1.05); }
  } else if(pat==2){              // non-skid deck paint
    vec2 t=texture(tBump,uv*1.9).rg-.5; bs+=t*.55*sat(1.4-px*60.); base*=.86+.28*nz.r; base*=.95+.10*nf.g; float s=max(ln(uv.x/2.6,.006,px/2.6),ln(uv.y/9.8,.0018,px/9.8)); base*=1.-.10*s; float wr=sat(nz.g*1.8-.95)*sat(nf.r*2.-.5); base=mix(base,base*vec3(.86,.80,.76)+.012,wr*.45); rough+=.06*(nf.r-.5);
  } else if(pat==17){ float s=ln(uv.y/2.4,.0035,px/2.4); base*=1.-.10*s; base*=.965+.06*nz.r; float dr=texture(tNoise,vec2(uv.x*.35,uv.y*.02+.5)).b; if(ax!=2) base=mix(base,base*vec3(.86,.80,.70),sat(dr*2.2-1.35)*.35); bs+=(nz.ba-.5)*.014*(1.-sat(px*5.)); rough+=.1*(nf.g-.5);
  } else if(pat==3){ vec2 q=ax==2?uv.yx:uv; float s=max(ln(q.x/3.,.004,px/3.),ln(q.y/1.,.010,px)); base*=1.-.35*s; base*=.92+.16*nf.r; vec2 t=texture(tBump,uv*4.).rg-.5; bs+=t*.4*sat(1.2-px*90.); 
  } else if(pat==4){              // Mark III membrane, 340 mm corrugations both ways, 3 x 1 m sheets
    vec3 an=abs(vNL); vec2 u; if(an.y>.7) u=vL.xz; else if(an.z>.9) u=vec2(vL.y,vL.x); else if(an.x>.9) u=vec2(vL.y,vL.z); else u=vec2(vL.y,vL.z*1.41421); vec4 t=texture(tMk3,u/.34,.95); vec2 s=(t.rg-.5)*4.2; vec2 pa=vec2(length(vec2(dFdx(u.x),dFdy(u.x))),length(vec2(dFdx(u.y),dFdy(u.y))))*.6; vec2 fd=1.-smoothstep(vec2(.024),vec2(.082),pa)*.96; float fade=min(fd.x,fd.y); vec2 sc_=vec2(floor(u.x/3.06+.5*mod(floor(u.y/1.02),2.)),floor(u.y/1.02)); float h1=hash12(sc_+3.7),h2=hash12(sc_+19.1),h3=hash12(sc_+41.3); s*=fd; { float cl=.10+.90*fade; s+=vec2(h1-.5,h2-.5)*.085*cl+(nz.ba-.5)*.05*(.3+.7*fade); rough+=(h3-.5)*.10*cl; base*=1.+(h2-.5)*.08*cl; } vec3 tu,tv; if(an.y>.7){tu=vec3(1,0,0);tv=vec3(0,0,1);} else {tu=vec3(0,1,0); tv=normalize(cross(vNL,tu)); if(dot(tv,an.z>.9?vec3(1,0,0):vec3(0,0,1))<0.) tv=-tv;}
    mat3 R=mat3(viewMatrix); vec3 g=tu*s.x+tv*s.y; g=mat3(transpose(uShipInv))*g; N=normalize(N-g); { vec2 sv=smoothstep(vec2(.0015),vec2(.02),pa)*abs(s)/(.6+abs(s)); rough=sqrt(rough*rough+.09*(sv.x+sv.y)); } rough=mix(rough,.50,sat(1.-.5*(fd.x+fd.y))*.85); base*=mix(.88,1.,.5*(fd.x+fd.y)); ao*=mix(1.,.72+.28*t.a,fade); base*=.97+.05*nf.r; vec2 sh=abs(fract(vec2(u.x/3.06,u.y/1.02))-.5); float lap=max(1.-smoothstep(.0,.006+px/3.,.5-sh.x),1.-smoothstep(0.,.014+px,.5-sh.y)); base*=1.-.25*lap*fade;
  } else if(pat==5){ rough+=(nf.g-.5)*.16; base*=.94+.10*nz.r; bs+=(nf.ba-.5)*.03*(1.-sat(px*20.));
  } else if(pat==6){ vec2 g=uv; float a=ln(g.y/.034,.17,px/.034),b=ln(g.x/.10,.10,px/.10); float o=max(a,b); float cov=.42; float f=sat(px*22.); o=mix(o,cov,f); base=mix(base*.10,base,o); metal*=o; spec=o; rough=mix(.9,rough,o);
  } else if(pat==7){ base*=.93+.14*nf.r; float s=max(ln(uv.x/2.,.002,px/2.),ln(uv.y/2.,.002,px/2.)); base*=1.-.15*s; rough+=.1*(nz.r-.5);
  } else if(pat==10){ float g=texture(tNoise,vec2(uv.x*.9,uv.y*.07)).b; base*=.80+.38*g; rough+=.08*(nf.r-.5);
  } else if(pat==8){ base*=.80+.30*nz.r+.10*(nf.g-.5); vec2 t=texture(tBump,uv*.9).rg-.5; bs+=t*.35*sat(1.2-px*40.); if(ax==2){ float s=max(ln(uv.x/6.,.0025,px/6.),ln(uv.y/6.,.0025,px/6.)); base*=1.-.3*s;} float st=texture(tNoise,vec2(uv.x*.06,uv.y*.01)).b; if(ax!=2) base*=1.-.25*sat(st*2.-1.);
  } else if(pat==19){            // wooded hillside: patches of older and younger trees, then single crowns where a pixel is small enough
    vec2 q=vL.xy; float big=texture(tNoise,q*.0017).r,mid=texture(tNoise,q*.0071+.3).g,sm=texture(tNoise,q*.031+.6).r; base=mix(base*vec3(.42,.58,.50),base*vec3(.80,.84,.64),sat(big*1.5-.30)); base*=.58+.44*mid+.40*sm;
    float f=1.-smoothstep(1.5,6.,px); if(f>0.){ vec2 g=q/7.,c0=floor(g),ct=vec2(0.); float e0=9.,id=0.; for(int i=-1;i<2;i++) for(int j=-1;j<2;j++){ vec2 c=c0+vec2(i,j),d=g-c-.1-.8*vec2(hash12(c),hash12(c+37.)); float e=dot(d,d); if(e<e0){e0=e;ct=d;id=hash12(c+71.);} }
     base*=mix(vec3(1.),mix(vec3(.74,.80,.78),vec3(1.26,1.18,.94),id*id)*(1.22-1.15*sat(e0*1.25)),f); bs-=ct*1.1*f; } bs+=(texture(tNoise,q*.021).ba-.5)*1.1; rough=1.;
  } else if(pat==20){            // rough grass
    vec2 q=vL.xy; base*=.66+.40*texture(tNoise,q*.0043).r+.30*texture(tNoise,q*.037+.2).g; base=mix(base,base*vec3(1.35,1.15,.80),sat(texture(tNoise,q*.0119+.7).b*2.-.9)*.6); base*=.86+.28*nf.r;
  } else if(pat==9){ float w=ln(uv.x/.012,.3,px/.012)*.5+ln(uv.y/.012,.3,px/.012)*.5; base*=.90+.14*w; base*=.93+.14*nf.r;
  } else if(pat==15){ rough+=(texture(tNoise,uv*vec2(2.3,.21)).b-.5)*.16; base*=.95+.08*nz.r;
  } else if(pat==16){ base*=.93+.14*nf.g;
  } else if(pat==11){ // glass: dark by day; cabins lit at night; clear for someone standing inside
    if(uSee>.5&&dist<34.) discard;
    #ifdef CUT
    if(sky<.3&&dist<90.) discard;
    #endif
    vec2 c=floor(uv/vec2(1.25,1.6)); float on=step(.38,hash12(c+floor(vL.yx*.02)))*(.35+.65*hash12(c+7.)); emis=vec3(1.,.72,.42)*on*uDeckLamp*.55*step(24.,vL.z); 
  } else if(pat==12){ emis=base*mix(1.8,6.,sat(uDeckLamp))*max(uLamp,.0); base*=.5; }
  else if(pat==13){ vec2 g=uv*vec2(14.,18.); float r=ln(g.y,.10,px*18.)*step(.35,hash12(floor(g*vec2(.4,1.)))); vec2 k=uv*3.; float ring=1.-smoothstep(.0,.05+px*3.,abs(length(fract(k)-.5)-.33)); emis=(base*.5+vec3(.2,.65,.75)*r*.5+vec3(.2,.7,.5)*ring*.25)*.9*max(uLamp,.15); base=vec3(.02); }
  if(pat==18){ emis=base*1.25*max(uLamp,.15); base*=.04; }
  if(pat==0){ base*=.965+.07*nz.r; rough+=(nf.g-.5)*.08; }
  if(pat!=4&&pat!=11&&pat!=12&&pat!=13&&pat!=18&&metal<.6) base=mix(base,base*vec3(.52,.44,.36),grime*.55);
  if(bs!=vec2(0.)){ vec3 nl=bend(vNL,bs,ax); N=normalize(N+mat3(transpose(uShipInv))*(nl-vNL)); }
  // wet just above the water
  float wet=smoothstep(uWet+1.1+nz.r,uWet-.1,vL.z)*step(-500.,uWater.x)*step(vL.z,30.)*smoothstep(.15,.55,sky); base*=1.-.34*wet; rough=mix(rough,.16,wet*.75);
  if(uWater.w>.5&&uWater.x>-500.){ float rain=smoothstep(.35,.75,sky)*sat(vNL.z*1.4-.2); base*=1.-.30*rain; rough=mix(rough,.20+.25*nz.g,rain*.8); }
  // opened up: a section or a lifted part lets daylight in
  float s2=mix(sky,max(sky,ao*.85),uExpose); 
  if(uBare>.5){ // faces that the finished ship covers up, seen before the cover goes on
    s2=mix(s2,.46,hid); lampE=mix(lampE,.8,hid); ao=mix(ao,.8,hid); }
  s2=mix(s2,max(s2*(1.+1.6*(1.-smoothstep(.25,.6,sky))),.05*ao),uSee); float open=s2;
  rough=clamp(rough,.06,1.); float nv=max(dot(N,V),1e-3); if(!gl_FrontFacing) nv=max(dot(-N,V),1e-3); vec3 F0=mix(vec3(pat==11?.045:.04),base,metal); vec3 dif=base*(1.-metal);
  // specular anti-aliasing from the change of the normal across the pixel
  vec3 dx=dFdx(N),dy=dFdy(N); float vr=min((dot(dx,dx)+dot(dy,dy))*.35,.22); rough=min(sqrt(sqrt(rough*rough*rough*rough+vr)),1.);
  vec3 L=uSunDir; float nl=dot(N,L),gl=dot(normalize(vN),L); vec3 c=vec3(0.); float sh=0.;
  if(nl>0.&&gl>-.02){ sh=shadowAt(vP,normalize(vN),sat(gl)); float outw=smoothstep(.03,.10,sky); if(vP.z<uWater.x){ sh*=mix(1.,exp(-(uWater.x-vP.z)*.055),outw); } vec3 H=normalize(L+V); float a=rough*rough,nh=sat(dot(N,H)),vh=sat(dot(V,H)); vec3 F=F0+(1.-F0)*pow(1.-vh,5.); vec3 sc=uSunCol; 
    #ifndef MIRROR
    if(uCaustic>0.&&vP.z<uWater.x&&outw>0.){ float dep=uWater.x-vP.z; vec2 q=vP.xy-uSunDir.xy/max(uSunDir.z,.3)*dep; float k=min(texture(tCaustic,q/23.+uTime*vec2(.011,.007)).r,texture(tCaustic,q/19.-uTime*vec2(.009,.012)+.4).r)*2.6; sc*=mix(1.,.5+k*1.6,uCaustic*exp(-dep*.05)*sat(N.z*.6+.7)); sc*=exp(-ABS*dep*.6);}
    #endif
    c+=(dif/PI*(1.-F)+F*min(ggx(nh,a)*smithV(nl,nv,a),8.)*spec)*sc*nl*sh; }
  vec3 amb=shIrr(N)*open; if(uStudio>0.) amb=mix(amb,vec3(1.,.99,.97)*(2.2+1.9*N.z)*max(open,.35*ao),uStudio); vec3 lampC=vec3(1.,.94,.85); float lampK=lampE*mix(uDeckLamp*1.25,uLamp,sat((.30-sky)*6.)); if(uFill>0.&&pat!=4) amb+=vec3(1.,.95,.87)*uLamp*uFill*(.75+.25*N.z)*ao*sat((.30-sky)*6.); /* working lamps in the rooms at night */
  vec3 indoor=lampC*lampK*1.15; if(uWater.y>.5&&vP.z<uWater.x){ amb+=seaBody()*8.*(.62+.38*N.z)*smoothstep(.0,.3,sky); indoor+=vec3(1.,.95,.86)*(.12+.88*nv)*2.1*exp(-dist*.006); } // light scattered by the water, and the diver's own lamp
  if(uWater.x>-500.&&uWater.y<.5&&vP.z>uWater.x-1.) amb+=(shIrr(vec3(0.,0.,1.))*.17+uSunCol*max(uSunDir.z,0.)*.15)*vec3(.66,.90,1.)*sat(.62-N.z)*(pat==14?1.7*max(open,.62*smoothstep(.02,.16,sky)):open)*exp(-max(vP.z-uWater.x-6.,0.)*.03);
  if(vP.z<uWater.x&&sky>.05){ amb*=exp(-ABS*(uWater.x-vP.z)*.5); }
  c+=dif*(amb+indoor);
  vec3 Rf=reflect(-V,N); vec2 ab=envBRDF(rough,nv); vec3 es=envSpec(Rf,rough); if(uStudio>0.){ float w=.05+rough*.6; vec3 st=vec3(1.05,1.06,1.06)*mix(2.0,3.3,smoothstep(-.5,1.,Rf.z)); st+=vec3(2.6,2.58,2.5)*smoothstep(.35-w,1.,dot(Rf,normalize(V+vec3(.35,0.,.55)))); st+=vec3(3.4,3.35,3.2)*smoothstep(.80-w,.80+w,dot(Rf,normalize(vec3(.75,-.45,.5))))+vec3(1.9,2.,2.1)*smoothstep(.84-w,.84+w,dot(Rf,normalize(vec3(-.7,-.6,.25)))); es=mix(es,st,uStudio); }
  #ifndef MIRROR
   if(rough<.2&&uStudio<.5) es=mix(skyTex(vec3(Rf.xy,max(Rf.z,.0)),1.+rough*14.)*step(0.,Rf.z)+es*step(Rf.z,0.),es,sat(rough*10.-1.));
  #endif
  float op=mix(open,max(open,.72*ao),uStudio),so=sat(pow(nv+op,exp2(-16.*rough-1.))-1.+op); es*=so; if(Rf.z<0.) es*=.75; es+=indoor*(.55+.45*sat(Rf.z*2.))*mix(1.,.6,rough); if(pat==4&&uLamp>0.){ float in_; vec3 ts=tankSees(vL,normalize(mat3(uShipInv)*Rf),rough,in_); es=mix(es,ts*min(uLamp,1.)+es*.06,in_); } if(uWater.y>.5&&vP.z<uWater.x) es=(seaBody()*3.*(.6+.6*sat(Rf.z*.5+.5))+indoor*.10)*so*(1.+3.5*metal)+indoor*metal*(.25+.55*pow(sat(dot(Rf,V)),2.)); c+=es*(F0*ab.x+ab.y)*spec*mix(1.,ao,.5)+emis;
  if(pat==4&&uLamp>.0) c+=tankShine(vL,normalize(mat3(uShipInv)*N),normalize(mat3(uShipInv)*V),rough,base)*min(uLamp,1.)*mix(1.,ao,.6);
  if(uTintK>0.) c=mix(c,uTint*(.25+.75*dot(c,vec3(.33)))+uTint*.12,uTintK);
  float al=1.;
  #ifdef GHOST
   float fr=pow(1.-nv,2.6); al=mix(uOpacity,min(1.,uOpacity*1.6+.5),fr*uGhost); if(pat==4) al*=.8; 
  #endif
  if(uWater.y>.5) c=underFog(c,dist,-V); else c=aerial(c,dist,-V);
  float lm=max(c.r,max(c.g,c.b)),cap2=pat==12||pat==13?60.:14.;
  #ifdef MIRROR
   cap2=min(cap2,5.);
  #endif
  if(!(c.r>=0.&&c.r<1e4&&c.g>=0.&&c.g<1e4&&c.b>=0.&&c.b<1e4)) c=vec3(.12); else if(lm>cap2) c*=cap2/lm; oC=vec4(c,al);
}`;
export function shipMaterial(opt = {}) {
  const u = { uRest: { value: new T.Matrix4() }, uOpacity: { value: 1 }, uGhost: { value: 1 }, uTint: { value: new T.Vector3(1, .5, .1) }, uTintK: { value: 0 }, uDiv: { value: 0 }, uBuild: { value: 1 } }; for (const k in shared) u[k] = shared[k];
  const clip = caps.clip && !!(opt.defines && opt.defines.CUT); return new T.ShaderMaterial({ glslVersion: T.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms: u, defines: { ...opt.defines, ...(clip ? { CLIP: 1 } : {}) }, extensions: { clipCullDistance: clip, multiDraw: false }, side: opt.side ?? T.FrontSide });
}
// depth only, for the sun's shadow
export function depthMaterial() {
  // window glass lets the sun through
  return new T.ShaderMaterial({ glslVersion: T.GLSL3, side: T.DoubleSide, uniforms: { uRest: { value: new T.Matrix4() }, uCut: shared.uCut, uCut2: shared.uCut2, tMat: shared.tMat }, defines: {}, vertexShader: /* glsl */`
in vec4 aBake; uniform sampler2D tMat; uniform mat4 uRest; out vec3 vP; flat out int vGlass; void main(){ vGlass=int(texelFetch(tMat,ivec2(int(aBake.w+.5),1),0).y+.5)==11?1:0; mat4 im=uRest;
#ifdef USE_INSTANCING
im=uRest*instanceMatrix;
#endif
vec4 w=modelMatrix*im*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`, fragmentShader: /* glsl */`precision highp float; in vec3 vP; flat in int vGlass; uniform vec4 uCut,uCut2; layout(location=0) out vec4 o; void main(){
if(vGlass==1) discard;
#ifdef CUT
if(dot(uCut.xyz,vP)>uCut.w) discard; if(uCut2.w>-1e8&&dot(uCut2.xyz,vP)>uCut2.w) discard;
#endif
o=vec4(1.); }` });
}
export function matTexture(table) {
  const n = table.length, d = new Float32Array(n * 2 * 4), c = new T.Color();
  table.forEach((m, i) => { c.setStyle(m.color); d.set([c.r, c.g, c.b, m.rough], i * 4); d.set([m.metal, m.pattern, 0, 0], (n + i) * 4); });
  const t = new T.DataTexture(d, n, 2, T.RGBAFormat, T.FloatType); t.needsUpdate = true; return t;
}
