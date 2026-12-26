// The sea: three tiles of moving waves summed on the graphics card, a surface mesh that follows the camera on a fixed grid, foam along the hull and wake, and the view from below.
import * as T from '../vendor/three.module.js';
import { COMMON, SHADOW } from './glsl.js';
import { shared } from './material.js';
import { base } from './geo.js';
const N = 56, TILES = [430, 73, 12.7];
function waves(hs, tp, dir, seed) {            // wave numbers that fit each tile, amplitudes from a JONSWAP spectrum
  let s = seed; const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
  const wp = 2 * Math.PI / tp, out = []; let m0 = 0; const E = w => { const g = Math.exp(-((w - wp) ** 2) / (2 * (w <= wp ? .07 : .09) ** 2 * wp * wp)); return w ** -5 * Math.exp(-1.25 * (wp / w) ** 4) * 3.3 ** g; };
  for (let w = .2; w < 14; w += .01) m0 += E(w) * .01;
  const cuts = [[2, 26], [6, 30], [6, 34]], tiles = [];
  TILES.forEach((L, t) => {
    const k0 = 2 * Math.PI / L, list = []; const lo = t ? cuts[t - 1][1] * 2 * Math.PI / TILES[t - 1] : cuts[0][0] * k0, hi = cuts[t][1] * k0, seen = new Set(); let guard = 0;
    while (list.length < N && guard++ < 4000) {
      const f = (list.length + rnd()) / N, k = lo * (hi / lo) ** f, a = dir + (rnd() + rnd() + rnd() - 1.5) * (.85 + .95 * Math.min(t, 1.2)), kx = Math.round(k * Math.cos(a) / k0), ky = Math.round(k * Math.sin(a) / k0), key = kx + ',' + ky; if ((!kx && !ky) || seen.has(key)) continue; seen.add(key);
      const kk = Math.hypot(kx, ky) * k0, w = Math.sqrt(9.81 * kk), dk = lo * (hi / lo) ** ((list.length + 1) / N) - lo * (hi / lo) ** (list.length / N), dw = 9.81 / (2 * w) * dk; const amp = Math.sqrt(2 * E(w) / m0 * hs * hs / 16 * dw); list.push([kx, ky, amp, rnd() * 6.283, w]);
    } tiles.push(list);
  }); return tiles;
}
const QUAD = `out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;
export class Sea {
  constructor(renderer, quad) {
    this.r = renderer; this.quad = quad; this.state = { hs: 1.4, tp: 6.5, dir: 1.2 }; const mk = () => { const t = new T.WebGLRenderTarget(256, 256, { count: 2, type: T.HalfFloatType, format: T.RGBAFormat, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, generateMipmaps: true, depthBuffer: false }); t.textures.forEach(x => { x.anisotropy = 8; x.wrapS = x.wrapT = T.RepeatWrapping; x.minFilter = T.LinearMipmapLinearFilter; x.generateMipmaps = true; }); return t; };
    this.tiles = TILES.map(mk); this.data = TILES.map(() => new T.DataTexture(new Float32Array(N * 2 * 4), N, 2, T.RGBAFormat, T.FloatType));
    this.sim = new T.ShaderMaterial({ glslVersion: T.GLSL3, depthTest: false, depthWrite: false, uniforms: { tW: { value: null }, uT: { value: 0 }, uL: { value: 1 } }, vertexShader: QUAD, fragmentShader: /* glsl */`precision highp float; in vec2 vUv; layout(location=0) out vec4 oD; layout(location=1) out vec4 oS; uniform sampler2D tW; uniform float uT,uL;
