// Thousands of different shapes in one draw call. All corners lie in one buffer, the place of each shape in a small picture
// that the graphics card reads, and a list says which shapes are drawn, and in how much detail. A shape that does not move
// costs nothing but its triangles, and this works the same in every browser.
import * as THREE from 'three';
const W = 1024;
/** Hands out stretches of a long row and takes them back. */
class Stretch {
  constructor(size) { this.size = size; this.end = 0; this.free = new Map(); this.used = 0; }
  static step(n) { let s = 16; while (s < n) s = s < 128 ? s + 16 : Math.ceil((s * 1.25) / 32) * 32; return s; }
  take(n) { const s = Stretch.step(n), L = this.free.get(s); if (L?.length) { this.used += s; return L.pop(); } if (this.end + s > this.size) return -1; const a = this.end; this.end += s; this.used += s; return a; }
  give(at, n) { const s = Stretch.step(n); let L = this.free.get(s); if (!L) this.free.set(s, (L = [])); L.push(at); this.used -= s; }
}
const POSE = `attribute float aSlot; attribute vec4 aTag; uniform highp sampler2D uPose; vec4 posA, posQ;
  void readPose() { int k = int(aSlot + 0.5) * 2; posA = texelFetch(uPose, ivec2(k % ${W}, k / ${W}), 0); posQ = texelFetch(uPose, ivec2(k % ${W} + 1, k / ${W}), 0); }
  vec3 turnBy(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }`;
