// JavaScript side of the engine for loose concrete (native/rigid.c). All state lives in its memory and is read directly.
import wasmSimd from './rigid-wasm.js';
import wasmPlain from './rigid-plain-wasm.js';
import { simd } from './simd.js';
const bytes = () => { const wasmB64 = simd ? wasmSimd : wasmPlain; if (typeof Buffer !== 'undefined') return Buffer.from(wasmB64, 'base64'); const s = atob(wasmB64), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; };
let compiled = null;
export const NONE = 0, DYN = 1, FROZEN = 2, KIN = 3, MB = 65536, KIN0 = 52000, NC = 12; const MP = 8, NV = 16, NF = 14;       // ids from KIN0 up are floors, columns and joints of the building
export const HIT = 0, SNAP = 1, CRACK = 2, CRUSH = 3, REST = 4, WAKE = 5, INTO = 6;                                // events
/** Convex hull of [x, y] points, counter-clockwise, at most eight corners. */
export function outline(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], hi = [];
  for (const q of p) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 1e-7) lo.pop(); lo.push(q); } for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (hi.length > 1 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 1e-7) hi.pop(); hi.push(q); } lo.pop(); hi.pop(); const h = lo.concat(hi);
  while (h.length > MP) { let k = 0, best = 1e9; for (let i = 0; i < h.length; i++) { const a = cross(h[(i + h.length - 1) % h.length], h[i], h[(i + 1) % h.length]); if (a < best) { best = a; k = i; } } h.splice(k, 1); }
  return h;
}
export const areaOf = (h) => { let a = 0; h.forEach((p, i) => { const q = h[(i + 1) % h.length]; a += p[0] * q[1] - q[0] * p[1]; }); return Math.abs(a) / 2; };
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
/** Direction in which a cloud of points is thinnest. */
export function thinnest(points) {
  const c = [0, 1, 2].map((k) => points.reduce((s, p) => s + p[k], 0) / points.length), C = [0, 0, 0, 0, 0, 0]; for (const p of points) { const x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2]; C[0] += x * x; C[1] += x * y; C[2] += x * z; C[3] += y * y; C[4] += y * z; C[5] += z * z; }
  // power iteration on (trace - C): its largest direction is the smallest of C
  const t = C[0] + C[3] + C[5]; let v = [0.31, 0.83, 0.46]; for (let i = 0; i < 40; i++) v = unit([(t - C[0]) * v[0] - C[1] * v[1] - C[2] * v[2], -C[1] * v[0] + (t - C[3]) * v[1] - C[4] * v[2], -C[2] * v[0] - C[4] * v[1] + (t - C[5]) * v[2]]); return v;
}
/** The prism that wraps a set of points most tightly: its axes (two across, one along), outline, half thickness and middle. flat: also try the direction in which the piece is thinnest. */
export function wrap(points, flat = false) {
  let best = null; const tryIt = (n, code) => {
    let u, w; if (code < 3) { u = [0, 0, 0]; u[code === 0 ? 1 : 0] = 1; w = [0, 0, 0]; w[code === 2 ? 1 : 2] = 1; } else { u = unit(cross3(Math.abs(n[0]) < 0.7 ? [1, 0, 0] : [0, 0, 1], n)); w = cross3(u, n); }
    let lo = 1e9, hi = -1e9; for (const p of points) { const d = dot3(p, n); lo = Math.min(lo, d); hi = Math.max(hi, d); } const h = outline(points.map((p) => [dot3(p, u), dot3(p, w)])); if (h.length < 3) return; const V = areaOf(h) * (hi - lo); if (!best || V < best.V * 0.98) best = { V, axis: code, poly: h, half: (hi - lo) / 2, mid: (hi + lo) / 2, axes: [...u, ...n, ...w] };
  };
  tryIt([1, 0, 0], 0); tryIt([0, 1, 0], 1); tryIt([0, 0, 1], 2); if (flat) tryIt(thinnest(points), 3); return best;
}
const AXES = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const BOX = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]];
export const boxSolid = (s) => ({ p: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [(i & 1 ? 0.5 : -0.5) * s[0], (i & 2 ? 0.5 : -0.5) * s[1], (i & 4 ? 0.5 : -0.5) * s[2]]), f: BOX });
/** Corners and faces of the prism from wrap(). */
const prismSolid = (w) => { const A = w.axes || [w.axis === 0 ? 1 : 0, 0, 0], n = w.poly.length, u = w.axes ? A.slice(0, 3) : [0, 1, 2].map((k) => (k === (w.axis === 0 ? 1 : 0) ? 1 : 0)), h = w.axes ? A.slice(3, 6) : [0, 1, 2].map((k) => (k === w.axis ? 1 : 0)), v = w.axes ? A.slice(6, 9) : [0, 1, 2].map((k) => (k === (w.axis === 2 ? 1 : 2) ? 1 : 0)), p = []; for (const s of [-1, 1]) for (const c of w.poly) p.push([0, 1, 2].map((k) => u[k] * c[0] + v[k] * c[1] + h[k] * (w.mid + s * w.half))); const f = [w.poly.map((_, i) => i), w.poly.map((_, i) => n + i)]; for (let i = 0; i < n; i++) f.push([i, (i + 1) % n, n + ((i + 1) % n), n + i]); return { p, f }; };
/** The same solid with corners that lie close together made one. */
function welded(g, near) { const p = [], to = g.p.map((a) => { let i = p.findIndex((b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < near); if (i < 0) { i = p.length; p.push(a); } return i; }), f = []; for (const L of g.f) { const c = L.map((i) => to[i]).filter((v, i, A) => v !== A[(i + 1) % A.length]); if (new Set(c).size === c.length && c.length > 2 && areaOfFace(p, c) > 6e-4) f.push(c); } return { p, f }; }
const areaOfFace = (P, L) => { let x = 0, y = 0, z = 0; for (let i = 0; i < L.length; i++) { const a = P[L[i]], b = P[L[(i + 1) % L.length]]; x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]); } return Math.hypot(x, y, z); };
export class Rigid {
  reset({ x0, z0, x1, z1, height }) { this.x.cells(this.cell || 1.25); this.x.init(x0, z0, Math.ceil((x1 - x0) / 2), Math.ceil((z1 - z0) / 2), Math.ceil(height / 2) + 2); }
  constructor(area, cell, c = null) {
    this.cell = cell;    if (c) { this.x = c.x; this.memory = c.memory; } else { this.x = new WebAssembly.Instance((compiled ||= new WebAssembly.Module(bytes())), {}).exports; this.memory = this.x.memory; }
    this.x.gritPtr(0); this.reset(area); this.views();
  }
  views() {
    const w = this.x, m = this.memory.buffer; if (this.mem === m) return; const F = (k, n) => new Float32Array(m, w.ptr(k), n);
    this.P = F(0, MB * 7); this.V = F(1, MB * 3); this.W = F(2, MB * 3); this.ST = new Uint8Array(m, w.ptr(3), MB); this.SUP = F(4, MB); this.KT = F(5, MB * 7); this.KF = F(6, 14000 * 12); this.KS = new Int32Array(m, w.ptr(7), MB); this.HS = F(8, MB * 3); this.F32 = new Float32Array(m); this.U8 = new Uint8Array(m); this.CO = F(10, MB * 3); this.EV = F(11, 32768 * 8); this.IM = F(13, MB); this.II = F(14, MB * 3); this.MU = F(15, MB); this.CRU = F(16, MB); this.FLAG = new Uint8Array(m, w.ptr(19), MB); this.LOAD = F(25, MB); this.STILL = new Uint8Array(m, w.ptr(24), MB); this.XL = F(28, MB * 9); this.mem = m; this.ss = w.count(5); this.n ??= 0;
  }
  /**
   * A body. solid: { p: corners, f: faces as lists of corner numbers }, about its centre of gravity; or { size } for a box.
   * crush: the most force one contact can pass on, N.
   */
  add(id, { solid, size, flat = false, p, q, v = [0, 0, 0], w = [0, 0, 0], mass, mu = 0.7, crush = 3e6, state = DYN, flag = 0 }) {
    let g = solid || boxSolid(size); if (solid) { // faces too small to have a direction say nothing about the shape
      const f = g.f.filter((L) => areaOfFace(g.p, L) > 2e-4); if (f.length !== g.f.length) g = { p: g.p, f }; if (f.length < 4) g = boxSolid(size); }
    const fits = (h) => h.p.length <= NV && h.f.length <= NF && h.f.length > 3 && !h.f.some((c) => c.length > 8); if (!fits(g)) for (const near of [0.012, 0.025, 0.05, 0.09, 0.14]) { const h = welded(g, near); if (fits(h)) { g = h; break; } } if (!fits(g)) g = prismSolid(wrap(g.p, flat));
    // the directions in which it is longest and thinnest, for its inertia and for edges against edges
    let A = AXES; if (flat) { const n = thinnest(g.p), u = unit(cross3(Math.abs(n[0]) < 0.7 ? [1, 0, 0] : [0, 0, 1], n)); A = [...u, ...n, ...cross3(u, n)]; } const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const c of g.p) for (let k = 0; k < 3; k++) { const d = c[0] * A[k * 3] + c[1] * A[k * 3 + 1] + c[2] * A[k * 3 + 2]; if (d < lo[k]) lo[k] = d; if (d > hi[k]) hi[k] = d; }
    const P = this.P, o = id * 7, i3 = id * 3, nv = g.p.length, n4 = Math.ceil(nv / 4) * 4, nf = g.f.length, at = this.x.outline(id, n4, nf); if (!at) return false; const F = this.F32, U = this.U8, a4 = at >> 2;
    for (let i = 0; i < n4; i++) { const c = g.p[Math.min(i, nv - 1)]; F[a4 + i] = c[0]; F[a4 + NV + i] = c[1]; F[a4 + 2 * NV + i] = c[2]; }
    const n0 = a4 + 3 * NV, idx = at + 4 * (6 * NV + 8 * NF);
    for (let f = 0; f < nf; f++) { const L = g.f[f]; let nx = 0, ny = 0, nz = 0; for (let i = 0; i < L.length; i++) { const a = g.p[L[i]], b = g.p[L[(i + 1) % L.length]]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); } const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; const c = g.p[L[0]]; const out = nx * c[0] + ny * c[1] + nz * c[2] < 0; if (out) { nx = -nx; ny = -ny; nz = -nz; } let off = -1e9; for (const q of g.p) off = Math.max(off, nx * q[0] + ny * q[1] + nz * q[2]); F[n0 + f] = nx; F[n0 + NF + f] = ny; F[n0 + 2 * NF + f] = nz; F[n0 + 3 * NF + f] = off; U[idx + f] = L.length; for (let i = 0; i < L.length; i++) U[idx + NF + f * 8 + i] = out ? L[L.length - 1 - i] : L[i]; }
    for (let k = 0; k < 3; k++) { this.CO[i3 + k] = 0; for (let m = 0; m < 3; m++) this.CO[i3 + k] += A[m * 3 + k] * (lo[m] + hi[m]) / 2; this.HS[i3 + k] = (hi[k] - lo[k]) / 2; } this.XL.set(A, id * 9);
    // turning resistance of the box around it, about the piece's own axes
    const E = [0, 1, 2].map((k) => (hi[k] - lo[k]) ** 2), M = [E[1] + E[2], E[0] + E[2], E[0] + E[1]]; this.IM[id] = 1 / mass; for (let k = 0; k < 3; k++) { let q2 = 0; for (let m = 0; m < 3; m++) q2 += A[m * 3 + k] ** 2 * M[m]; this.II[i3 + k] = state === KIN ? 0 : 12 / (mass * Math.max(0.01, q2)); }
    P[o] = p[0]; P[o + 1] = p[1]; P[o + 2] = p[2]; P[o + 3] = q[0]; P[o + 4] = q[1]; P[o + 5] = q[2]; P[o + 6] = q[3]; for (let k = 0; k < 3; k++) { this.V[i3 + k] = v[k]; this.W[i3 + k] = w[k]; } this.MU[id] = mu; this.CRU[id] = crush; this.FLAG[id] = flag; this.x.put(id, state); this.n = Math.max(this.n, id + 1); return true;
  }
  remove(id) { this.x.drop(id); }
  /** Gives a loose box another size where it is. */
  reshape(id, size, mass) { const o = id * 7, i = id * 3; this.add(id, { size, p: [...this.P.subarray(o, o + 3)], q: [...this.P.subarray(o + 3, o + 7)], v: [...this.V.subarray(i, i + 3)], w: [...this.W.subarray(i, i + 3)], mass, mu: this.MU[id], crush: this.CRU[id] }); }
  /** Where a floor or column has to be at the end of the next step. */
  target(id, p, q) { const o = id * 7, K = this.KT; K[o] = p[0]; K[o + 1] = p[1]; K[o + 2] = p[2]; K[o + 3] = q[0]; K[o + 4] = q[1]; K[o + 5] = q[2]; K[o + 6] = q[3]; }
  /** Where a long piece can break. sets: [{ axis, lo, hi, cuts: [...], strength: [...], cap: [moment, moment, shear] }]; moments are about the next two axes in order. */
  grain(id, sets) {
    const at = this.x.slot(id); if (!at) return; const I = new Int32Array(this.mem, at, 5), F = new Float32Array(this.mem, at, this.ss / 4), L0 = 5, H0 = 7, C0 = 9, F0 = C0 + 2 * NC, W0 = F0 + 2 * NC, K0 = W0 + 2 * NC;
    sets.forEach((s, q) => { const n = Math.min(NC, s.cuts.length); I[1 + q] = n; I[3 + q] = s.axis; F[L0 + q] = s.lo; F[H0 + q] = s.hi; for (let i = 0; i < n; i++) { F[C0 + q * NC + i] = s.cuts[i]; F[F0 + q * NC + i] = s.strength ? s.strength[i] : 1; F[W0 + q * NC + i] = s.wear?.[i] || 0; } for (let k = 0; k < 3; k++) F[K0 + q * 3 + k] = s.cap[k]; });
  }
  /** From now on this plane of a piece holds so many times more. */
  firmer(id, q, k, by) { this.x.firmer(id, q, k, by); }
  /** How far each plane of a piece was loaded in the last step (1: cracks). */
  peaks(id) { const s = this.x.peaks(id); return s ? new Float32Array(this.mem, s, 2 * NC) : null; }
  /** Bars from a to b through one place. moment: what the bare bars resist in bending; full: what the whole section does before its concrete is gone; most: how far they can be bent in all before they snap, rad. */
  join(a, b, at, cap, moment, most, full = 0) { return this.x.join(a, b, at[0], at[1], at[2], cap, moment, most, full); }
  unjoin(j) { this.x.unjoin(j); }
  step(dt, g, iters = 5, mayRest = true) { return this.x.step(dt, g[0], g[1], g[2], iters, mayRest ? 1 : 0); }
  /** Calls fn(kind, body, a, b, x, y, z, v) for everything that happened in the last step. */
  events(fn) { const n = this.x.count(4), E = this.EV; for (let i = 0, o = 0; i < n; i++, o += 8) fn(E[o], E[o + 1], E[o + 2], E[o + 3], E[o + 4], E[o + 5], E[o + 6], E[o + 7]); }
  ray(x, y, z, far, skip = -1) { const b = this.x.ray(x, y, z, far, skip); this.hit = b; return this.x.rayY(); }
  count(k) { return this.x.count(k); }
}