void main(){ vec3 d=vec3(0.); vec2 s=vec2(0.); float j=0.; for(int i=0;i<${N};i++){ vec4 a=texelFetch(tW,ivec2(i,0),0); float w=texelFetch(tW,ivec2(i,1),0).x; float ph=6.2831853*dot(a.xy,vUv)+a.w-w*uT; float c=cos(ph),n=sin(ph); vec2 k=a.xy*6.2831853/uL; float kl=length(k); d.z+=a.z*c; d.xy-=k/kl*a.z*n; s-=k*a.z*n; j+=kl*a.z*c; } oD=vec4(d,j); oS=vec4(s,s*s); }` });
    this.set(this.state); this.build(); this.time = 0;
  }
  set(o) { Object.assign(this.state, o); const { hs, tp, dir } = this.state, w = waves(Math.max(hs, .02), tp, dir, 77); this.data.forEach((t, k) => { const d = t.image.data; d.fill(0); w[k].forEach((q, i) => { d.set(q.slice(0, 4), i * 4); d[(N + i) * 4] = q[4]; }); t.needsUpdate = true; }); this.waves = w; this.dirty = true; }
  height(x, y, t = this.time) { let h = 0; for (let k = 0; k < 2; k++) for (const [a, b, m, p, w] of this.waves[k]) h += m * Math.cos(6.2831853 * (a * x + b * y) / TILES[k] + p - w * t); return h; }
  step(t) { this.time = t; for (let k = 0; k < 3; k++) { this.sim.uniforms.tW.value = this.data[k]; this.sim.uniforms.uT.value = t; this.sim.uniforms.uL.value = TILES[k]; this.quad(this.sim, this.tiles[k]); } this.dirty = false; }
  build() {
    // nested square grids: cell doubles outward; every ring is snapped to its own cell so that points stay put in the world
    const pos = [], idx = [], n = 48; let v = 0; const LV = 10;
    for (let l = 0; l < LV; l++) for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) { if (l && i >= -n / 2 + 1 && i < n / 2 && j >= -n / 2 + 1 && j < n / 2) continue; pos.push(i, j, l, i + 1, j, l, i + 1, j + 1, l, i, j + 1, l); idx.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.boundingSphere = new T.Sphere(new T.Vector3(), 1e9);
    this.u = { tD0: { value: this.tiles[0].textures[0] }, tD1: { value: this.tiles[1].textures[0] }, tD2: { value: this.tiles[2].textures[0] }, tS0: { value: this.tiles[0].textures[1] }, tS1: { value: this.tiles[1].textures[1] }, tS2: { value: this.tiles[2].textures[1] },
      tScene: { value: null }, tDepth: { value: null }, tMirror: { value: null }, uMirrorM: { value: new T.Matrix4() }, uRes: { value: new T.Vector2() }, uNF: { value: new T.Vector2() }, tHull: { value: null }, tFloor: { value: null }, uSpeed: { value: 0 }, uRun: { value: 0 }, uCenter: { value: new T.Vector2() }, uBase: { value: .5 }, uAmp: { value: 1 }, uMir: { value: 1 }, uDock: { value: 0 }, uCutOn: { value: 0 }, uHole: { value: new T.Vector4() }, uAir: { value: 0 }, tFoam: { value: null }, uFocal: { value: 1.8 } };
    for (const k of ['uSunDir', 'uSunCol', 'uSH', 'tEnv', 'tSky', 'uSkyRange', 'uTime', 'uWater', 'uFogCol', 'uFog', 'tShadow', 'uShadowM', 'uShadowSz', 'uShipInv', 'uCut', 'uCut2', 'tNoise']) this.u[k] = shared[k];
    const HULL = /* glsl */`uniform sampler2D tHull; float halfB(float y,float z){ return texture(tHull,vec2((y+160.)/320.*(1023./1024.)+.5/1024.,(z/28.)*(112./113.)+.5/113.)).r; }
