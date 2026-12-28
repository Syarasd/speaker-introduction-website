// Small broken concrete and the granular layer. Positions of flying pieces are worked out on the graphics card from the
// flights the solver sent, so any moment of a replay shows exactly the same rubble.
import { budget } from './budget.js';
import * as THREE from 'three';
import { chipGeometry } from './grit.js';
import { rng } from '../physics/rng.js';
import { CELL, SOLID, MAXSMALL } from '../physics/limits.js';
import { B } from '../physics/building.js';
import { TEX } from './materials.js';
import { dusty } from './dust.js';
const REC = 9, BLOCK = 64;
const LOOK = `{ vec3 n = abs(vN2); vec2 u = n.y > 0.6 ? vG.xz : n.x > n.z ? vG.zy : vG.xy; vec3 t = texture2D(tA, u * 2.2 + vI * 7.0).rgb; vec3 base = mix(vec3(0.50, 0.465, 0.405), vec3(0.66, 0.62, 0.55), fract(vI * 13.7)); if (fract(vI * 57.3) > 0.93) base = vec3(0.42, 0.21, 0.13); else if (fract(vI * 91.1) > 0.95) base = vec3(0.62, 0.60, 0.56); diffuseColor.rgb = mix(base, t, 0.32) * (0.78 + 0.34 * fract(vI * 7.7)); }`;
const FLY = `attribute vec4 iA, iB; attribute vec4 iC; uniform float uNow; varying vec3 vG; varying float vI; varying vec3 vN2;
  vec3 turnBy(vec3 v, vec3 a, float w) { float c = cos(w), s = sin(w); return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c); }`;
