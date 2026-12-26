// Deck flood lights and navigation lights (the five of rule 23, each with its own arc): a small bright disc with a soft halo at every lamp, drawn into the picture and into the mirror in the water.
import * as T from '../vendor/three.module.js';
import { shared } from './material.js';
import { getJSON } from './geo.js';
const COL = [[1, .93, .80], [1, .10, .05], [.12, 1, .42]];
export async function deckLights(e) {
  const d = await getJSON('geo/lights.json'), all = [...d.flood.map(q => [...q, 1, -2]), ...d.nav.map(q => [...q.slice(0, 7), .8, Math.cos(q[7] * Math.PI / 180)])];
  const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const P = [], D = [], C = [], A = [];
  for (const q of all) { P.push(q[0], q[1], q[2]); D.push(q[3], q[4], q[5]); C.push(...COL[q[6]].map(x => x * q[7])); A.push(q[8]); }
  g.setAttribute('aP', new T.InstancedBufferAttribute(new Float32Array(P), 3)); g.setAttribute('aD', new T.InstancedBufferAttribute(new Float32Array(D), 3)); g.setAttribute('aC', new T.InstancedBufferAttribute(new Float32Array(C), 3)); g.setAttribute('aA', new T.InstancedBufferAttribute(new Float32Array(A), 1)); g.instanceCount = all.length;
  const u = { uK: { value: 0 }, uShip: { value: e.ship.matrix }, uCut: shared.uCut, uCut2: shared.uCut2, uPx: { value: .001 } };
  const m = new T.Mesh(g, new T.ShaderMaterial({ glslVersion: T.GLSL3, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.OneFactor, blendDstAlpha: T.OneFactor, uniforms: u, vertexShader: /* glsl */`in vec3 aP,aD,aC; in float aA; uniform mat4 uShip; uniform vec4 uCut,uCut2; uniform float uK,uPx; out vec2 vU; out vec3 vC;
void main(){ vec4 w=uShip*vec4(aP,1.); vec4 v=viewMatrix*w; float d=length(v.xyz); vec3 a=mat3(viewMatrix)*mat3(uShip)*aD; vec2 hd=normalize((inverse(uShip)*vec4(cameraPosition,1.)).xy-aP.xy); float f=aA>-1.5?smoothstep(aA-.05,aA+.05,dot(hd,aD.xy)):smoothstep(-.15,.75,dot(a,-v.xyz/d)); float s=max(.85,d*uPx*5.); 
 if((uCut.w<1e8&&dot(uCut.xyz,w.xyz)>uCut.w)||(uCut2.w>-1e8&&dot(uCut2.xyz,w.xyz)>uCut2.w)) f=0.; vU=position.xy; vC=aC*uK*(aA>-1.5?f:.10+.90*f)*pow(.85/s,.35); v.xyz-=v.xyz/d*min(.4,d*.2); v.xy+=position.xy*s; gl_Position=projectionMatrix*v; if(f<=.001) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: /* glsl */`precision highp float; in vec2 vU; in vec3 vC; layout(location=0) out vec4 o; void main(){ float r2=dot(vU,vU); if(r2>1.) discard; float k=1.-r2; vec3 c=vC*(9.*exp(-r2*55.)+.055/(r2+.035)*k*k); o=vec4(c,clamp(max(c.r,max(c.g,c.b))*.05,.001,1.)); }` }));
  m.frustumCulled = false; e.glow = m; e.glowScene = new T.Scene(); e.glowScene.add(m); m.visible = false;
  e.glowOn = on => { const k = on ? e.glowK || 0 : 0; m.visible = k > 0; u.uK.value = k; u.uPx.value = 2 * Math.tan(e.cam.fov * Math.PI / 360) / Math.max(1, e.H); };
}
