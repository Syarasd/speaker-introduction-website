// JavaScript side of the WebAssembly frame solver: loads a model and exposes its memory as arrays.
import wasmSimd from './frame-wasm.js';
import wasmPlain from './frame-plain-wasm.js';
import { simd } from './simd.js';
import { ELEM_FIELDS, TRUSS_FIELDS, EF, TF } from './model.js';

const bytes = () => {
  const wasmB64 = simd ? wasmSimd : wasmPlain;
  if (typeof Buffer !== 'undefined') return Buffer.from(wasmB64, 'base64');
  const s = atob(wasmB64), a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return a;
};
let compiled = null;
export const newInstance = () => new WebAssembly.Instance((compiled ||= new WebAssembly.Module(bytes())), {});
export const MAX_BATCH = 4096;

export class Frame {
  constructor(model, crew = null) {
    if (crew) { crew.x.rewind(); this.x = crew.frame; crew.x.muster(); } else this.x = newInstance().exports;
    const w = this.x, { nn, ne, nt } = model; w.init(nn, ne, nt, nn); if (model.details) w.initDetails(model.details.sections, model.details.members, nn, ne); const mem = w.memory.buffer;
    const f = (k, n) => new Float64Array(mem, w.ptr(k), n), i = (k, n) => new Int32Array(mem, w.ptr(k), n);
    this.ES = w.sizes(0); this.TS = w.sizes(1); this.CS = w.sizes(2);
    if (this.ES !== ELEM_FIELDS.length || this.TS !== TRUSS_FIELDS.length) throw new Error('solver layout mismatch');
    this.model = model; this.nn = nn; this.ne = ne; this.nt = nt; this.nc = 0;
    this.X = f(0, nn * 3); this.Q = f(1, nn * 4); this.V = f(2, nn * 3); this.W = f(3, nn * 3); this.F = f(4, nn * 3);
    this.FX = f(6, nn * 3); this.TX = f(7, nn * 3); this.mass = f(8, nn); this.inertia = f(9, nn); this.fixed = i(10, nn);
    this.E = f(11, ne * this.ES); this.EN = i(12, ne * 6); this.T = f(13, nt * this.TS); this.TN = i(14, nt * 4);
    this.C = f(15, nn * this.CS); this.CN = i(16, nn * 6);
    this.AG = f(17, MAX_BATCH * 3); this.energy = f(18, 12); this.react = f(19, 3); this.R = f(20, nn * 9);
    this.X.set(model.pos); this.mass.set(model.mass); this.inertia.set(model.inertia); this.fixed.set(model.fixed);
    this.E.set(model.ed); this.EN.set(model.ei); this.T.set(model.td); this.TN.set(model.ti);
    for (let n = 0; n < nn; n++) this.Q[n * 4] = 1;
    this.setCounts(); if (model.perFloor) w.storeys(model.perFloor);
    w.updateRot();
    for (let e = 0; e < ne; e++) w.refreshStiffness(e);
    this.alpha = model.props.alpha;
    w.params(this.alpha, 9.81);
  }
  setCounts() { this.x.counts(this.nn, this.ne, this.nt, this.nc); }
  /** Lets gravity find its equilibrium, then builds partitions and slabs stress-free into that shape. */
  settle(dt) {
    this.AG.fill(0);
    for (const [alpha, time] of [[25, 0.6], [8, 0.8]]) {
      this.x.params(alpha, 9.81);
      let n = Math.round(time / dt);
      while (n > 0) {
        const k = Math.min(n, 200); this.x.step(k, dt); n -= k;
        if (alpha === 25) for (let i = 0; i < this.V.length; i++) { this.V[i] *= 0.6; this.W[i] *= 0.6; }
      }
    }
    for (let t = 0; t < this.nt; t++) {
      const o = t * this.TS; this.T[o + TF.L0] = this.T[o + TF.len]; this.T[o + TF.up] = 0; this.T[o + TF.N] = 0; this.T[o + TF.smax] = 0; this.T[o + TF.f] = 1; this.T[o + TF.cum] = 0; this.T[o + TF.Ep] = 0;
    }
    this.x.params(8, 9.81); this.x.step(Math.round(0.6 / dt), dt);
    this.x.params(this.alpha, 9.81);
    this.energy.fill(0);
    this.restX = Float64Array.from(this.X);
    this.elastic0 = this.x.elastic();
  }
  el(e, name) { return this.E[e * this.ES + EF[name]]; }
  tr(t, name) { return this.T[t * this.TS + TF[name]]; }
  dead(e) { return this.EN[e * 6 + 5] !== 0; }
  kill(e) { this.EN[e * 6 + 5] = 1; }
  /** Terms of the energy balance, J. */
  balance() {
    const e = this.energy;
    const kinetic = this.x.kinetic(), stored = this.x.elastic() - this.elastic0;
    return { kinetic, stored, plastic: e[3] + e[4], damping: e[2] + e[8], contact: e[5], internal: e[1], input: e[6], gravity: e[7], debris: e[9] };
  }
}
