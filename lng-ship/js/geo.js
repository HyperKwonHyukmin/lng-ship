// Reads the ship's geometry files. The format is written by gen/pack.py: positions and normals as differences, packed with gzip.
import * as T from '../vendor/three.module.js';
export const base = new URL('../', import.meta.url).href;
export async function getJSON(p) { const r = await fetch(base + p); if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); }
export async function getBytes(p, on) {
  const r = await fetch(base + p); if (!r.ok) throw new Error(p + ' ' + r.status);
  if (!r.body) { const b = new Uint8Array(await r.arrayBuffer()); on && on(b.length); return b; }
  const rd = r.body.getReader(), c = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; c.push(value); n += value.length; on && on(value.length); }
  const o = new Uint8Array(n); let k = 0; for (const x of c) { o.set(x, k); k += x.length; } return o;
}
export async function gunzip(u8) {
  if (!(u8[0] === 31 && u8[1] === 139)) return u8;              // a server may already have unpacked it
  const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip')); return new Uint8Array(await new Response(s).arrayBuffer());
}
export function decode(h, f) {
  const n = h.v, m = h.i, pos = new Uint16Array(n * 4), att = new Uint8Array(n * 4), nor = new Int8Array(n * 4), idx = n > 65535 ? new Uint32Array(m) : new Uint16Array(m);
  let p = h.o, hw = 0;
  for (let i = 0; i < m; i++) { let c = f[p++]; if (c & 128) { c = (c & 127) | ((f[p] & 127) << 7); if (f[p++] & 128) c |= f[p++] << 14; } idx[i] = hw - c; if (c === 0) hw++; }
  const s = []; for (let i = 0; i < 9; i++) { s.push(p); p += n; }
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < n; i++) {
    let a = f[s[0] + i] | (f[s[3] + i] << 8) | (f[s[6] + i] << 16), b = f[s[1] + i] | (f[s[4] + i] << 8) | (f[s[7] + i] << 16), c = f[s[2] + i] | (f[s[5] + i] << 8) | (f[s[8] + i] << 16);
    x += (a >>> 1) ^ -(a & 1); y += (b >>> 1) ^ -(b & 1); z += (c >>> 1) ^ -(c & 1); pos[i * 4] = x; pos[i * 4 + 1] = y; pos[i * 4 + 2] = z;
  }
  let u = 0, v = 0; const pu = p, pv = p + n; p += 2 * n;
  for (let i = 0; i < n; i++) {
    u = (u + f[pu + i]) & 255; v = (v + f[pv + i]) & 255; let ox = (u << 24 >> 24) / 127, oy = (v << 24 >> 24) / 127, oz = 1 - Math.abs(ox) - Math.abs(oy);
    if (oz < 0) { const t = (1 - Math.abs(oy)) * (ox >= 0 ? 1 : -1); oy = (1 - Math.abs(ox)) * (oy >= 0 ? 1 : -1); ox = t; }
    const l = 127 / Math.hypot(ox, oy, oz); nor[i * 4] = Math.round(ox * l); nor[i * 4 + 1] = Math.round(oy * l); nor[i * 4 + 2] = Math.round(oz * l);
  }
  for (let k = 0; k < 3; k++) { let q = 0; for (let i = 0; i < n; i++) { q = (q + f[p + i]) & 255; att[i * 4 + k] = q; } p += n; }
  for (let i = 0; i < n; i++) att[i * 4 + 3] = f[p + i]; p += n;
  const g = new T.BufferGeometry(); g.setIndex(new T.BufferAttribute(idx, 1));
  g.setAttribute('position', new T.BufferAttribute(pos, 4)); g.setAttribute('normal', new T.BufferAttribute(nor, 4, true)); g.setAttribute('aBake', new T.BufferAttribute(att, 4));
  // bounding volumes in stored units
  const e = h.hi.map((q, i) => (q - h.lo[i]) / h.s); g.boundingBox = new T.Box3(new T.Vector3(), new T.Vector3(...e)); g.boundingSphere = g.boundingBox.getBoundingSphere(new T.Sphere());
  g.userData.deq = new T.Matrix4().makeScale(h.s, h.s, h.s).setPosition(...h.lo); g.userData.box = new T.Box3(new T.Vector3(...h.lo), new T.Vector3(...h.hi));
  // lighter index lists over the same points, for views from far away
  const L = g.userData.lod = [g]; for (const [c, bytes] of h.l || []) { if (!c) { L.push(L[L.length - 1]); p += bytes; continue; } const ix = n > 65535 ? new Uint32Array(c) : new Uint16Array(c); let q = p, w = 0; for (let i = 0; i < c; i++) { let z = 0, sh = 0, b; do { b = f[q++]; z |= (b & 127) << sh; sh += 7; } while (b & 128); w += (z >>> 1) ^ -(z & 1); ix[i] = w; } p += bytes; const l = new T.BufferGeometry(); l.setIndex(new T.BufferAttribute(ix, 1)); for (const k in g.attributes) l.setAttribute(k, g.attributes[k]); l.boundingBox = g.boundingBox; l.boundingSphere = g.boundingSphere; l.userData = g.userData; L.push(l); }
  return g;
}