const PLACE = `float tt = max(0.0, uNow - iA.w), fly = 1.0 - iB.w; vec3 ax = normalize(vec3(sin(iC.y * 91.7), cos(iC.y * 47.3), sin(iC.y * 23.1 + 1.0)) + 0.001); float an = iC.z + fly * tt * iC.w; vec3 sh = vec3(0.8 + 0.5 * fract(iC.y * 7.13), 0.62 + 0.45 * fract(iC.y * 3.71), 0.8 + 0.5 * fract(iC.y * 5.39)); vec3 ctr = iA.xyz + fly * (iB.xyz * tt - vec3(0.0, 4.905 * tt * tt, 0.0));`;
const flyVertex = (s, now, depth) => { s.uniforms.uNow = now; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${FLY}`); if (!depth) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', `${PLACE} vec3 objectNormal = turnBy(normal / sh, ax, an); vG = position * iC.x; vI = iC.y; vN2 = normal;`).replace('#include <begin_vertex>', 'vec3 transformed = ctr + turnBy(position * sh * iC.x, ax, an);'); else s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `${PLACE} vec3 transformed = ctr + turnBy(position * sh * iC.x, ax, an);`); };

/** A stone for far away: eight flat faces. */
function plainStone(seed) {
  const r = rng(seed), v = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((p) => { const k = 0.72 + 0.4 * r(); return p.map((c) => c * k + (r() - 0.5) * 0.34); }), pos = [], nor = []; for (const [a, b, c] of [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]]) { const A = v[a], B1 = v[b], C = v[c], u = B1.map((q, i) => q - A[i]), w = C.map((q, i) => q - A[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1; for (const p of [A, B1, C]) { pos.push(...p.map((q) => q * 0.86)); nor.push(n[0] / l, n[1] / l, n[2] / l); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}
/** Copies of one shape. Only the stretches that changed are sent to the graphics card. */
class Copies {
  constructor(shape, names, cap, mat, group, cast) { const g = (this.g = new THREE.InstancedBufferGeometry()); g.setAttribute('position', shape.attributes.position); g.setAttribute('normal', shape.attributes.normal); this.cap = cap; this.a = names.map((n) => { const q = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, q); return q; }); this.tris = shape.attributes.position.count / 3; g.instanceCount = this.n = 0; this.m = new THREE.Mesh(g, mat); this.m.frustumCulled = false; this.m.receiveShadow = true; this.m.castShadow = cast; group.add(this.m); this.dirty = new Uint8Array(Math.ceil(cap / BLOCK)); this.any = false; }
  touch(i) { this.dirty[(i / BLOCK) | 0] = 1; this.any = true; }
  /** Sends what changed. */
  flush() {
    this.g.instanceCount = this.n; this.m.visible = this.n > 0; if (!this.any) return; this.any = false; const D = this.dirty, last = Math.ceil(this.n / BLOCK); for (const a of this.a) a.clearUpdateRanges();
    for (let i = 0; i < last; i++) { if (!D[i]) continue; let j = i; while (j + 1 < last && (D[j + 1] || D[j + 2])) j++; for (const a of this.a) a.addUpdateRange(i * BLOCK * 4, Math.min(this.cap - i * BLOCK, (j - i + 1) * BLOCK) * 4); i = j; } D.fill(0); for (const a of this.a) a.needsUpdate = true;
  }
}
export class RubbleView {
  constructor() {
    this.group = new THREE.Group(); this.now = { value: 0 }; this.limit = { stones: 220000, strew: 110000 };
    const mat = dusty(new THREE.MeshStandardMaterial({ roughness: 0.96 }), 0.35, 0.55), first = mat.onBeforeCompile; mat.onBeforeCompile = (s, r) => { first(s, r); s.uniforms.tA = { value: TEX.aggregate }; flyVertex(s, this.now, false); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tA; varying vec3 vG; varying float vI; varying vec3 vN2;').replace('#include <color_fragment>', `#include <color_fragment>\n${LOOK}`); }; mat.customProgramCacheKey = () => 'grit-fly';
    const dep = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); dep.onBeforeCompile = (s) => flyVertex(s, this.now, true); dep.customProgramCacheKey = () => 'grit-fly-depth';
    // three kinds of detail: every face, a few faces, a plain stone; how much each stone gets depends on how large it is in the picture
    const N = ['iA', 'iB', 'iC'], G = this.group; this.levels = [[0, 1, 2, 3].map((k) => new Copies(chipGeometry(300 + k * 13, 5), N, 3000, mat, G, true)), [0, 1].map((k) => new Copies(chipGeometry(420 + k * 13, 1), N, 14000, mat, G, false)), [new Copies(plainStone(7), N, MAXSMALL, mat, G, false)]]; for (const L of this.levels) for (const c of L) c.m.customDepthMaterial = dep;
    this.A = N.map(() => new Float32Array(MAXSMALL * 4)); this.count = 0; this.at = new Int32Array(MAXSMALL).fill(-1); this.eye = new THREE.Vector3(1e9, 0, 0); this.sorted = 0; this.frame = 0;
    this.ground();
  }
  /** Grid of the finer material: a surface with stones lying on it, both following the height map. */
  ground() {
    const reach = 34 + B.height * 0.25; this.x0 = Math.floor(B.x0 - reach); this.z0 = Math.floor(-reach); this.w = Math.ceil((B.length + 2 * reach) / CELL); this.d = Math.ceil((B.depth + 2 * reach) / CELL); this.h = new Float32Array(this.w * this.d); this.half = new Uint16Array(this.w * this.d); this.tex = new THREE.DataTexture(this.half, this.w, this.d, THREE.RedFormat, THREE.HalfFloatType); this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.tex.needsUpdate = true; this.u = { tH: { value: this.tex }, uBox: { value: new THREE.Vector4(this.x0, this.z0, 1 / (this.w * CELL), 1 / (this.d * CELL)) } };
    const HF = 'uniform sampler2D tH; uniform vec4 uBox; float hAt(vec2 p) { return texture2D(tH, (p - uBox.xy) * uBox.zw).r; }', g = new THREE.PlaneGeometry(this.w * CELL, this.d * CELL, this.w, this.d); g.rotateX(-Math.PI / 2); g.translate(this.x0 + (this.w * CELL) / 2, 0, this.z0 + (this.d * CELL) / 2);
    const m = dusty(new THREE.MeshStandardMaterial({ roughness: 0.98 }), 0.5), o1 = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { o1(s, r); Object.assign(s.uniforms, this.u, { tA: { value: TEX.aggregate }, tN: { value: TEX.aggregateN } }); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HF} varying float vH; varying vec2 vXZ; float hs(vec2 p) { return fract(sin(dot(floor(p * 2.0), vec2(12.98, 78.23))) * 43758.5); }`).replace('#include <beginnormal_vertex>', 'float h0 = hAt(position.xz), hx = hAt(position.xz + vec2(0.5, 0.0)) - hAt(position.xz - vec2(0.5, 0.0)), hz = hAt(position.xz + vec2(0.0, 0.5)) - hAt(position.xz - vec2(0.0, 0.5)); vec3 objectNormal = normalize(vec3(-hx, 1.0, -hz));').replace('#include <begin_vertex>', 'vH = h0; vXZ = position.xz; vec3 transformed = vec3(position.x, h0 + 0.012 + min(h0, 0.5) * 0.3 * (hs(position.xz + 0.1) - 0.5), position.z);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tA; varying float vH; varying vec2 vXZ;').replace('#include <color_fragment>', '#include <color_fragment>\n vec3 a1 = texture2D(tA, vXZ * 0.55).rgb, a2 = texture2D(tA, vXZ * 1.9 + 0.37).rgb; float cov = vH * 22.0 + a1.r * 0.8 - 0.62; if (cov < 0.0) discard; diffuseColor.rgb = mix(vec3(0.44, 0.41, 0.36), a1 * 0.6 + a2 * 0.5, 0.6) * (0.55 + 0.6 * a1.r + 0.3 * a2.g);'); }; m.customProgramCacheKey = () => 'heap';
    this.land = new THREE.Mesh(g, m); this.land.frustumCulled = false; this.land.receiveShadow = true; this.group.add(this.land);
    // only the squares with material on them are drawn
    this.landAll = g.index.array.slice(); g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.landAll.length), 1).setUsage(THREE.DynamicDrawUsage)); g.setDrawRange(0, 0); this.landOn = new Uint8Array(this.w * this.d); this.landN = 0;
    // stones on the surface: fixed places, shown where there is material
    const sm = dusty(new THREE.MeshStandardMaterial({ roughness: 0.96 }), 0.35, 0.55), o2 = sm.onBeforeCompile; sm.onBeforeCompile = (s, q) => { o2(s, q); Object.assign(s.uniforms, this.u, { tA: { value: TEX.aggregate } }); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HF} attribute vec4 iP; varying vec3 vG; varying float vI; varying vec3 vN2; vec3 turnBy(vec3 v, vec3 a, float w) { float c = cos(w), s = sin(w); return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c); }`).replace('#include <beginnormal_vertex>', 'float hh = hAt(iP.xy), on = smoothstep(0.002, 0.03, hh); vec3 ax = normalize(vec3(sin(iP.w * 91.7), cos(iP.w * 47.3), sin(iP.w * 23.1))); float an = iP.w * 77.0; vec3 objectNormal = turnBy(normal, ax, an); vG = position * iP.z; vI = iP.w; vN2 = normal;').replace('#include <begin_vertex>', 'vec3 transformed = vec3(iP.x, hh + iP.z * 0.22, iP.y) + turnBy(position * vec3(1.1, 0.75, 1.0), ax, an) * iP.z * on;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tA; varying vec3 vG; varying float vI; varying vec3 vN2;').replace('#include <color_fragment>', `#include <color_fragment>\n${LOOK}`); }; sm.customProgramCacheKey = () => 'heap-stones';

    this.surf = [new Copies(chipGeometry(900, 4), ['iP'], 9000, sm, this.group, false), new Copies(chipGeometry(907, 4), ['iP'], 9000, sm, this.group, false), new Copies(plainStone(11), ['iP'], 70000, sm, this.group, false)];
  }
  /** Covers the finer material with stones: a fixed set of places per cell, more of them the deeper it is and the nearer it is. A part of the cells per picture. */
  *strew(eye) {
    const { w, d, h } = this, k = CELL * CELL * SOLID, near = []; for (let c = 0; c < h.length; c++) if (h[c] / k >= 0.008) near.push(c); if (near.length > 6000) yield; const D = new Float32Array(h.length); for (const c of near) D[c] = Math.hypot(this.x0 + (c % w) * CELL - eye.x, this.z0 + Math.floor(c / w) * CELL - eye.z, h[c] / k - eye.y); near.sort((a, b) => D[a] - D[b]); yield; void d;
    const hs = (a) => { const v = Math.sin(a) * 43758.5453; return v - Math.floor(v); }, n = [0, 0, 0], S = this.surf; let left = this.limit.strew, job = 0; for (const c of near) {
      const H = h[c] / k, x = this.x0 + (c % w) * CELL, z = this.z0 + Math.floor(c / w) * CELL, far = D[c], thin = far < 14 ? 1 : Math.max(0.16, 1 - (far - 14) / 50), m = Math.round((2 + 11 * Math.min(1, H / 0.12)) * thin); for (let i = 0; i < m; i++) { const a = c * 1.37 + i * 7.91, u = hs(a + 0.7), size = 0.045 * Math.pow(1 - u * 0.985, -1 / 2.1) * Math.min(1, 0.45 + H * 4) * (far > 30 ? 1.25 : 1); let q = far < 11 || (far < 20 && size > 0.12) ? (c + i) % 2 : 2; if (n[q] >= S[q].cap) q = 2; if (n[q] >= S[q].cap) continue; const o = n[q]++ * 4, P = S[q].a[0].array; P[o] = x + hs(a) * CELL; P[o + 1] = z + hs(a + 3.3) * CELL; P[o + 2] = Math.min(0.42, size); P[o + 3] = hs(a + 5.1); left -= S[q].tris; }
      if (left <= 0) break; if (++job % 900 === 0) yield; }
    S.forEach((s, q) => { s.n = n[q]; for (let i = 0; i < n[q]; i += BLOCK) s.touch(i); if (n[q]) s.touch(n[q] - 1); });
    // the surface itself
    if (this.heapNew) { this.heapNew = false; const on = this.landOn; on.fill(0); for (const c of near) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = c + j * w + i; if (q >= 0 && q < on.length) on[q] = 1; } for (let c = 0; c < h.length; c++) if (h[c] > 0) on[c] = 1; const I = this.land.geometry.index, T = I.array, F = this.landAll; let m = 0; for (let c = 0; c < on.length; c++) if (on[c]) { for (let i = 0; i < 6; i++) T[m++] = F[c * 6 + i]; } this.land.geometry.setDrawRange(0, m); I.clearUpdateRanges(); if (m) I.addUpdateRange(0, m); I.needsUpdate = true; }
  }
  reset() { this.count = 0; this.at.fill(-1); for (const L of this.levels) for (const c of L) c.n = 0; this.h.fill(0); this.half.fill(0); this.tex.needsUpdate = true; for (const s of this.surf) s.n = 0; this.land.geometry.setDrawRange(0, 0); this.stale = true; this.heapNew = true; this.job = null; this.sorted = 0; this.rest?.fill(0); this.restAt?.fill(-1); }
  /** Volume of stones per cell that has come to rest, m of height: what a person can stand on besides the finer material. */
  get lying() { return this.rest ||= new Float32Array(this.w * this.d); }
  lie(id, x, z, s, on) { const R = this.lying, W = this.restAt ||= new Int32Array(MAXSMALL).fill(-1), v = (s * s * s * 0.52) / (CELL * CELL * SOLID); if (W[id] >= 0) { R[W[id]] = Math.max(0, R[W[id]] - v); W[id] = -1; } if (!on) return; const i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL); if (i < 0 || j < 0 || i >= this.w || j >= this.d) return; W[id] = j * this.w + i; R[W[id]] += v; }
  mark(e) {
    if (e.k === 'heap') { e.cells.forEach((c, i) => { this.h[c] = e.h[i]; this.half[c] = THREE.DataUtils.toHalfFloat(e.h[i] / (CELL * CELL * SOLID)); }); this.tex.needsUpdate = true; this.stale = true; this.heapNew = true; return; }
    const d = e.d, [A, V, C] = this.A; for (let o = 0; o < d.length; o += REC) {
      const id = d[o]; if (id >= MAXSMALL) continue; const q = id * 4, seed = (id * 0.6180339887) % 1, fresh = id >= this.count, an = fresh ? seed * 6.283 : C[q + 2] + (1 - V[q + 3]) * (e.t - A[q + 3]) * C[q + 3]; A[q] = d[o + 2]; A[q + 1] = d[o + 3]; A[q + 2] = d[o + 4]; A[q + 3] = e.t; V[q] = d[o + 5]; V[q + 1] = d[o + 6]; V[q + 2] = d[o + 7]; V[q + 3] = d[o + 1]; C[q] = d[o + 8] * 0.8; C[q + 1] = seed; C[q + 2] = an; C[q + 3] = (seed - 0.5) * 22;
      this.lie(id, d[o + 2], d[o + 4], d[o + 8], d[o + 1]); if (fresh) this.count = id + 1; let w = this.at[id]; if (w < 0) w = this.put(id, 2, 0); if (w >= 0) this.write(id, w); this.moved = true; }
  }
  put(id, l, k) { const c = this.levels[l][k]; if (c.n >= c.cap) return -1; return (this.at[id] = (l * 8 + k) * 1048576 + c.n++); }
  write(id, w) { const m = (w / 1048576) | 0, i = w % 1048576, c = this.levels[m >> 3][m & 7]; for (let a = 0; a < 3; a++) { const S = this.A[a], T = c.a[a].array; for (let k = 0; k < 4; k++) T[i * 4 + k] = S[id * 4 + k]; } c.touch(i); }
  /** Decides how much detail each stone gets: as much as fits under the limit, the largest in the picture first. */
  sort(eye) {
    const [A, , C] = this.A, n = this.count, B1 = 48, H = new Int32Array(B1 + 1), size = this.big ||= new Uint8Array(MAXSMALL), L = this.levels, T = L.map((l) => l.reduce((t, c) => t + c.tris, 0) / l.length); for (let i = 0; i < n; i++) { const o = i * 4, x = A[o] - eye.x, y = A[o + 1] - eye.y, z = A[o + 2] - eye.z, p = (C[o] * C[o]) / (x * x + y * y + z * z + 0.5), b = Math.max(0, Math.min(B1, Math.round(24 + 1.7 * Math.log2(p * 1.6e4)))); size[i] = b; H[b]++; }
    // from the largest down: full detail for a third of the triangles, then a few faces, then plain stones until the limit
    let left = this.limit.stones, t0 = B1 + 1, t1, t2, room = L[0].length * L[0][0].cap, part = left * 0.4; while (t0 > 30 && H[t0 - 1] <= room && H[t0 - 1] * T[0] <= part) { t0--; room -= H[t0]; part -= H[t0] * T[0]; left -= H[t0] * T[0]; } t1 = t0; room = L[1].length * L[1][0].cap; part = left * 0.55; while (t1 > 21 && H[t1 - 1] <= room && H[t1 - 1] * T[1] <= part) { t1--; room -= H[t1]; part -= H[t1] * T[1]; left -= H[t1] * T[1]; } t2 = t1; while (t2 > 0 && H[t2 - 1] * T[2] <= left) { t2--; left -= H[t2] * T[2]; }
    for (const l of L) for (const c of l) c.n = 0; this.at.fill(-1, 0, n); for (let i = 0; i < n; i++) { const b = size[i]; if (b < t2) continue; let l = b >= t0 ? 0 : b >= t1 ? 1 : 2, w = this.put(i, l, i % L[l].length); if (w < 0) w = this.put(i, 2, 0); if (w >= 0) this.write(i, w); }
  }
  update(t, eye) {
    this.now.value = t; this.frame++; const far = eye ? eye.distanceTo(this.eye) : 0; if (eye && this.count && (far > 2.5 || (this.moved && this.frame - this.sorted > 20)) && (!budget.over() || this.frame - this.sorted > 45)) { this.eye.copy(eye); this.moved = false; this.sorted = this.frame; this.sort(eye); }
    if (!this.job && eye && (this.stale || eye.distanceTo(this.strewn ||= new THREE.Vector3(1e9, 0, 0)) > 5) && this.frame - (this.strewAt || -99) > 12) { this.stale = false; this.strewAt = this.frame; this.strewn.copy(eye); this.job = this.strew(eye.clone()); } if (this.job && !(budget.over() && this.frame % 4) && this.job.next().done) this.job = null;
    for (const L of this.levels) for (const c of L) c.flush(); for (const s of this.surf) s.flush();
  }
  /** Everything at once, for a picture that must be complete now. */
  finish(eye) { this.eye.set(1e9, 0, 0); this.stale = this.heapNew = true; this.job = null; this.strewAt = -99; this.update(this.now.value, eye); while (this.job) this.update(this.now.value, eye); this.update(this.now.value, eye); }
  dispose() { this.group.traverse((o) => o.geometry?.dispose()); this.tex.dispose(); }
}