float hullDist(vec3 s){ float b=halfB(s.y,s.z),g=clamp((halfB(s.y+.7,s.z)-halfB(s.y-.7,s.z))/1.4,-1.,1.); return (abs(s.x)-b)/sqrt(1.+g*g); }
// steady waves that a moving ship carries along, in ship axes: bow crest, transverse waves of length 2 pi v2/g, stern hump and the diverging arms
uniform float uSpeed; float shipWave(vec2 p){ float sk=uSpeed/19.5; if(sk<.1) return 0.; float k=sk*sk,lam=64.*max(k,.08),ay=p.y+149.5,d=max(hullDist(vec3(p,11.1)),0.),wx=abs(p.x),st=p.y-146.,q=6.2831853/lam;
 float a0=max(ay,0.); float h=2.1*smoothstep(-6.,2.,ay)*exp(-pow((d-.5-a0*.125)/(1.7+a0*.05),2.))*exp(-a0/36.);
 h+=.46*cos(q*(ay-7.))*exp(-d/22.)*smoothstep(8.,40.,ay)*smoothstep(312.,280.,ay);
 h+=st>-10.?(.95*cos(q*(st-15.))*exp(-pow(wx/(17.+max(st,0.)*.07),2.))*exp(-max(st,0.)/210.))*smoothstep(-10.,8.,st):0.;
 float x1=ay*.33,g1=exp(-pow((wx-23.-x1)/(7.+a0*.06),2.))*smoothstep(26.,90.,ay)*exp(-a0/420.); h+=.42*g1*cos(q*1.5*(ay*.816+wx*.578));
 float s0=max(st,0.),g2=exp(-pow((wx-16.-s0*.33)/(6.+s0*.06),2.))*smoothstep(4.,40.,st)*exp(-s0/380.); h+=.40*g2*cos(q*1.5*(st*.816+wx*.578)+1.);
 return h*k; }`;
    const vs = /* glsl */`precision highp float; uniform sampler2D tD0,tD1,tD2; uniform vec2 uCenter; uniform float uBase,uAmp,uRun; uniform vec4 uWater; uniform mat4 uShipInv; out vec3 vP; out vec2 vQ; out float vH;