/** Makes a material read the place of each shape. */
export function posed(m, pose, depth = false) {
  const old = m.onBeforeCompile, key = m.customProgramCacheKey?.bind(m); m.onBeforeCompile = (s, r) => {
    old?.call(m, s, r); s.uniforms.uPose = pose; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${POSE}`).replace('#include <begin_vertex>', `${depth ? 'readPose();' : ''} vec3 transformed = posA.xyz + posA.w * turnBy(posQ, position);`).replace('#include <beginnormal_vertex>', `${depth ? '' : 'readPose();'} vec3 objectNormal = turnBy(posQ, normal);`); };
  m.customProgramCacheKey = () => 'posed' + (key ? key() : ''); return m;
}
export class Swarm {
  /** material: made to read aTag; verts, index: room for corners and for corner numbers; draw: most corner numbers drawn at once, shade: and for shadows. */
  constructor(material, { slots, verts, index, draw, shade }, group) {
    this.rows = Math.ceil((slots * 2) / W); this.pose = new Float32Array(W * this.rows * 4); this.tex = new THREE.DataTexture(this.pose, W, this.rows, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true; this.u = { value: this.tex };
    this.P = new Float32Array(verts * 3); this.N = new Int8Array(verts * 4); this.T = new Uint8Array(verts * 4); this.S = new Float32Array(verts); this.I = new Uint32Array(index); this.V = new Stretch(verts); this.X = new Stretch(index);
    const g = (this.g = new THREE.BufferGeometry()), at = (n, a, k, norm) => { const q = new THREE.BufferAttribute(a, k, norm); g.setAttribute(n, q); return q; }; this.at = [at('position', this.P, 3), at('normal', this.N, 4, true), at('aTag', this.T, 4), at('aSlot', this.S, 1)]; this.idx = new THREE.BufferAttribute(new Uint32Array(draw + shade), 1); this.idx.setUsage(THREE.DynamicDrawUsage); g.setIndex(this.idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.draw = draw; this.shade = shade; this.n = 0; this.m = 0; this.dirty = []; this.posed = false; const mesh = (this.mesh = new THREE.Mesh(g, posed(material, this.u))); mesh.frustumCulled = false; mesh.castShadow = shade > 0; mesh.receiveShadow = true; mesh.customDepthMaterial = posed(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), this.u, true);
    // the shadow map gets its own, simpler list
    mesh.onBeforeShadow = () => { g.drawRange.start = this.draw; g.drawRange.count = this.m; }; mesh.onAfterShadow = () => { g.drawRange.start = 0; g.drawRange.count = this.n; }; g.setDrawRange(0, 0); group.add(mesh); this.freeSlots = []; this.top = 0; this.slots = slots;
  }
  slot() { const s = this.freeSlots.length ? this.freeSlots.pop() : this.top < this.slots ? this.top++ : -1; if (s >= 0) this.pose[s * 8 + 3] = 0; return s; }
  leave(s) { this.hide(s); this.freeSlots.push(s); }
  /** P: corners, N: normals, T: four small numbers per corner (or one), I: corner numbers. */
  add(slot, P, N, T, I) {
    const n = P.length / 3; if (!n || !I.length || slot < 0) return null; const v = this.V.take(n); if (v < 0) { this.full = true; return null; } const i = this.X.take(I.length); if (i < 0) { this.V.give(v, n); this.full = true; return null; }
    this.P.set(P, v * 3); const k = T.length / n; for (let a = 0; a < n; a++) { const l = 127 / (Math.hypot(N[a * 3], N[a * 3 + 1], N[a * 3 + 2]) || 1), o = (v + a) * 4; for (let c = 0; c < 3; c++) this.N[o + c] = N[a * 3 + c] * l; for (let c = 0; c < k; c++) this.T[o + c] = T[a * k + c]; } this.S.fill(slot, v, v + n); for (let a = 0; a < I.length; a++) this.I[i + a] = I[a] + v; this.dirty.push([v, n]); return { v, n, i, k: I.length };
  }
  drop(c) { this.V.give(c.v, c.n); this.X.give(c.i, c.k); }
  /** Place of a shape: x y z and a turn. */
  set(s, c, o) { const p = this.pose, k = s * 8; p[k] = c[o]; p[k + 1] = c[o + 1]; p[k + 2] = c[o + 2]; p[k + 3] = 1; p[k + 4] = c[o + 3]; p[k + 5] = c[o + 4]; p[k + 6] = c[o + 5]; p[k + 7] = c[o + 6]; this.posed = true; }
  hide(s) { if (this.pose[s * 8 + 3]) { this.pose[s * 8 + 3] = 0; this.posed = true; } }
  start() { this.n = 0; this.m = 0; this.lo = 0; }
  /** Puts a shape on the list. */
  show(c) { if (this.n + c.k > this.draw) return false; this.idx.array.set(this.I.subarray(c.i, c.i + c.k), this.n); this.n += c.k; this.grown = true; return true; }
  cast(c) { if (this.m + c.k > this.shade) return false; this.idx.array.set(this.I.subarray(c.i, c.i + c.k), this.draw + this.m); this.m += c.k; this.grown = true; return true; }
  /** Sends what has changed to the graphics card. */
  flush() {
    if (this.posed) { this.tex.needsUpdate = true; this.posed = false; }
    if (this.grown) { this.idx.clearUpdateRanges(); if (this.n) this.idx.addUpdateRange(0, this.n); if (this.m) this.idx.addUpdateRange(this.draw, this.m); this.idx.needsUpdate = true; this.grown = false; } this.g.drawRange.start = 0; this.g.drawRange.count = this.n;
    if (this.dirty.length) { const D = this.dirty.sort((a, b) => a[0] - b[0]), R = []; for (const [v, n] of D) { const l = R[R.length - 1]; if (l && v - (l[0] + l[1]) < 4000) l[1] = Math.max(l[1], v + n - l[0]); else R.push([v, n]); } for (const a of this.at) { a.clearUpdateRanges(); for (const [v, n] of R) a.addUpdateRange(v * a.itemSize, n * a.itemSize); a.needsUpdate = true; } this.dirty = []; }
  }
  dispose() { this.g.dispose(); this.tex.dispose(); this.mesh.material.dispose(); this.mesh.customDepthMaterial.dispose(); this.mesh.removeFromParent(); }
}
