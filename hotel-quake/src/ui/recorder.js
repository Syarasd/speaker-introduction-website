// Keeps the whole run in memory so it can be replayed from any camera.
import { H, LAYOUT } from '../physics/protocol.js';
const BYTES = ['damage', 'shear', 'crush', 'state', 'walls', 'panel', 'crack', 'module', 'cars', 'gone'], FLOATS = ['head', 'drift', 'peak', 'X', 'room', 'lamp', 'tree', 'fix'];
const STEP = 1 / 30, KEY = 45;

export class Recorder {
  constructor(maxBodies) { this.max = maxBodies; this.clear(); }
  clear() { this.frames = []; this.events = []; this.pending = new Map(); this.full = new Float32Array(this.max * 7); this.last = -1; this.memory = 0; this.n = 0; }
  get start() { return this.frames.length ? this.frames[0].t : 0; }
  get end() { return this.frames.length ? this.frames[this.frames.length - 1].t : 0; }
  /** Adds a live snapshot (view from the worker) and its events. The moment of a pause is always kept. */
  add(v, events, exact = false) {
    for (const e of events) this.events.push(e);
    const M = v.moved; for (let i = 0; i < M.length; i += 8) { const id = M[i]; this.full.set(M.subarray(i + 1, i + 8), id * 7); this.pending.set(id, 1); }
    const t = v.head[H.time]; if (t - this.last < STEP - 1e-6 && this.frames.length && !exact) return; if (t <= this.last) return;
    this.last = t; const prev = this.frames[this.frames.length - 1], f = { t };
    for (const k of FLOATS) f[k] = v[k].slice(); const q = v.Q, Q = (f.Q = new Int16Array(q.length)); for (let i = 0; i < q.length; i++) Q[i] = q[i] * 32767;
    for (const k of BYTES) { const a = v[k]; let same = !!prev; if (same) { const b = prev[k]; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { same = false; break; } } f[k] = same ? prev[k] : a.slice(); }
    const n = this.pending.size, m = (f.moved = new Float32Array(n * 8)); let i = 0; for (const id of this.pending.keys()) { m[i] = id; m.set(this.full.subarray(id * 7, id * 7 + 7), i + 1); i += 8; } this.pending.clear();
    if (this.n++ % KEY === 0) f.key = this.full.slice(0, (v.head[H.bodies] + 1) * 7);
    this.memory += f.size = 24000 + n * 32 + (f.key ? f.key.byteLength : 0); this.frames.push(f); if (this.memory > this.limit) this.trim();
  }
  /** Most memory a recording may take. What is oldest goes first, always up to a picture that stands on its own. */
  limit = (globalThis.navigator?.deviceMemory || 8) <= 4 ? 140e6 : 380e6;
  trim() { let k = 1; while (k < this.frames.length && (!this.frames[k].key || this.memory > this.limit * 0.9)) { this.memory -= this.frames[k - 1].size; k++; if (this.frames[k]?.key && this.memory <= this.limit * 0.9) break; } while (k < this.frames.length && !this.frames[k].key) k++; if (k >= this.frames.length) return; this.frames.splice(0, k); this.memory = this.frames.reduce((s, f) => s + f.size, 0); const t = this.frames[0].t; let e = 0; while (e < this.events.length && this.events[e].t < t) e++; this.events.splice(0, e); this.cut = true; }
  index(t) { const F = this.frames; let a = 0, b = F.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (F[m].t <= t) a = m; else b = m - 1; } return a; }
  /** Body poses at frame i, rebuilt from the nearest key frame. */
  bodies(i, out) { let k = i; while (!this.frames[k].key) k--; out.fill(0); out.set(this.frames[k].key); for (let j = k + 1; j <= i; j++) this.apply(j, out); }
  apply(j, out) { const m = this.frames[j].moved; for (let i = 0; i < m.length; i += 8) out.set(m.subarray(i + 1, i + 8), m[i] * 7); }
}
export { LAYOUT };