` + HULL + /* glsl */`
void main(){ float c=uBase*exp2(position.z); vec2 o=floor(uCenter/(c*2.))*c*2.; vec2 q=o+position.xy*c; 
 // close the seam to the next ring: outer edge points of a ring sit on the coarse grid
 float ce=c; vec2 a=abs(position.xy); if(max(a.x,a.y)>=48.){ ce=c*2.; vec2 g=q/(c*2.); vec2 f=floor(g+.5)*c*2.; q=(abs(position.x)>=48.)?vec2(q.x,f.y):vec2(f.x,q.y); }
 vec2 w=q+vec2(0.,-uRun); float d=length(q-cameraPosition.xy); float l0=max(0.,log2(ce/1.7)),l1=max(0.,log2(ce/.285)); vec3 D=textureLod(tD0,w/${TILES[0]}.,l0).xyz*exp(-d/9000.)+textureLod(tD1,w/${TILES[1]}.,l1).xyz*exp(-d/900.)+(ce<.4?textureLod(tD2,w/float(${TILES[2]}),max(0.,log2(ce/.05))).xyz*exp(-d/60.):vec3(0.)); D*=uAmp; vQ=q; vH=D.z; if(uSpeed>1.5&&d<1500.) D.z+=shipWave((uShipInv*vec4(q,uWater.x,1.)).xy); vP=vec3(q+D.xy*.85,uWater.x+D.z); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
    const fs = COMMON + SHADOW + HULL + /* glsl */`
in vec3 vP; in vec2 vQ; in float vH; layout(location=0) out vec4 oC; uniform sampler2D tD0,tD1,tD2,tS0,tS1,tS2,tScene,tDepth,tMirror,tNoise,tFoam; uniform mat4 uMirrorM,uShipInv; uniform vec2 uRes,uNF; uniform float uFocal,uRun,uAmp,uMir,uCutOn,uAir; uniform vec4 uCut,uCut2,uHole;
float ro_(vec2 v){ return sqrt(clamp(v.x+v.y,0.,.3)); }
float viewZ(float d){ return uNF.x*uNF.y/((uNF.y-uNF.x)*d-uNF.y); }
void main(){
  if(uHole.w>.5&&abs(vP.x)<uHole.x&&vP.y>uHole.y&&vP.y<uHole.z) discard;
  if(uCutOn>.5){ if(dot(uCut.xyz,vP)>uCut.w) discard; if(uCut2.w>-1e8&&dot(uCut2.xyz,vP)>uCut2.w) discard; }
  vec3 sp=(uShipInv*vec4(vP,1.)).xyz; float hd=hullDist(sp); if(sp.z<27.&&hd<-.35) discard;
  vec2 w=vQ+vec2(0.,-uRun); vec3 V=cameraPosition-vP; float dist=length(V); V/=dist; bool below=uWater.y>.5;
  vec4 s0=texture(tS0,w/${TILES[0]}.),s1=texture(tS1,w/${TILES[1]}.),s2=texture(tS2,w/float(${TILES[2]})); vec2 w3=w*mat2(.8,.6,-.6,.8); vec4 s3=texture(tS2,w3/4.3+uTime*.02);
  float f1=exp(-dist/2600.),f2=exp(-dist/420.),f3=exp(-dist/90.)*.42; vec2 s=(s0.xy+s1.xy*f1+s2.xy*f2+s3.xy*f3)*uAmp; vec2 v=max(s0.zw-s0.xy*s0.xy,0.)+max(s1.zw-s1.xy*s1.xy*f1*f1,0.)+max(s2.zw-s2.xy*s2.xy*f2*f2,0.)+max(s3.zw*.18-s3.xy*s3.xy*f3*f3,0.); v*=uAmp*uAmp; float mp=length(fwidth(w)); { float f4=exp(-dist/16.)*.34; vec4 s4=texture(tS2,w*mat2(.34,.94,-.94,.34)/1.61-uTime*.031); s+=s4.xy*f4*uAmp; } v+=vec2(.0075,.0062);
  if(uSpeed>1.5&&dist<1600.){ float e=.5+dist*.003; float h0=shipWave(sp.xy); s+=clamp(vec2(shipWave(sp.xy+vec2(e,0.))-h0,shipWave(sp.xy+vec2(0.,e))-h0)/e,-.7,.7); }
  // calmer water in the lee and in the wake, disturbed close to the plates
  float jac=1.-(texture(tD0,w/${TILES[0]}.).w*1.1+texture(tD1,w/${TILES[1]}.).w*1.1)*uAmp*.85; float n1=texture(tNoise,w*.043).r,n2=texture(tNoise,w*.19+.3).g,n3=texture(tNoise,w*.71).g; float fo=smoothstep(.79,.60,jac)*sat(n2*2.1-.35)*mix(smoothstep(.44,.64,texture(tNoise,w*.027+.6).b*.6+n1*.4),1.,uWater.w);
  if(uWater.w>.5){ vec2 wd=vec2(dot(w,vec2(.362,.932)),dot(w,vec2(-.932,.362))); float st=texture(tNoise,vec2(wd.x*.0065+n1*.02,wd.y*.075)).b,st2=texture(tNoise,vec2(wd.x*.021,wd.y*.21+.4)).r; fo+=smoothstep(.56,.80,st*.7+st2*.42)*sat(n2*1.7-.25)*.62*(.35+.65*smoothstep(1.02,.80,jac)); }
  float sk=uSpeed/19.5; float hug=smoothstep(1.7+2.*n1,0.,hd); float line=hug*(.30+.5*sk); 
  // bow wave and the foam that runs aft along the sides
  float bow=-149.5; float ay=sp.y-bow; float along=ay+(-uRun+uTime*0.)*0.; float a1=max(ay,0.); float side=smoothstep(4.2+a1*.030,.0,hd)*smoothstep(-3.,6.,ay)*smoothstep(360.,60.,ay); float bw=exp(-pow((hd-.5-a1*.125)/(1.3+a1*.035),2.))*smoothstep(-5.,4.,ay)*exp(-a1/48.); 
  float stern=sp.y-146.; float wx=abs(sp.x); float wk=smoothstep(19.+stern*.055,9.+stern*.03,wx)*smoothstep(-6.,4.,stern)*exp(-max(stern,0.)/420.); float streak=texture(tNoise,vec2(w.x*.06,w.y*.011)).b; float edge=exp(-pow((wx-17.-stern*.05)/(3.+stern*.012),2.))*smoothstep(0.,20.,stern)*exp(-max(stern,0.)/600.);
  fo+=sk*sk*(side*.62*sat(n1*1.3+.25)+bw*1.05+wk*(.30+.75*streak)*(.75+.5*n1)+edge*.42*sat(n1*2.-.3)); fo+=line*.55*sat(n1*1.6); fo+=uAir*smoothstep(7.,0.,hd)*smoothstep(-110.,-60.,sp.y)*sat(n2*2.-.6)*.5;
  s*=1.-.45*sat(wk*sk+hug*.2); v+=.008*sat(wk*sk); fo=sat(fo);
  { vec2 fw=w+s*1.4; float A=mix(texture(tFoam,fw/23.).r,texture(tFoam,fw*mat2(.31,.95,-.95,.31)/37.+.17).r,smoothstep(.36,.62,texture(tNoise,w*.0083+.21).r)),B=texture(tFoam,fw*mat2(.8,.6,-.6,.8)/6.1+.3).r,C=texture(tFoam,fw*mat2(-.45,.89,-.89,-.45)/2.3+.6).r,near=1.-smoothstep(.02,.16,mp),fine=1.-smoothstep(.006,.05,mp),wd=.15+mp*.5; float L=A*(1.-.42*near)+B*.42*near; L+=(C-.5)*.16*fine; float lace=smoothstep(1.-fo-wd,1.-fo+wd,L)*smoothstep(.0,.05,fo); lace*=mix(.86,(.42+.72*B)*(.80+.34*C),near); fo=mix(lace,fo*.8,smoothstep(.35,2.2,mp)); } 
  vec3 N=normalize(vec3(-s,1.)); float up=1.; if(below) N=-N;
  float nv=dot(N,V); if(nv<.02){ N=normalize(N+V*(.02-nv)); nv=.02; } 
  vec2 uv=gl_FragCoord.xy/uRes; float zs=viewZ(texture(tDepth,uv).r); float zw=viewZ(gl_FragCoord.z); 
  if(below){ // seen from under water: a round window of sky, dark mirror outside it
    N=normalize(vec3(N.xy*.62,N.z)); vec3 I=-V; float ci=clamp(dot(V,N),0.,1.),s2=1.777*(1.-ci*ci); float sf=.05+ro_(v)*.55; float F=mix(.02+.98*pow(sat(1.-sqrt(max(1.-s2,0.))),5.),1.,smoothstep(1.-sf*1.6,1.+sf*.5,s2)); float k1=1.333*ci-sqrt(max(1.-s2,.02)); vec3 Tr=normalize(1.333*I+k1*N); vec3 up3=skyTex(vec3(Tr.xy,max(Tr.z,.02)),2.5); float sg=pow(sat(dot(Tr,uSunDir)),260.); up3+=uSunCol*sg*9.; float wv=dot(N.xy,normalize(uSunDir.xy+1e-4));
    vec3 deep=seaBody()*.9; deep*=1.+.9*wv; vec3 c=mix(up3*vec3(.55,.86,.92),deep,F); { vec2 q=w+N.xy*.8; float t1=texture(tFoam,q/11.).r,t2=texture(tNoise,q*.11).g,t3=texture(tFoam,q/3.1+.4).r; float den=sat(.15+.75*t1*t2*2.+.35*(t3-.4)); c=mix(c,vec3(.62,.86,.90)*shIrr(vec3(0,0,1))*(.34+.62*den),fo*(.42+.40*den)); } oC=vec4(underFog(c,dist,-V),1.); return; }
  float R=.02+.98*pow(1.-nv,5.)/(1.+22.*sqrt(v.x+v.y)*(1.-nv)); R=min(R,1.); vec3 r=reflect(-V,N); r.z=abs(r.z)+.004; float ro=sqrt(clamp(v.x+v.y,0.,.3)); vec3 sky; { /* the slopes too small to see one by one spread the reflection over a tall patch of sky */ vec3 r0=normalize(vec3(r.xy,r.z+ro*.55)),su=vec3(0.,0.,1.)-r0*r0.z,sv=normalize(vec3(-r0.y,r0.x,0.)+vec3(1e-5)); float sl=clamp(log2(float(textureSize(tSky,0).x)/6.28*ro*.62),3.4,6.4); vec3 g=vec3(0.); float gw=0.; for(int i=0;i<5;i++){ float t=(float(i)-2.)*.5; float k=exp(-1.4*t*t); vec3 q=normalize(r0+su*t*ro*1.7+sv*(i==1||i==3?ro*.55*(float(i)-2.):0.)); q.z=abs(q.z)+.002; g+=min(skyTex(q,sl),vec3(12.))*k; gw+=k; } sky=g/gw; } 
  if(uMir>.5){ // the ship's image, drawn out downwards by the slopes too small to see one by one
    vec4 mq=uMirrorM*vec4(vP.xy+N.xy*min(14.,3.+dist*.03),uWater.x,1.); vec2 mu=mq.xy/mq.w*.5+.5; float sp1=min(.42,ro*1.5*uFocal*(1.+uWater.w)),lo=clamp(log2(sp1*uRes.y*.5*.30),.5,5.5); vec4 m=vec4(0.); for(int i=0;i<5;i++){ float t=(float(i)+.5)/5.; float k=exp(-2.2*t*t); vec2 q=mu+vec2((float(i&1)-.5)*sp1*.05,-(t*1.25-.18)*sp1); m+=vec4(textureLod(tMirror,vec2(q.x,clamp(q.y,0.,.999)),lo))*k; }
    m/=2.88; float cov=sat(m.a); sky=mix(sky,min(m.rgb/max(m.a,.02),vec3(30.)),cov*mix(.86,.20,uWater.w)); }
  float sh=shadowAt(vP+vec3(0.,0.,.15),vec3(0.,0.,1.),1.); vec3 H=normalize(uSunDir+V); vec3 h=H/max(H.z,.01); vec2 hs=h.xy-(-s)*1.; float vx=v.x+.0011,vy=v.y+.0011; float P=exp(-.5*(hs.x*hs.x/vx+hs.y*hs.y/vy))/(2.*PI*sqrt(vx*vy)); float spec=P*(.02+.98*pow(1.-sat(dot(V,H)),5.))/(4.*pow(max(H.z,.05),4.)*max(nv,.06)); spec*=mix(1.,.30,smoothstep(.25,.62,uSunDir.z)); /* a high sun makes a wide patch: held back so that the waves in it stay visible */ spec=spec/(1.+spec*.55)+min(max(spec-2.,0.),40.)*.06; vec3 sun=uSunCol*spec*sat(uSunDir.z*6.)*sh;
  // light coming back out of the water, with what lies just below the surface
  float th=max(zw-zs,0.); vec2 off=N.xy*.05*sat(th*.25)/(1.+dist*.012); vec2 uv2=clamp(uv+off,vec2(.001),vec2(.999)); float z2=viewZ(texture(tDepth,uv2).r); if(z2>zw){uv2=uv;z2=zs;} { vec2 bu=uv2; float bz=z2; for(int i=0;i<4;i++){ vec2 q=uv2+(vec2(float(i&1),float(i>>1))*2.-1.)*.85/uRes; float z=viewZ(texture(tDepth,q).r); if(z<zw&&z>bz+.4){bz=z;bu=q;} } uv2=bu; z2=bz; } float path=max(zw-z2,0.)*(dist/max(-zw,.01)); vec3 body=seaBody()*(1.+.5*sat(vH*.35+.2)*vec3(.3,1.,.8)); body*=mix(.72,1.,sh); 
  vec3 below3=texture(tScene,uv2).rgb; vec3 tr=exp(-(vec3(.66,.115,.078)+.19*mix(1.,3.,uWater.z))*path); vec3 w3c=below3*tr+body*(1.-tr); if(path>150.) w3c=body;
  // foam under the surface makes it milky green
  float milk=sat((side*sk+wk*sk*.9+line*.4)*1.1); w3c=mix(w3c,body*2.6+vec3(.01,.05,.05)*shIrr(vec3(0,0,1)),milk*.6);
  vec3 c=mix(w3c,sky,R)+sun; vec3 fi=shIrr(normalize(N+vec3(0.,0.,1.))); fi=mix(vec3(dot(fi,vec3(.3,.55,.15))),fi,.42); vec3 fc=vec3(.71,.74,.75)*(fi+uSunCol/PI*sat(dot(N,uSunDir)*.7+.3)*sh); c=mix(c,fc,sat(fo)*.92);
  c=aerial(c,dist,-V); oC=vec4(min(c,vec3(60.)),1.); }`;
    this.mat = new T.ShaderMaterial({ glslVersion: T.GLSL3, uniforms: this.u, vertexShader: vs, fragmentShader: fs, side: T.DoubleSide }); this.mesh = new T.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
    // the cut face of the water on a section plane
    const cg = new T.PlaneGeometry(2, 2); this.cutU = { uM: { value: new T.Matrix4() }, uCut2: shared.uCut2 }; for (const k in this.u) this.cutU[k] = this.cutU[k] || this.u[k];
    this.cutMat = new T.ShaderMaterial({ glslVersion: T.GLSL3, transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: this.cutU, vertexShader: /* glsl */`out vec3 vP; uniform mat4 uM; void main(){ vec4 w=uM*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`, fragmentShader: COMMON + HULL + /* glsl */`in vec3 vP; layout(location=0) out vec4 oC; uniform mat4 uShipInv; uniform sampler2D tD0,tD1,tFloor; uniform float uAmp,uRun; uniform mat4 uM; uniform vec4 uCut2,uHole; void main(){ if(uCut2.w>-1e8&&dot(uCut2.xyz,vP)>uCut2.w) discard; if(uHole.w>.5){ bool din=abs(vP.x)<uHole.x&&vP.y>uHole.y&&vP.y<uHole.z; float top=din?-2.6:11.6; if(vP.z>top) discard; vec2 q=abs(uM[2].x)>.5?vP.yz:vP.xz; float n=hash12(floor(q*vec2(1.6,2.4)))*.5+hash12(floor(q*vec2(.5,.9)+7.))*.5; float dp=top-vP.z; vec3 c=mix(vec3(.17,.135,.095),vec3(.115,.105,.095),smoothstep(3.,16.,dp+n*2.))*(.82+.34*n); c*=shIrr(vec3(0.,0.,1.))*.75+uSunCol*.16; oC=vec4(aerial(c,length(cameraPosition-vP),vec3(0.)),1.); return; } vec2 w=vP.xy+vec2(0.,-uRun); float e=(textureLod(tD0,w/${TILES[0]}.,1.).z+textureLod(tD1,w/${TILES[1]}.,1.).z)*uAmp; float d=uWater.x+e-vP.z; if(d<0.) discard; vec3 s=(uShipInv*vec4(vP,1.)).xyz; { float fl=texture(tFloor,vec2((s.y+160.)/320.*(1023./1024.)+.5/1024.,abs(s.x)/24.*(63./64.)+.5/64.)).r; if(s.z<27.&&s.z>0.&&(abs(s.z-fl)<.7?s.z>fl:hullDist(s)<0.)) discard; } vec3 c=seaBody()*mix(1.1,3.2,exp(-d/14.)); float l=1.-smoothstep(.05,.05+fwidth(d)*2.,d); c=mix(c,vec3(.75,.9,1.)*shIrr(vec3(0,0,1)),l*.6); oC=vec4(c,mix(.87,1.,smoothstep(8.,22.,d))); }` });
    this.cut = new T.Mesh(cg, this.cutMat); this.cut.frustumCulled = false; this.cut.renderOrder = 6; this.cut.visible = false;
  }
  async load() { const ft = await new T.TextureLoader().loadAsync(base + 'tex/foam.jpg'); ft.wrapS = ft.wrapT = T.RepeatWrapping; ft.colorSpace = T.NoColorSpace; ft.anisotropy = 8; this.u.tFoam.value = ft; const b = await (await fetch(base + 'tex/hull-relief.bin')).arrayBuffer(), a = new Int16Array(b), f = new Float32Array(a.length); for (let i = 0; i < a.length; i++) f[i] = a[i] / 100; const h = new Uint16Array(f.length); for (let i = 0; i < f.length; i++) h[i] = T.DataUtils.toHalfFloat(f[i]); const t = new T.DataTexture(h, 1024, 113, T.RedFormat, T.HalfFloatType); t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; this.u.tHull.value = t; const fb = new Int16Array(await (await fetch(base + 'tex/hull-floor.bin')).arrayBuffer()), fh = new Uint16Array(fb.length); for (let i = 0; i < fb.length; i++) fh[i] = T.DataUtils.toHalfFloat(fb[i] / 500); const q = new T.DataTexture(fh, 1024, 64, T.RedFormat, T.HalfFloatType); q.minFilter = q.magFilter = T.LinearFilter; q.needsUpdate = true; this.u.tFloor.value = q; }
}
