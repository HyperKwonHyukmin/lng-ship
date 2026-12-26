// Shader pieces shared by the ship, the sea and the sky. World: z up, bow at -y, metres.
export const COMMON = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray; precision highp sampler2DShadow;
#define PI 3.14159265359
uniform vec3 uSunDir, uSunCol; uniform vec3 uSH[9]; uniform sampler2DArray tEnv; uniform sampler2D tSky; uniform vec4 uSkyRange; // max, min, exposure, rotation
uniform float uTime; uniform vec4 uWater;      // level, under water 0/1, turbidity, heavy weather 0/1
uniform vec3 uFogCol; uniform float uFog;
float sat(float x){return clamp(x,0.,1.);} vec3 sat3(vec3 x){return clamp(x,0.,1.);}
float hash12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 rotZ(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(c*p.x-s*p.y,s*p.x+c*p.y);}
vec3 shIrr(vec3 n){ n.xy=rotZ(n.xy,-uSkyRange.w); return max(uSH[0]*.282095+.488603*(uSH[1]*n.y+uSH[2]*n.z+uSH[3]*n.x)+1.092548*(uSH[4]*n.x*n.y+uSH[5]*n.y*n.z+uSH[7]*n.x*n.z)+uSH[6]*.315392*(3.*n.z*n.z-1.)+uSH[8]*.546274*(n.x*n.x-n.y*n.y),vec3(0.)); }
vec3 skyTex(vec3 d,float lod){ d.xy=rotZ(d.xy,-uSkyRange.w); vec2 uv=vec2(atan(d.y,d.x)/(2.*PI)+.5, 1.-acos(clamp(d.z,0.,1.))/(PI*.5)); vec3 q=textureLod(tSky,vec2(uv.x,max(uv.y,.0012)),lod).rgb; return (exp2(q*log2(1.+uSkyRange.x/uSkyRange.y))-1.)*uSkyRange.y; }
vec3 envLayer(vec3 d,float l){ vec2 uv=vec2(atan(d.y,d.x)/(2.*PI)+.5,acos(clamp(d.z,-1.,1.))/PI); return textureLod(tEnv,vec3(uv,l),0.).rgb; }
// reflected sky for a roughness, from the prefiltered layers
vec3 envSpec(vec3 d,float r){ vec3 e=d; e.xy=rotZ(e.xy,-uSkyRange.w); float x=r<.22?(r-.12)/.10:r<.34?1.+(r-.22)/.12:r<.48?2.+(r-.34)/.14:r<.64?3.+(r-.48)/.16:r<.82?4.+(r-.64)/.18:5.+(r-.82)/.18; x=clamp(x,0.,6.); float i=floor(x); return mix(envLayer(e,i),envLayer(e,min(i+1.,6.)),x-i); }
vec2 envBRDF(float r,float nv){ const vec4 c0=vec4(-1.,-.0275,-.572,.022),c1=vec4(1.,.0425,1.04,-.04); vec4 q=r*c0+c1; float a=min(q.x*q.x,exp2(-9.28*nv))*q.x+q.y; return vec2(-1.04,1.04)*a+q.zw; }
float ggx(float nh,float a){float a2=a*a;float d=nh*nh*(a2-1.)+1.;return a2/(PI*d*d);}
float smithV(float nl,float nv,float a){float a2=a*a;return .5/(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2)+1e-5);}
const vec3 ABS=vec3(.32,.072,.046);           // light lost per metre in clear sea water
vec3 seaBody(){ return mix(vec3(.0035,.0165,.0275),vec3(.0042,.0092,.0112),uWater.w)*(shIrr(vec3(0.,0.,1.))*3.1+uSunCol*max(uSunDir.z,0.)*.9)*mix(vec3(1.),vec3(1.6,1.5,.95),uWater.z); }
vec3 veil(vec3 dir){ return seaBody()*mix(.14,2.1,pow(sat(dir.z*.5+.56),1.25)); }
vec3 underFog(vec3 c,float d,vec3 dir){ d*=.023; vec3 k=ABS*mix(.42,1.,uWater.z); vec3 w=veil(dir); return c*exp(-k*d)+w*(1.-exp(-(k*.55+.012)*d)); }
vec3 aerial(vec3 c,float d,vec3 dir){ float f=1.-exp(-max(d-300.,0.)*uFog); return mix(c,uFogCol,f); }
`;
export const SHADOW = /* glsl */`
uniform sampler2DShadow tShadow; uniform mat4 uShadowM; uniform vec4 uShadowSz; // 1/w,1/h, world texel, on
const vec2 VG[12]=vec2[12](vec2(.204,0.),vec2(-.261,.239),vec2(.04,-.455),vec2(.329,.426),vec2(-.602,-.107),vec2(.561,-.355),vec2(-.193,.71),vec2(-.324,-.722),vec2(.733,.369),vec2(-.791,.228),vec2(.391,-.823),vec2(.263,.94));
float shadowAt(vec3 p,vec3 n,float nl){
  if(uShadowSz.w<.5) return 1.;
  vec4 s=uShadowM*vec4(p+n*uShadowSz.z*(1.2+1.6*(1.-nl)),1.); vec3 q=s.xyz/s.w*.5+.5; if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.)))) return 1.;
  float a=0.; vec2 r=uShadowSz.xy*1.9; for(int i=0;i<12;i++) a+=texture(tShadow,vec3(q.xy+VG[i]*r,q.z-.00006)); return a/12.;
}`;
