// The ship as a set of parts that can be hidden, faded, moved and picked.
import * as T from '../vendor/three.module.js';
import { shared, shipMaterial, matTexture } from './material.js';
import { getJSON, getBytes, gunzip, decode } from './geo.js';
const D = Math.PI / 180, V = (a) => new T.Vector3(...a);
export const JOINTS = {
  radar_low: { at: [0, 99.9, 52.04], ax: [0, 0, 1] }, radar_high: { at: [0, 100.1, 55.04], ax: [0, 0, 1] },
  boat_out_port: { sl: 1, ax: [1, 0, 0], lim: [0, 6.2] }, boat_down_port: { sl: 1, ax: [0, 0, -1], lim: [0, 30], on: 'boat_out_port' }, boat_out_stbd: { sl: 1, ax: [-1, 0, 0], lim: [0, 6.2] }, boat_down_stbd: { sl: 1, ax: [0, 0, -1], lim: [0, 30], on: 'boat_out_stbd' },
  propeller_turn_port: { at: [9.5, 136.05, 4.8], ax: [0, 1, 0] }, propeller_turn_stbd: { at: [-9.5, 136.05, 4.8], ax: [0, 1, 0] }, rudder_port_turn: { at: [9.5, 141.3, 11], ax: [0, 0, 1], lim: [-35, 35] }, rudder_stbd_turn: { at: [-9.5, 141.3, 11], ax: [0, 0, 1], lim: [-35, 35] },
  engine_crane_travel: { sl: 1, ax: [0, 1, 0], lim: [-7.5, 7.5] }, engine_crane_trolley: { sl: 1, ax: [1, 0, 0], lim: [-12.5, 12.5], on: 'engine_crane_travel' }, thruster_turn: { at: [.7, -128.5, 4.9], ax: [1, 0, 0] },
  crane_slew_port: { at: [9.6, 14.6, 42.3], ax: [0, 0, 1], lim: [-170, 0] }, crane_luff_port: { at: [9.6, 15.7, 43.8], ax: [1, 0, 0], lim: [0, 70], on: 'crane_slew_port' }, crane_slew_stbd: { at: [-9.6, 14.6, 42.3], ax: [0, 0, 1], lim: [0, 170] }, crane_luff_stbd: { at: [-9.6, 15.7, 43.8], ax: [1, 0, 0], lim: [0, 70], on: 'crane_slew_stbd' },
  anchor_out_port: { sl: 1, ax: [.698, -.4886, -.5235], lim: [0, 8] }, anchor_out_stbd: { sl: 1, ax: [-.698, -.4886, -.5235], lim: [0, 8] }, hatch_open: { at: [0, -110.55, 27.37], ax: [1, 0, 0], lim: [-110, 0] },
};
for (const k in JOINTS) JOINTS[k].v = 0;
for (const k of ['arm_in', 'arm_out', 'arm_tip', 'falls_port', 'falls_stbd', 'ram_port', 'ram_stbd', 'rod_port', 'rod_stbd', 'goliath_trolley', 'goliath_hook', 'goliath_rope']) JOINTS[k] = { v: 0, mx: new T.Matrix4() };
// the yard's gantry crane: height where the ropes leave the trolley, and where they enter the hook block above the lifting point
const GANTRY = { top: 115.1, block: 4 };
// plates that stand behind a skin: seen nearly edge-on, their depth runs so steeply within one pixel that they would show through it. They are set back by that slope
// letters and marks lie 10 mm proud of the plating; from afar the plating is drawn with fewer facets and would swallow them
const SIGN = /^(ship_signs|bow_name)/;
const BEHIND = /^(web_frames|tight_frames|trunk_frames|end_frames)/;
const ARM = { x: -33.6, z: 36.2, l1: 9.6, l2: 10.2, stow: [97, -81] }, FIX = /^(jetty|arms|store|moor|dock|goliath|quay|crew_dock)/, SHEAR = /^(moor_|quaylines|jetty_plank)/;
export class Ship {
  constructor(engine) { this.e = engine; this.parts = []; this.by = {}; this.joints = JOINTS; this.jm = {}; this.explode = 0; this.ready = {}; this.done = {}; this.failed = {}; this.crane(44, 94); }
  async load(prog) {
    this.ixp = getJSON('geo/index.json'); const ix = this.ix = await this.ixp; shared.tMat.value = matTexture(ix.mats); this.total = Object.values(ix.files).reduce((a, f) => a + f[0], 0); this.got = 0; this.geo = []; this.bin = {};
    for (const p of ix.parts) { const q = { ...p, meshes: [], fix: FIX.test(p.id), state: { op: 1, show: true, tint: 0 }, off: new T.Vector3(), x: new T.Matrix4(), box: new T.Box3() }; for (const it of p.items) { const h = ix.geos[it.g], b = new T.Box3(V(h.lo), V(h.hi)); if (!it.m) q.box.union(b); else for (const m of it.m) q.box.union(b.clone().applyMatrix4(mat(m))); } q.c = q.box.getCenter(new T.Vector3()); const rm = /^crane_(ram|rod)_(port|stbd)/.exec(q.id); if (rm) q.joint = rm[1] + '_' + rm[2]; if (/^falls_(port|stbd)$/.test(q.id)) { q.joint = q.id; q.fine = true; } if (/^goliath_/.test(q.id)) { q.joint = q.id; q.fine = q.id === 'goliath_rope'; } if (SHEAR.test(q.id)) q.shear = [q.box.min.x, q.box.max.x]; this.parts.push(q); this.by[q.id] = q; q.k = this.parts.length; }
    // two parts of one name are told apart by their side
    for (const q of this.parts) { const side = /_(port|stbd)$/.exec(q.id); if (side && !/[좌우]현/.test(q.title) && this.parts.some(o => o !== q && o.title.replace(/[좌우]현, /, '') === q.title)) { const n = side[1] === 'port' ? '좌현' : '우현', i = q.title.indexOf(' ('); q.title = i < 0 ? `${q.title} (${n})` : q.title.slice(0, i) + ` (${n}, ` + q.title.slice(i + 2); } }
    this.prog = prog; await this.file('a'); return this;
  }
  // a file that failed is forgotten, so that the next request tries again
  file(k) { return this.ready[k] || (this.ready[k] = this._file(k).then(() => { this.done[k] = true; delete this.failed[k]; this.onfile && this.onfile(k); }, x => { delete this.ready[k]; this.failed[k] = true; this.onfail && this.onfail(k); throw x; })); }
  async _file(k) {
    await this.ixp; if (!this.ix.files[k]) return; const z = await getBytes(`geo/${k}.bin?${this.ix.files[k][0]}`, n => { this.got += n; this.prog && this.prog(this.got, this.total, k); }); const f = await gunzip(z); let t = performance.now();
    for (const p of this.parts) if (p.b === k) { this.make(p, f); if (performance.now() - t > 24) { await new Promise(r => setTimeout(r)); t = performance.now(); } } this.e.shadowDirty = true;
  }
  make(p, f) {
    const mat0 = p.mat = shipMaterial(); mat0.uniforms.uTint.value = new T.Vector3(1, .45, .12);
    for (const it of p.items) {
      const h = this.ix.geos[it.g], g = this.geo[it.g] || (this.geo[it.g] = decode(h, f)), deq = g.userData.deq, ms = it.m ? it.m.map(mat) : [new T.Matrix4()]; const m = new T.InstancedMesh(g, mat0, ms.length), b = new T.Box3(); ms.forEach((M, i) => { m.setMatrixAt(i, M.clone().multiply(deq)); b.union(g.userData.box.clone().applyMatrix4(M)); }); m.boundingSphere = b.getBoundingSphere(new T.Sphere()); m.boundingBox = b; m.matrixAutoUpdate = false; m.userData.part = p; m.onBeforeRender = this.idHook; m.onAfterRender = this.clipOff; this.e.ship.add(m); p.meshes.push(m);
    }
    this.apply(p);
  }
  idHook(r, s, c, g, m) { if (m.defines && m.defines.CLIP) { const gl = r.getContext(); gl.enable(0x3000); gl.enable(0x3001); } if (m.uniforms.uId) { m.uniforms.uId.value = this.userData.part.k; m.uniformsNeedUpdate = true; } }
  setJoint(n, v) { const j = JOINTS[n]; if (!j) return; if (j.lim) v = Math.min(j.lim[1], Math.max(j.lim[0], v)); if (j.v !== v) { j.v = v; this.moved = true; } }
  // put the gantry's trolley at x and its lifting point at height z; the ropes stretch between
  crane(x, z) {
    const w = x.toFixed(3) + '|' + z.toFixed(3); if (this.craneAt === w) return; this.craneAt = w; const M = T.Matrix4; JOINTS.goliath_trolley.mx = new M().makeTranslation(x, 0, 0); JOINTS.goliath_hook.mx = new M().makeTranslation(x, 0, z); JOINTS.goliath_rope.mx = new M().makeTranslation(x, 0, GANTRY.top).multiply(new M().makeScale(1, 1, GANTRY.top - z - GANTRY.block)); this.moved = true; if (this.by.goliath && this.by.goliath.state.show) this.e.shadowDirty = true;
  }
  clipOff(r, s, c, g, m) { if (m.defines && m.defines.CLIP) { const gl = r.getContext(); gl.disable(0x3000); gl.disable(0x3001); } }
  // in a section only the cut edges of the insulation can be seen while the steel outside and the membrane inside cover it: its faces are left out then
  lining() {
    const full = id => { const p = this.by[id]; return p && p.state.show && p.state.op > .995 && p.off.lengthSq() < 1e-8; }, hull = this.e.cutOn && !this.explode && full('inner_hull');
    for (let k = 1; k < 5; k++) { const L = ['ins2_', 'barrier_', 'ins1_'], on = !!hull && full('membrane_' + k) && L.every(i => full(i + k)); for (const i of L) { const p = this.by[i + k]; if (p && !!p.lined !== on) { p.lined = on; this.apply(p); } } }
  }
  jointM(n) { const j = JOINTS[n]; if (!j) return new T.Matrix4(); if (j.mx) return j.mx.clone(); const m = new T.Matrix4(); if (j.sl) m.makeTranslation(...j.ax.map(a => a * j.v)); else m.makeTranslation(...j.at).multiply(new T.Matrix4().makeRotationAxis(V(j.ax).normalize(), j.v * D)).multiply(new T.Matrix4().makeTranslation(...j.at.map(a => -a))); return j.on ? this.jointM(j.on).multiply(m) : m; }
  // loading arms (k 0 stowed .. 1 connected), boat falls, and links between ship and shore
  rig(env) {
    const a = env.arms, key = a ? a.map(v => v.toFixed(3)).join() : '', M = () => new T.Matrix4(); if (key !== this.ak) { this.ak = key; this.moved = true; const [k, lift] = a || [0, 0]; const ik = (x, z) => { const d = Math.min(ARM.l1 + ARM.l2 - .01, Math.hypot(x, z)), b = Math.atan2(z, x), c = Math.acos((ARM.l1 ** 2 + d * d - ARM.l2 ** 2) / (2 * ARM.l1 * d)), u = b + c; return [u, Math.atan2(z - ARM.l1 * Math.sin(u), x - ARM.l1 * Math.cos(u))]; };
      const tx = -20.9 - ARM.x, tz = 32.75 + lift - ARM.z, e = (x) => x * x * (3 - 2 * x), k1 = e(Math.min(1, k / .75)), k2 = e(Math.max(0, (k - .75) / .25)); let u; if (k2 > 0) u = ik(tx - 2.2 * (1 - k2), tz + .5 * (1 - k2)); else { const g = ik(tx - 2.2, tz + .5); u = ARM.stow.map((s, i) => s * D + (g[i] - s * D) * k1); }
      const rot = (q, x, z) => M().makeTranslation(x, 0, z).multiply(M().makeRotationY(-q)).multiply(M().makeTranslation(-ARM.x, 0, -ARM.z)), ex = ARM.x + ARM.l1 * Math.cos(u[0]), ez = ARM.z + ARM.l1 * Math.sin(u[0]); JOINTS.arm_in.mx = rot(u[0], ARM.x, ARM.z); JOINTS.arm_out.mx = rot(u[1], ex, ez); JOINTS.arm_tip.mx = rot(0, ex + ARM.l2 * Math.cos(u[1]), ez + ARM.l2 * Math.sin(u[1])); }
    // luffing cylinders: barrel and rod keep pointing at each other
    for (const n of ['port', 'stbd']) { const lf = JOINTS['crane_luff_' + n].v, sl = JOINTS['crane_slew_' + n].v, w = lf + '|' + sl; if (this['cr' + n] === w) continue; this['cr' + n] = w; this.moved = true; const x = n === 'port' ? 9.6 : -9.6, t = lf * D, B = [16.5, 42.5], P = [20, 43.32], H = [15.7, 43.8], dy = P[0] - H[0], dz = P[1] - H[1], Q = [H[0] + dy * Math.cos(t) - dz * Math.sin(t), H[1] + dy * Math.sin(t) + dz * Math.cos(t)], da = Math.atan2(Q[1] - B[1], Q[0] - B[0]) - Math.atan2(P[1] - B[1], P[0] - B[0]), S = this.jointM('crane_slew_' + n), turn = (q, p) => S.clone().multiply(M().makeTranslation(x, q[0], q[1])).multiply(M().makeRotationX(da)).multiply(M().makeTranslation(-x, -p[0], -p[1])); JOINTS['ram_' + n].mx = turn(B, B); JOINTS['rod_' + n].mx = turn(Q, P); }
    for (const n of ['port', 'stbd']) { const j = JOINTS['falls_' + n], dn = JOINTS['boat_down_' + n].v, o = JOINTS['boat_out_' + n], w = dn + '|' + o.v; if (j.w !== w) { j.w = w; this.moved = true; const p = this.by['falls_' + n]; if (p && p.box) { const top = 34.915, len = top - p.box.min.z, k = (len + dn) / len; j.mx = M().makeTranslation(o.ax[0] * o.v, 0, top).multiply(M().makeScale(1, 1, k)).multiply(M().makeTranslation(0, 0, -top)); } } }
  }
  // pistons and connecting rods follow the crank angle of their shaft
  running() {
    const d = this.motion; if (!d) return; const { R, L } = d, M = () => new T.Matrix4(); for (const e of d.engines) { const q = JOINTS['propeller_turn_' + e.side].v * D, rod = this.by['engine_rods_' + e.side], pis = this.by['engine_pistons_' + e.side]; if (!rod || !pis || !rod.meshes.length || !pis.meshes.length || e.q === q) continue; e.q = q; const rs = e.r || (e.r = [rod.items[0].m.map(mat), pis.items[0].m.map(mat)]); const dq = [this.geo[rod.items[0].g].userData.deq, this.geo[pis.items[0].g].userData.deq];
      const at = a => { const s = Math.sin(a), c = Math.cos(a), k = Math.sqrt(L * L - R * R * s * s); return { x: e.xe + R * s, z: e.ze + R * c, h: R * c + k, b: Math.atan2(-R * s, k) }; };
      e.a0.forEach((a0, i) => { const o = at(a0), n = at(a0 + q); rod.meshes[0].setMatrixAt(i, M().makeTranslation(n.x, 0, n.z).multiply(M().makeRotationY(n.b - o.b)).multiply(M().makeTranslation(-o.x, 0, -o.z)).multiply(rs[0][i]).multiply(dq[0])); pis.meshes[0].setMatrixAt(i, M().makeTranslation(0, 0, n.h - o.h).multiply(rs[1][i]).multiply(dq[1])); }); for (const p of [rod, pis]) p.meshes[0].instanceMatrix.needsUpdate = true; }
  }
  // put matrices and materials where the state says
  update(force) {
    this.running();
    const E = this.e.ship.matrix.elements, ek = E[12] + '|' + E[13] + '|' + E[14] + '|' + E[1] + '|' + E[6]; if (this.ek !== ek) { this.ek = ek; if (this.parts.some(p => p.fix && p.state.show)) this.moved = true; } if (!this.moved && !force) return; this.moved = false; const jm = {}, inv = this.e.ship.matrix.clone().invert(), lift = E[14]; let sh = false;
    for (const p of this.parts) { if (!p.meshes.length) continue; const x = p.joint ? (jm[p.joint] || (jm[p.joint] = this.jointM(p.joint))) : null; const m = new T.Matrix4().makeTranslation(p.off.x, p.off.y, p.off.z); if (p.fix) { m.copy(inv); if (p.shear) { const [a, b] = p.shear, h = lift / (b - a), q = new T.Matrix4(); q.elements[2] = h; q.elements[14] = -a * h; m.multiply(q); } } if (x) m.multiply(x); if (!m.equals(p.x)) { p.x.copy(m); for (const q of p.meshes) q.matrix.copy(m); if (!(p.joint || '').match(/radar|thruster|propeller/) && p.meshes[0].visible && !(p.fix && Math.abs(lift - (this.shLift ?? 9)) < .05)) sh = true; } }
    if (sh) { this.e.shadowDirty = true; this.shLift = lift; }
  }
  // choose how fine each mesh is drawn from the size of a pixel at its distance
  detail(cam, h) {
    const c = cam.position.clone().applyMatrix4(shared.uShipInv.value), k = 2 * Math.tan(cam.fov * Math.PI / 360) / h * (this.fine ?? 1), q = new T.Vector3(), sp = new T.Sphere(); for (const p of this.parts) for (const m of p.meshes) { if (!m.visible) continue; const L = m.geometry.userData.lod; if (!L || L.length < 2 || p.fine) continue; sp.copy(m.boundingSphere); q.copy(sp.center).applyMatrix4(m.matrix); const b = m.boundingBox; let d; { const l = c.clone(); l.x -= m.matrix.elements[12]; l.y -= m.matrix.elements[13]; l.z -= m.matrix.elements[14]; d = b.distanceToPoint(l); } const px = k * d, i = px > .19 ? 2 : px > .042 ? 1 : 0, now = L.indexOf(m.geometry); const hy = i < now ? (px > (now === 2 ? .17 : .037) ? now : i) : i; const g = L[Math.min(hy, L.length - 1)]; if (m.geometry !== g) { m.geometry = g; if (m.twin) m.twin.geometry = g; } }
  }
  apply(p) {
    const s = p.state, vis = s.show && s.op > .004 && !(this.lean && (p.b === 'c' || p.b === 'b') && !s.force); const ghost = s.op < .996, cut = this.e.cutOn && !p.id.startsWith('goliath'), lined = cut && !ghost && p.lined, key = (ghost ? 'g' : 'o') + (cut ? 'c' : '') + (lined ? 'l' : ''); // the tall crane stays whole
    if (p.key !== key && p.meshes.length) { p.key = key; const d = {}; if (cut) d.CUT = 1; if (ghost) d.GHOST = 1; if (lined) d.LINED = 1; const U = p.mat.uniforms; const m = (this.cache || (this.cache = {}))[p.id + key] || (this.cache[p.id + key] = Object.assign(shipMaterial({ defines: d, side: lined ? T.BackSide : cut && !ghost ? T.DoubleSide : T.FrontSide }), ghost ? { transparent: true, depthWrite: false, depthFunc: T.LessEqualDepth } : BEHIND.test(p.id) ? { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 0 } : SIGN.test(p.id) ? { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -60 } : {})); m.uniforms.uTint = U.uTint; m.uniforms.uTintK = U.uTintK; m.uniforms.uOpacity = U.uOpacity;
      if (ghost && !p.pre) { p.pre = new T.ShaderMaterial(Object.assign({}, {})); }
      for (const q of p.meshes) { q.material = m; if (ghost) { this.e.ship.remove(q); this.e.ghostShip.add(q); if (!q.twin) { const t = new T.InstancedMesh(q.geometry, this.e.preMat, q.count); t.instanceMatrix = q.instanceMatrix; t.boundingSphere = q.boundingSphere; t.matrixAutoUpdate = false; t.matrix = q.matrix; q.twin = t; } const rk = { tank: 0, interior: 1, machinery: 1, engine: 1, structure: 2, deck: 3, hull: 4, accom: 5 }[p.group] ?? 3; q.renderOrder = rk * 2 + 1; q.twin.renderOrder = rk * 2; this.e.ghostShip.add(q.twin); } else { this.e.ghostShip.remove(q); q.twin && this.e.ghostShip.remove(q.twin); this.e.ship.add(q); } } }
    if (p.mat) { p.mat.uniforms.uOpacity.value = s.op; p.mat.uniforms.uTintK.value = s.tint; } for (const q of p.meshes) { if (q.visible !== vis) { q.visible = vis; if (!ghost) this.e.shadowDirty = true; } if (q.twin) q.twin.visible = vis && ghost; } 
  }
  applyAll() { for (const p of this.parts) this.apply(p); this.e.shadowDirty = true; }
  set(ids, s) { for (const id of ids) { const p = this.by[id]; if (p) { Object.assign(p.state, s); this.apply(p); } } }
  match(re) { return this.parts.filter(p => re.test(p.id)).map(p => p.id); }
}
function mat(m) { return new T.Matrix4().set(m[0], m[3], m[6], m[9], m[1], m[4], m[7], m[10], m[2], m[5], m[8], m[11], 0, 0, 0, 1); }
