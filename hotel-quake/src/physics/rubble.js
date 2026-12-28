// Everything smaller than a rigid piece, and the book-keeping of weight. Mixed into Simulation.
//  - Small pieces (8 to 45 cm) fly on simple curves. Each flight is sent once, when it starts; the page works out the
//    position at any moment, so tens of thousands cost little and a replay shows exactly the same ones.
//  - Finer material is a layer on a 0.5 m grid that keeps its volume and slides to its natural slope.
//  - Material caught between two floors is kept per floor and decides how far apart they come to rest.
import { B as BD, PER_FLOOR, NCOL, NELEM, NPANEL, PANELS_PER_FLOOR, SLAB_T, BEAM_D, FACADE, G0, elemStory, colSize, panelInfo, panelLevel, beamInfo } from './building.js';
import { MODULES, OUT } from './facade.js';
import { KIND, MAT, THING } from './shapes.js';
import { box } from './poly.js';
import { DENSITY } from './fragments.js';
import { qRot, baryQuad } from './sim.js';
import RAPIER from '@dimforge/rapier3d-compat';

import { CELL, SOLID, TALUS, MAXSMALL, FRACTAL } from './limits.js';
const TICK = 0.008, SMIN = 0.08, SMAX = 0.45;
/** Weight that stays on a floor slab when it breaks: screed and tiles. The rest of the finishes are partitions, pipes and furniture. */
export const SCREED = 100, LOOSE_SOLID = 1500;

export const Rubble = {
  startRubble() {
    const reach = 34 + BD.height * 0.25; this.gx0 = Math.floor(BD.x0 - reach); this.gz0 = Math.floor(-reach); this.gw = Math.ceil((BD.length + 2 * reach) / CELL); this.gd = Math.ceil((BD.depth + 2 * reach) / CELL); const n = this.gw * this.gd;
    this.heap = new Float32Array(n); this.top = new Float32Array(n); this.stones = new Float32Array(n); this.heapSent = new Float32Array(n); this.hot = new Set();         // fine material (m3 of solid per cell), height of what lies there, and of small pieces
    const m = MAXSMALL; this.sN = 0; this.sP = new Float32Array(m * 3); this.sV = new Float32Array(m * 3); this.sS = new Float32Array(m); this.sHop = new Uint8Array(m); this.flying = []; this.hops = []; this.smallMass = 0; this.heapMass = 0;
    this.trap = new Float32Array(NPANEL + 1); this.trapMass = 0; this.held = new Float32Array(NPANEL + 1); this.shed = new Float32Array(NELEM); this.shedLoss = new Float32Array(NELEM); this.left = Float64Array.from(this.model.panelMass); this.spilled = new Uint8Array(NPANEL); this.things = 0;
    // each facade module's share of the weight that hangs on the edge beams
    let edge = 0, wide = 0; for (let e = NCOL; e < NELEM; e++) if (beamInfo(e).edge) edge += FACADE * beamInfo(e).len; for (const q of MODULES) wide += q.width; this.moduleMass = MODULES.map((q) => (edge * q.width) / wide); this.facadeAll = edge;
    let w = 0; for (const q of this.model.elemMass) w += q; for (const q of this.model.panelMass) w += q; this.weight0 = w;
    // what lies on a floor from the start is caught there when the next one lands on it
    for (let p = 0; p < NPANEL; p++) { const { w: a, d } = panelInfo(p); this.trap[p] = (a * d * 0.45 * 245) / LOOSE_SOLID; } this.trap[NPANEL] = 0; this.trapOwn = Float32Array.from(this.trap);        // that share is counted with the floor itself, not twice
  },
  // ---- where things land ------------------------------------------------------------------------
  cellAt(x, z) { const i = Math.floor((x - this.gx0) / CELL), j = Math.floor((z - this.gz0) / CELL); return i < 1 || j < 1 || i >= this.gw - 1 || j >= this.gd - 1 ? -1 : j * this.gw + i; },
  layer(c) { return this.heap[c] / (CELL * CELL * SOLID); },
  heightAt(c) { return this.top[c] + this.layer(c) + this.stones[c]; },
  /** Upper outline of everything big that has come to rest, refreshed a few times per second. */
  mapTop() {
    const T = this.top, X = this.frame.X; T.fill(0); const put = (x, z, r1, r2, y) => { const i0 = Math.floor((x - r1 - this.gx0) / CELL), i1 = Math.floor((x + r1 - this.gx0) / CELL), j0 = Math.floor((z - r2 - this.gz0) / CELL), j1 = Math.floor((z + r2 - this.gz0) / CELL); for (let j = Math.max(0, j0); j <= Math.min(this.gd - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(this.gw - 1, i1); i++) { const c = j * this.gw + i; if (y > T[c]) T[c] = y; } };
    for (let p = 0; p < NPANEL; p++) if (this.panelState[p] !== 2) { const q = this.panelN[p]; let x = 0, y = 0, z = 0; for (const n of q) { x += X[n * 3] / 4; y += X[n * 3 + 1] / 4; z += X[n * 3 + 2] / 4; } const { w, d } = panelInfo(p); put(x, z, w / 2, d / 2, y); }
    for (const b of this.bodies) { if (b.kind !== KIND.PIECE || !b.state || (b.state === 1 && Math.hypot(...b.vel) > 0.6)) continue; const o = b.id * 7, B = this.BP, s = b.size, qx = B[o + 3], qy = B[o + 4], qz = B[o + 5], qw = B[o + 6], e = (r, k) => Math.abs(k === 0 ? (r === 0 ? 1 - 2 * (qy * qy + qz * qz) : r === 1 ? 2 * (qx * qy + qw * qz) : 2 * (qx * qz - qw * qy)) : k === 1 ? (r === 0 ? 2 * (qx * qy - qw * qz) : r === 1 ? 1 - 2 * (qx * qx + qz * qz) : 2 * (qy * qz + qw * qx)) : r === 0 ? 2 * (qx * qz + qw * qy) : r === 1 ? 2 * (qy * qz - qw * qx) : 1 - 2 * (qx * qx + qy * qy)), h = (r) => (e(r, 0) * s[0] + e(r, 1) * s[1] + e(r, 2) * s[2]) / 2; put(B[o], B[o + 2], h(0) * 0.72, h(2) * 0.72, B[o + 1] + h(1) * 0.8); }
  },
  // ---- small pieces --------------------------------------------------------------------------------
  /**
   * Broken-off material. mass in kg, v: speed of what it came from, kick: how hard it is thrown apart (m/s).
   * Under a floor it stays there and props the floors apart; in the open it becomes pieces and finer material.
   */
  toFines(p, mass, v = [0, 0, 0], thick = 0.2, kick = 1.6) {
    if (!(mass > 0)) return; const c = this.cellAt(p[0], p[2]); if (c < 0) { this.heapMass += mass; return; }
    let below = -1, over = 1e9, under = -1; if (this.boxes) for (let q = 0; q < NPANEL; q++) { const k = q * 4, b = this.boxes; if (this.panelState[q] === 2 || p[0] < b[k] || p[0] > b[k + 1] || p[2] < b[k + 2] || p[2] > b[k + 3]) continue; const n = this.panelN[q], y = (this.frame.X[n[0] * 3 + 1] + this.frame.X[n[3] * 3 + 1]) / 2; if (y > p[1] + 0.1) over = Math.min(over, y); else if (y > under) { under = y; below = q; } }
    const inside = !this.outside && over < 1e8 && (below >= 0 || over - p[1] < 2.2 || this.collapsed);
    if (inside) { this.trap[below < 0 ? NPANEL : below] += mass / DENSITY; this.trapMass += mass; if (below < 0) this.addRubble(p[0], p[2], mass / DENSITY); return; }
    // open to the outside: pieces with a natural mix of sizes, many small for each large one
    const V = mass / DENSITY, r = this.random, many = Math.min(this.sN < 30000 ? 60 : 34, Math.ceil(V / 0.006)); let used = 0;
    for (let i = 0; i < many && this.sN < MAXSMALL && used < 0.62 * V; i++) { const s = SMIN * Math.pow(1 - r() * (1 - Math.pow(SMIN / SMAX, FRACTAL)), -1 / FRACTAL), vol = s * s * s * 0.52; if (used + vol > 0.62 * V) continue; used += vol; const a = r() * 6.283, u = kick * (0.3 + 1.1 * r()), e = 0.35 * Math.min(1, thick * 3); this.fly([p[0] + (r() - 0.5) * 2 * e, Math.max(0.05, p[1] + (r() - 0.5) * 2 * e), p[2] + (r() - 0.5) * 2 * e], [v[0] * 0.8 + Math.cos(a) * u, v[1] * 0.8 + (r() - 0.2) * u, v[2] * 0.8 + Math.sin(a) * u], s); }
    this.smallMass += used * DENSITY; this.pour(p[0] + v[0] * 0.25, p[2] + v[2] * 0.25, V - used, 1.2 + 1.6 * r());
  },
  /** Adds finer material around a place. */
  pour(x, z, V, spread) {
    if (!(V > 0)) return; this.heapMass += V * DENSITY; const n = Math.min(24, Math.max(4, Math.ceil(V / 0.02))), r = this.random; for (let i = 0; i < n; i++) { const a = r() * 6.283, d = spread * Math.sqrt(-0.7 * Math.log(1 - 0.98 * r())), c = this.cellAt(x + Math.cos(a) * d, z + Math.sin(a) * d); if (c < 0) { this.lostEdge = (this.lostEdge || 0) + V / n; continue; } this.heap[c] += V / n; this.hot.add(c); } this.addRubble(x, z, V);
  },
  fly(p, v, s) { const i = this.sN++; this.sP.set(p, i * 3); this.sV.set(v, i * 3); this.sS[i] = s; this.sHop[i] = 0; this.flying.push(i); this.hop(i, 0); },
  hop(i, rest) { const o = i * 3, P = this.sP, V = this.sV; this.hops.push(i, rest, P[o], P[o + 1], P[o + 2], V[o], V[o + 1], V[o + 2], this.sS[i]); },
  stepSmall() {
    if (this.flying.length) {
      const P = this.sP, V = this.sV, stay = [], r = this.random;
      for (const i of this.flying) {
        const o = i * 3; V[o + 1] -= G0 * TICK; P[o] += V[o] * TICK; P[o + 1] += V[o + 1] * TICK; P[o + 2] += V[o + 2] * TICK; const c = this.cellAt(P[o], P[o + 2]), s = this.sS[i]; let g = 0; if (c >= 0) { g = this.heightAt(c); if (g > P[o + 1] + 0.7 + s) g = P[o + 1] > this.layer(c) + 0.4 ? -1 : this.layer(c); }   // born under a floor that still stands: only the ground counts
        const base = g + s * 0.36; if (g < 0 || P[o + 1] > base) { if (P[o + 1] < -1) { P[o + 1] = s * 0.3; V[o] = V[o + 1] = V[o + 2] = 0; this.hop(i, 1); continue; } stay.push(i); continue; }
        // the map is coarse: ask what is really under it before it lands on something big
        if (c >= 0 && g > this.layer(c) + this.stones[c] + 0.15) { const real = Math.max(this.ray(P[o], P[o + 1] + s, P[o + 2], P[o + 1] + s + 1, null), this.layer(c) + this.stones[c]); if (P[o + 1] - real > s * 0.36 + 0.12) { stay.push(i); continue; } P[o + 1] = real + s * 0.36; }
        const rest = c >= 0 ? Math.max(P[o + 1], this.layer(c) + this.stones[c] + s * 0.36) : s * 0.36; P[o + 1] = rest; let gx = 0, gz = 0; if (c >= 0) { const w = this.gw; gx = (this.heightAt(c + 1) - this.heightAt(c - 1)) / (2 * CELL); gz = (this.heightAt(c + w) - this.heightAt(c - w)) / (2 * CELL); gx = Math.max(-2, Math.min(2, gx)); gz = Math.max(-2, Math.min(2, gz)); } const steep = Math.hypot(gx, gz), hard = -V[o + 1];
        // lands: bounces a little, rolls on down a slope steeper than loose rubble can hold, or stays
        if (this.sHop[i] < 9 && (hard > 2.2 || steep > TALUS)) { this.sHop[i]++; const k = 0.5, up = Math.min(1.8, hard * (0.12 + 0.12 * r())), d = steep > TALUS ? (0.9 + 0.8 * r()) / steep : 0; P[o + 1] = rest + 0.01; V[o] = V[o] * k - gx * d + (r() - 0.5) * 0.7; V[o + 2] = V[o + 2] * k - gz * d + (r() - 0.5) * 0.7; V[o + 1] = up + (d ? 0.5 : 0); this.hop(i, 0); stay.push(i); continue; }
        V[o] = V[o + 1] = V[o + 2] = 0; if (c >= 0) this.stones[c] += (s * s * s * 0.52) / (CELL * CELL * SOLID); this.hop(i, 1);
      }
      this.flying = stay;
    }
    if (this.failing && this.ticks % 24 === 0) { this.mapTop(); this.recheck(); }
    if (this.ticks % 3 === 0) this.shakeLoose(); if (this.hot.size && this.ticks % 3 === 0) for (let k = 0; k < 3 && this.hot.size; k++) this.slide();
    if (this.ticks % 24 === 12 && this.heapMass > 0) { const id = [], h = []; for (let c = 0; c < this.heap.length; c++) if (Math.abs(this.heap[c] - this.heapSent[c]) > 0.002) { this.heapSent[c] = this.heap[c]; id.push(c); h.push(this.heap[c]); } if (id.length) this.emit('heap', 0, 0, 0, 0, { cells: Uint32Array.from(id), h: Float32Array.from(h) }); }
    if (this.hops.length) { this.emit('grit', 0, 0, 0, 0, { d: Float32Array.from(this.hops) }); this.hops.length = 0; }
  },
  /** Small pieces whose support has gone fall again; a sixth of them per call. */
  recheck() { const P = this.sP, k = (this.turn = ((this.turn || 0) + 1) % 6), fly = new Set(this.flying); for (let i = k; i < this.sN; i += 6) { const o = i * 3, c = this.cellAt(P[o], P[o + 2]); if (c < 0 || fly.has(i)) continue; const s = this.sS[i], floor = this.layer(c) + this.stones[c]; if (P[o + 1] - s * 0.36 < floor + 0.12) continue; const g = Math.max(floor, this.ray(P[o], P[o + 1] + s * 0.2, P[o + 2], P[o + 1] + s + 1, null)); if (P[o + 1] - s * 0.36 > g + 0.14) { this.stones[c] = Math.max(0, this.stones[c] - (s * s * s * 0.52) / (CELL * CELL * SOLID)); this.sHop[i] = 4; this.flying.push(i); this.hop(i, 0); } } },
  /** Loose material keeps no slope steeper than 35 degrees (less while the ground shakes). */
  steepest() { const a = this.motion.a; return Math.max(0.55, 1 - Math.hypot(a[0], a[2]) / G0); },
  /** The harder it shakes, the flatter a slope has to be to stay: look at the whole heap again each time that falls. */
  shakeLoose() { const l = this.steepest(); if (l < (this.stood ?? 1) - 0.02) { this.stood = l; this.loosen(); } },
  slide() {
    const w = this.gw, lim = TALUS * CELL * this.steepest(), next = new Set(), H = this.heap, k = CELL * CELL * SOLID;
    for (const c of this.hot) { const i = c % w; if (i < 1 || i >= w - 1 || c < w || c >= H.length - w || H[c] <= 1e-6) continue; const h = H[c] / k; let best = 0, to = -1; for (const d of [1, -1, w, -w]) { const e = h - H[c + d] / k; if (e > best) { best = e; to = c + d; } } if (best > lim * 1.02) { const m = Math.min(H[c], (best - lim) * 0.5 * k); H[c] -= m; H[to] += m; for (const q of [c, to, c - 1, c + 1, c - w, c + w]) next.add(q); } } this.hot = next;
  },
  /** An aftershock loosens the heap again. */
  loosen() { for (let c = 0; c < this.heap.length; c++) if (this.heap[c] > 0.004) this.hot.add(c); },

  // ---- concrete that falls off members that still stand -----------------------------------------------
  crumble(e, raw) {
    let c = 0, k = 0; for (let s = 0; s < 2; s++) for (let i = 0; i < 36; i++) { const r = Math.floor(i / 6), t = i % 6, v = raw.loss[s * 36 + i]; if (r === 0 || r === 5 || t === 0 || t === 5) c += v > 0.5 ? v : 0; else k += Math.max(0, v - 0.45); }
    const col = e < NCOL, b = col ? colSize(elemStory(e)) : 0.5, h = col ? b : BEAM_D, ck = raw.ck, V = c * 0.055 * (h / 6) * b * 0.42 + k * (h / 6) * (b / 6) * b * 0.45 + (ck ? ck.spall * 2 * 0.055 * 4 * b * 0.8 + ck.crush * b * h : 0), all = Math.min(0.34 * this.model.elemMass[e], V * DENSITY), d = all - this.shed[e]; if (d < 1.5) return; this.shed[e] = all;
    const f = this.frame, X = f.X, a = f.EN[e * 6] * 3, z = f.EN[e * 6 + 1] * 3, s0 = raw.loss.subarray(0, 36).reduce((x, y) => x + y, 0), s1 = raw.loss.subarray(36).reduce((x, y) => x + y, 0), t = ck?.split ? ck.at : s0 > s1 ? 0.12 : 0.88, p = [0, 1, 2].map((q) => X[a + q] * (1 - t) + X[z + q] * t); if (col) p[1] = X[a + 1] + (X[z + 1] - BEAM_D - X[a + 1]) * t; const an = this.random() * 6.283; p[0] += Math.cos(an) * b * 0.55; p[2] += Math.sin(an) * b * 0.55; this.toFines(p, d, [f.V[a], f.V[a + 1], f.V[a + 2]], b * 0.6, 1.0);
  },

  // ---- rooms and facade: what is inside comes out ------------------------------------------------------
  thing(name, p, q, v, mass, size) { const t = THING[name]; if (!t) return 0; const s = size || t.size, m = mass || t.mass; if (this.things > 1500) return 0; this.things++; const id = this.addPiece(this.addRoot({ type: 'plain', thing: name }, p, q), MAT.THING, box([-s[0] / 2, -s[1] / 2, -s[2] / 2], [s[0] / 2, s[1] / 2, s[2] / 2]), m, () => v, [(this.random() - 0.5) * 2, (this.random() - 0.5) * 2, (this.random() - 0.5) * 2], { friction: t.mu || 0.5 }); if (id >= 0) { this.bodies[id].thing = name; return m; } return m; },
  /** Contents of the rooms on panel p become loose objects, moving with the floor. */
  spill(p, v) {
    if (this.spilled[p]) return 0; this.spilled[p] = 1; const info = panelInfo(p); if (info.kind !== 'room' || panelLevel(p) >= BD.stories) return 0; const f = this.frame, n = this.panelN[p], X = f.X, r = this.random, C = [0, 1, 2].map((k) => (X[n[0] * 3 + k] + X[n[1] * 3 + k] + X[n[2] * 3 + k] + X[n[3] * 3 + k]) / 4), front = info.iz === 0 ? -1 : 1, list = ['mattress', 'mattress', 'headboard', 'wardrobe', 'door', 'ac', 'curtain', 'pipe', 'panel', 'panel', 'nightstand', 'door', 'mattress']; let out = 0;
    for (const name of list) { if (r() < 0.42) continue; const a = r() * 6.283, yaw = [0, Math.sin(a / 2), 0, Math.cos(a / 2)], s = THING[name].size, blown = r() < 0.6, at = [C[0] + (r() - 0.5) * info.w * 0.7, C[1] + 0.15 + (name === 'wardrobe' || name === 'door' ? s[1] / 2 : s[1] / 2 + r() * 0.8), C[2] + front * (blown ? 0.5 * info.d + 0.6 + 1.2 * r() : (0.1 + 0.32 * r()) * info.d)]; out += this.thing(name, at, yaw, blown ? [v[0] + (r() - 0.5) * 2, v[1] * 0.5 + r(), v[2] + front * (1 + 3 * r())] : v); } /* the air of the closing storey carries much of it out of the open side */ return out;
  },
  /** Everything that stood on a floor leaves with it. Returns the weight that stays on the slab as screed and tiles. */
  loseRoom(p, mo, c) {
    const { w, d } = panelInfo(p), keep = Math.min(this.left[p], this.model.panelSlabMass[p] + SCREED * w * d); let loose = this.left[p] - keep; loose -= this.spill(p, mo.v); this.left[p] = 0; this.dropTrap(p); if (loose > 0) { const r = this.random; for (let i = 0; i < 3; i++) this.toFines([c[0] + (r() - 0.5) * w * 0.8, c[1] + 0.4, c[2] + (r() - 0.5) * d * 0.8], loose / 3, mo.v, 0.6, 2.2); } return keep;
  },

  // ---- how far apart two floors come to rest ---------------------------------------------------------------
  /** Thickness of what lies between joint n's floor and the panel (or ground) under it. */
  between(n, bp) {
    const f = this.frame, c = n % PER_FLOOR; let beams = 0; for (const b of BD.beams) if ((b.a === c || b.b === c) && !f.dead(NCOL + (Math.floor(n / PER_FLOOR) - 1) * BD.beams.length + b.id)) beams++;
    const area = bp >= 0 ? panelInfo(bp).w * panelInfo(bp).d : 40, loose = Math.max(0.04, ((bp >= 0 ? this.trap[bp] + this.held[bp] : 0) * 1.45) / area);
    return Math.max(beams > 0 ? BEAM_D * (beams > 2 ? 1 : 0.8) : SLAB_T + 0.05, SLAB_T + Math.max(loose, this.propped(n, bp))) + 0.03;         // loose material fills the space between the beams first
  },
  /** How high the broken concrete that really lies under this joint holds the floor up. A slab folds over a hard point,
      with its creases about half a span away, so a piece further off holds the joint up less.
      Each piece carries no more than what makes it punch through the slab (0.33 √fc over a perimeter half the slab's
      effective depth away), so under the weight of many floors the highest pieces go through and the floor comes down onto
      the next ones, until the pieces reached have used up the energy it landed with and carry what lies on it. */
  propped(n, bp) {
    const X = this.frame.X, P = this.BP, x = X[n * 3], y = X[n * 3 + 1], z = X[n * 3 + 2], w = [0, 0, 0, 0], reach = bp >= 0 ? Math.max(panelInfo(bp).w, panelInfo(bp).d) / 2 : 3.5, deep = SLAB_T - 0.03, punch = 0.33e6 * Math.sqrt(BD.params.fc) * deep, on = [], V = this.frame.V; let load = 0, E = 0, v0 = 0; if (bp >= 0) for (const q of this.panelN[bp]) v0 += V[q * 3 + 1] / 4; for (let k = n; k < this.frame.nn; k += PER_FLOOR) if (!this.nodeGone[k]) { const m = this.frame.mass[k]; load += m * G0; E += 0.5 * m * Math.min(0, V[k * 3 + 1] - v0) ** 2; }
    for (const b of this.bodies) {
      if (!b.state || b.kind !== KIND.PIECE || b.mat > MAT.CORE) continue;                  // furniture and light walls are crushed flat; their volume is in the loose material
      const o = b.id * 7, d = Math.hypot(P[o] - x, P[o + 2] - z); if (d >= reach || P[o + 1] > y + 0.3) continue;
      const under = bp >= 0 ? baryQuad(X, this.panelN[bp], P[o], P[o + 2], w, 0.02) : this.rubbleAt(P[o], P[o + 2]); if (under === null || P[o + 1] < under - 0.3) continue;
      const qx = P[o + 3], qy = P[o + 4], qz = P[o + 5], qw = P[o + 6], tall = Math.abs(2 * (qx * qy + qz * qw)) * b.size[0] + Math.abs(1 - 2 * (qx * qx + qz * qz)) * b.size[1] + Math.abs(2 * (qy * qz - qx * qw)) * b.size[2];
      const h = b.state === 1 ? Math.min(...b.size) : P[o + 1] + tall / 2 - under;           // a loose piece is pressed down onto its flat side
      if (P[o + 1] - tall / 2 - under > 3 || h <= 0) continue; const near = 1 - d / reach, foot = Math.sqrt((b.size[0] * b.size[1] * b.size[2]) / Math.max(0.05, h)); on.push([h * near, punch * 4 * (foot + deep) * near]);
    }
    on.sort((a, b) => b[0] - a[0]); let held = 0; for (let i = 0; i < on.length; i++) { const h = on[i][0], next = i + 1 < on.length ? on[i + 1][0] : 0; held += on[i][1]; const net = held - load, use = net * (h - next); if (net > 0 && E <= use) return h - E / net; E -= use; } return 0;
  },

  // ---- pieces at rest ------------------------------------------------------------------------------------------
  /** A piece that has not moved for a second is held where it lies. It costs nothing until something disturbs it. */
  settleBody(b) {
    // deep inside the heap, where nothing can be seen and hardly anything can move, a shorter look is enough
    const o = b.id * 7, B = this.BP, c0 = this.cellAt(B[o], B[o + 2]), deep = this.collapsed && c0 >= 0 && B[o + 1] < this.top[c0] - 1.3, every = deep ? 12 : 24; if ((this.ticks + b.id) % every) return; const r = (b.restAt ||= [1e9, 0, 0, 0]), a = Math.abs(this.motion.a[0]) + Math.abs(this.motion.a[2]); const d = Math.hypot(B[o] - r[0], B[o + 1] - r[1], B[o + 2] - r[2]); r[0] = B[o]; r[1] = B[o + 1]; r[2] = B[o + 2];
    if (deep && this.time - b.born > 0.3 && (d < 0.02 || (this.quiet > 1.5 && d < 0.25))) r[3] = 3; else
    if (d > 0.018 || a > 1.2 || this.time - b.born < 0.8) { r[3] = 0; return; } if (++r[3] < 3) return; r[3] = 0; if (deep && this.quiet > 1.5 && (!b.hull || this.lowest(b) > -0.05)) { /* buried for good: pinned under what lies on it */ b.rb.setBodyType(RAPIER.RigidBodyType.Fixed, false); b.state = 3; b.attach = { panel: -1 }; b.vel.fill(0); if (b.counted) this.activeN--; return; } this.freeze(b);
  },
  freeze(b) {
    const w = this.supportOf(b); b.rb.setBodyType(RAPIER.RigidBodyType.Fixed, false); b.state = 5; b.attach = w; b.vel.fill(0); if (b.counted) this.activeN--; if (b.thing === 'mattress' || b.thing === 'curtain') this.drape(b); else if (b.mat <= MAT.SLAB && !b.wired) this.wires(b);
  },
  /** The floor it lies above, so that it can go along when that floor moves; null when it hangs in the air. */
  supportOf(b) { const o = b.id * 7, x = this.BP[o], y = this.BP[o + 1], z = this.BP[o + 2]; let p = -1, best = -1; if (this.boxes) for (let q = 0; q < NPANEL; q++) { if (this.panelState[q] === 2) continue; const k = q * 4, c = this.boxes; if (x < c[k] || x > c[k + 1] || z < c[k + 2] || z > c[k + 3]) continue; const h = this.panelY(q); if (h < y + 0.3 && h > best) { best = h; p = q; } } return { panel: p, y: p < 0 ? 0 : best }; },
  panelY(q) { const X = this.frame.X, n = this.panelN[q]; return (X[n[0] * 3 + 1] + X[n[1] * 3 + 1] + X[n[2] * 3 + 1] + X[n[3] * 3 + 1]) / 4; },
  watchFrozen(b) { if ((this.ticks + b.id) % 8) return; const { panel, y } = b.attach; if (panel >= 0 && (this.panelState[panel] === 2 || Math.abs(this.panelY(panel) - y) > 0.03)) this.thaw(b); },
  thaw(b) { if (b.state !== 5) return; b.rb.setBodyType(RAPIER.RigidBodyType.Dynamic, true); b.state = 1; b.attach = null; if (b.restAt) b.restAt[3] = 0; if (b.counted) this.activeN++; },
  /** What lay on or against a piece that goes away starts to move again. */
  disturb(b) { if (!this.collapsed && !this.failing) return; const o = b.id * 7, B = this.BP, R = Math.max(...b.size) * 0.6 + 0.8; for (const c of this.bodies) if (c.state === 5) { const q = c.id * 7, r = R + Math.max(...c.size) * 0.5; if (Math.abs(B[q] - B[o]) < r && Math.abs(B[q + 2] - B[o + 2]) < r && B[q + 1] > B[o + 1] - 0.6 && B[q + 1] - B[o + 1] < r + 0.5) this.thaw(c); } },
  /** New shaking: everything on top of the heap can move again, and loose material can slide. */
  wakeHeap() { this.stood = 1; this.mapTop(); for (const b of this.bodies) if (b.state === 5 || b.state === 3) { const o = b.id * 7, c = this.cellAt(this.BP[o], this.BP[o + 2]); if (c < 0 || this.BP[o + 1] + b.size[1] > this.top[c] - 1.6) { if (b.state === 3) { b.state = 5; b.attach = { panel: -1, y: 0 }; } this.thaw(b); } } this.loosen(); },
  ray(x, y, z, far, skip) { const h = this.world.castRay(new RAPIER.Ray({ x, y, z }, { x: 0, y: -1, z: 0 }), far, true, undefined, undefined, undefined, skip || undefined); return h ? y - h.timeOfImpact : y - far; },
  /** A mattress or curtain takes the shape of what is under it. */
  drape(b) {
    const o = b.id * 7, B = this.BP, Q = [B[o + 3], B[o + 4], B[o + 5], B[o + 6]], up = qRot(Q, [0, 1, 0]), s = b.size, m = b.thing === 'mattress', [nu, nv] = m ? [9, 11] : [11, 11]; if (Math.abs(up[1]) < 0.35) return; const h = new Float32Array(nu * nv), sg = Math.sign(up[1]);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const l = [(i / (nu - 1) - 0.5) * s[0], 0, (j / (nv - 1) - 0.5) * s[2]], w = qRot(Q, l), x = B[o] + w[0], y = B[o + 1] + w[1], z = B[o + 2] + w[2]; h[j * nu + i] = Math.max(-0.9, Math.min(0.35, (this.ray(x, y + 0.3, z, 2.2, b.rb) - y) / Math.abs(up[1]))); }
    // cloth hangs more steeply than a mattress can bend
    const dx = s[0] / (nu - 1), dz = s[2] / (nv - 1), lim = m ? 0.42 : 1.5; for (let k = 0; k < 40; k++) for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { let lo = -9; const c = j * nu + i; if (i) lo = Math.max(lo, h[c - 1] - lim * dx); if (i < nu - 1) lo = Math.max(lo, h[c + 1] - lim * dx); if (j) lo = Math.max(lo, h[c - nu] - lim * dz); if (j < nv - 1) lo = Math.max(lo, h[c + nu] - lim * dz); if (h[c] < lo) h[c] = lo; }
    if (sg < 0) { const f = h.slice(); for (let i = 0; i < h.length; i++) h[i] = -f[i] - s[1]; } this.emit('drape', B[o], B[o + 1], B[o + 2], 0, { id: b.id, h, nu, nv });
  },
  /** Long bars that a broken edge has pulled out of its neighbour: they bend under their own weight and lie on what they meet. */
  wires(b) {
    b.wired = true; if ((this.wireN ||= 0) > 1600) return; const o = b.id * 7, B = this.BP, c = this.cellAt(B[o], B[o + 2]); if (c < 0) return; const r = this.random, Q = [B[o + 3], B[o + 4], B[o + 5], B[o + 6]], P = [B[o], B[o + 1], B[o + 2]], out = [], place = (p) => { const w = [0, 0, 0]; b.root.at(p[0], p[1], p[2], b.part, w); const q = b.root.q0, l = qRot([-q[0], -q[1], -q[2], q[3]], [w[0] - b.root.p0[0], w[1] - b.root.p0[1], w[2] - b.root.p0[2]]), g = qRot(Q, [l[0] - b.off[0], l[1] - b.off[1], l[2] - b.off[2]]); return [P[0] + g[0], P[1] + g[1], P[2] + g[2]]; }, slab = b.mat === MAT.SLAB;
    const run = (at, dir, L, d) => { // stiff near the root, plastic further out: curvature from the weight of what still hangs
      const step = 0.22, pts = [...at], w = 48.4 * d * d * 1e3 * 1.27, EI = 9.8e9 * d ** 4, wob = (r() - 0.5) * 0.5; let p = at.slice(), u = dir.slice(), lying = 0; for (let s = step; s <= L; s += step) { const left = L - s, k = Math.min(1.1, (w * left * left) / (2 * EI)) * (lying ? 0.35 : 1); u[1] -= k * step * Math.hypot(u[0], u[2]) + 0.02; const a = wob * step * 0.6 + (r() - 0.5) * 0.16, x = u[0]; u[0] = x * Math.cos(a) - u[2] * Math.sin(a); u[2] = x * Math.sin(a) + u[2] * Math.cos(a); const l = Math.hypot(...u) || 1; u = u.map((v) => v / l); p = p.map((v, i) => v + u[i] * step); const g = Math.max(this.ray(p[0], p[1] + 0.35, p[2], 3, b.rb), 0) + d * 0.6; if (p[1] < g) { p[1] = g; u[1] = Math.max(u[1], -0.05); lying = 1; } pts.push(...p); } out.push({ d, p: Float32Array.from(pts) }); this.wireN++; };
    const y = P[1] + Math.max(...b.size) * 0.4, open = y > this.top[c] - 1.8; if (!open) return;
    for (const f of b.poly) { if (!f.raw || (slab && f.p.length !== 4)) continue; if (slab) { const [a, e] = f.p, L = Math.hypot(e[0] - a[0], e[2] - a[2]); if (L < 0.8 || r() < 0.25) continue; const n = Math.min(11, Math.max(2, Math.round((L / 0.22) * (0.3 + 0.5 * r())))), long = 1.4 + 4.6 * r() * r(), t0 = r() * Math.max(0, 1 - (n * 0.2) / L); for (let i = 0; i < n; i++) { const t = Math.min(0.97, t0 + (i * 0.2) / L), q = [a[0] + (e[0] - a[0]) * t, -0.05 + 0.02 * r(), a[2] + (e[2] - a[2]) * t], w = place(q), v = place([q[0] + f.n[0] * 0.2, q[1], q[2] + f.n[2] * 0.2]), dir = v.map((z, k) => z - w[k]), l = Math.hypot(...dir) || 1; run(w, dir.map((z, k) => z / l + (k === 1 ? 0 : (r() - 0.5) * 0.25)), Math.max(0.5, long * (0.7 + 0.6 * r())), 0.012 + 0.004 * Math.floor(r() * 2.4)); } }
      else if (Math.abs(f.n[0]) > 0.3 && r() < 0.7) { const sec = this.det.section(b.root.src.raw.e), sg = Math.sign(f.n[0]); for (const q of sec.bars) { if (r() < 0.45) continue; const u = (f.d - f.n[1] * q.y - f.n[2] * q.z) / f.n[0], w = place([u, q.y, q.z]), v = place([u + sg * 0.2, q.y * 1.12, q.z * 1.12]), dir = v.map((z, k) => z - w[k]), l = Math.hypot(...dir) || 1; run(w, dir.map((z) => z / l), 0.8 + 3.2 * r() * r(), q.d); } } }
    if (out.length) { const iq = [-Q[0], -Q[1], -Q[2], Q[3]]; for (const w of out) for (let i = 0; i < w.p.length; i += 3) { const l = qRot(iq, [w.p[i] - P[0], w.p[i + 1] - P[1], w.p[i + 2] - P[2]]); w.p[i] = l[0]; w.p[i + 1] = l[1]; w.p[i + 2] = l[2]; } this.emit('wires', P[0], P[1], P[2], 0, { id: b.id, list: out }); }
  },

  // ---- a floor lands ---------------------------------------------------------------------------------------------
  /** The fall is stopped within centimetres on an uneven bed. What that does to beams and slabs grows with the energy; what lay between is squeezed out at the edges. */
  land() {
    const f = this.frame, X = f.X, V = f.V, r = this.random; for (const [n, bp, vy] of this.landings.splice(0)) {
      if (this.nodeGone[n]) continue; const c = n % PER_FLOOR, l = Math.floor(n / PER_FLOOR), j = BD.joints[c], hard = Math.min(1, Math.max(0, (vy - 3) / 9)) ** 1.2 / (1 + 0.6 * this.hitCount[n]++), rim = j.x <= BD.x0 + 0.1 || j.x >= BD.x1 - 0.1 || j.z <= 0.1 || j.z >= BD.depth - 0.1 ? 1.3 : 0.34, tough = (this.tough ? 0.62 : 1) * rim;       // floors inside are held flat between their neighbours; at the edge nothing does that
      for (const b of BD.beams) if (b.a === c || b.b === c) { const e = NCOL + (l - 1) * BD.beams.length + b.id; if (!f.dead(e) && r() < 0.62 * hard * tough) this.beamGone(e); }
      BD.panels.forEach((q, i) => { if (!q.j.includes(c)) return; const p = (l - 1) * PANELS_PER_FLOOR + i; if (this.panelState[p] !== 2 && r() < 0.42 * hard * tough) this.panelGone(p); });
      // squeezed out: only where there is an open edge next to this joint
      const ox = j.x <= BD.x0 + 0.1 ? -1 : j.x >= BD.x1 - 0.1 ? 1 : 0, oz = j.z <= 0.1 ? -1 : j.z >= BD.depth - 0.1 ? 1 : 0; if (!ox && !oz) continue; const k = bp < 0 ? NPANEL : bp, V0 = Math.max(0, this.trap[k] - (this.trapOwn[k] || 0)) * Math.min(0.5, 0.08 * vy); if (V0 < 0.02) continue; this.trap[k] -= V0; this.trapMass -= V0 * DENSITY; const m = 3; for (let i = 0; i < m; i++) { const s = (r() - 0.5) * 6, x = X[n * 3] + ox * 0.9 + (oz && !ox ? s : 0), z = X[n * 3 + 2] + oz * 0.9 + (ox && !oz ? s : 0), u = 1.5 + Math.min(5, vy * 0.45) * (0.4 + r()); this.eject([x, Math.max(0.3, X[n * 3 + 1] - 0.5), z], (V0 * DENSITY) / m, [ox * u, V[n * 3 + 1] * 0.2 + r(), oz * u]); }
    }
  },
  /** Material that leaves the building: pieces and finer stuff in the open air. */
  eject(p, mass, v) { this.outside = true; this.toFines(p, mass, v, 0.5, 1.2); this.outside = false; },

  /** Frozen pieces still watch the floor they lie on. */
  stepRest() { for (const b of this.bodies) if (b.state === 5) this.watchFrozen(b); },
  /** A floor breaks up, and with it the grip on what was pressed against it. What finds room falls on; what was squeezed into something else has been crushed. */
  letGo(b) {
    if (b.attach) this.held[b.attach.panel] = Math.max(0, this.held[b.attach.panel] - b.mass / 2400);
    const P = this.bodyPos(b), o = b.id * 7, Q = [this.BP[o + 3], this.BP[o + 4], this.BP[o + 5], this.BP[o + 6]], s = b.size; let inside = 0; for (const u of [[0, 0, 0], [0.3, 0, 0], [-0.3, 0, 0], [0, 0, 0.3], [0, 0, -0.3], [0, 0.3, 0], [0, -0.3, 0]]) { const w = qRot(Q, [u[0] * s[0], u[1] * s[1], u[2] * s[2]]); let hit = false; this.world.intersectionsWithPoint({ x: P[0] + w[0], y: P[1] + w[1], z: P[2] + w[2] }, (c) => { if (b.col && c.handle === b.col.handle) return true; hit = true; return false; }); if (hit) inside++; }
    if (inside < 3 && P[1] > 0.05) return this.release(b, b.vel); this.crushAway(b, P);
  },
  crushAway(b, P) { if (b.rb) { this.colliderMap.delete(b.col.handle); this.world.removeRigidBody(b.rb); b.rb = b.col = null; } b.state = 0; this.emit('gone', P[0], P[1], P[2], 0, { id: b.id }); this.BP[b.id * 7 + 1] = -50; this.toFines(P, b.mass, b.vel, 0.4, 1); },
  /** Material caught on a floor that breaks up drops to the next one below, or to the ground. */
  dropTrap(p) { const V = this.trap[p], c = this.frame.X, n = this.panelN[p][0]; if (!(V > 0)) return; const own = this.trapOwn[p]; this.trap[p] = 0; const real = Math.max(0, V - own); this.trapMass -= real * DENSITY; if (real > 0.01) { const { w, d } = panelInfo(p), r = this.random; for (let i = 0; i < 2; i++) this.toFines([c[n * 3] + w * (0.2 + 0.6 * r()), Math.max(0.2, c[n * 3 + 1] - 0.1), c[n * 3 + 2] + d * (0.2 + 0.6 * r())], (real * DENSITY) / 2, [0, -1, 0], 0.4, 0.8); } },
  /** Lowest point of a piece. */
  lowest(b) { const P = this.BP, o = b.id * 7, x = P[o + 3], y = P[o + 4], z = P[o + 5], w = P[o + 6], a = 2 * (x * y + w * z), c = 1 - 2 * (x * x + z * z), d = 2 * (y * z - w * x); let l = 1e9; for (const p of b.hull) { const h = a * p[0] + c * p[1] + d * p[2]; if (h < l) l = h; } return P[o + 1] + l; },
  /** The street is solid: a piece that was pressed into it comes up again, slowly enough not to be seen. */
  keepAbove(b) { if (this.quiet > 3 && b.state === 3) return; if (!b.hull || this.BP[b.id * 7 + 1] > Math.max(...b.size) * 0.7) return; const l = this.lowest(b); if (l > -0.02) return; const o = b.id * 7, up = Math.min(0.012, -l); this.BP[o + 1] += up; if (b.rb && b.state !== 4) b.rb.setTranslation({ x: this.BP[o], y: this.BP[o + 1], z: this.BP[o + 2] }, false); if (b.attach?.off) b.attach.lift = (b.attach.lift || 0) + up; },

  // ---- the ledger -------------------------------------------------------------------------------------------
  /** Where all the weight is, in kg. */
  ledger() {
    const f = this.frame, m = this.model; let stand = 0, facade = 0, pieces = 0; for (let e = 0; e < NELEM; e++) if (!f.dead(e)) stand += m.elemMass[e] - (e >= NCOL && beamInfo(e).edge ? FACADE * beamInfo(e).len : 0) - this.shed[e]; for (let p = 0; p < NPANEL; p++) if (this.panelState[p] !== 2) stand += this.left[p];
    MODULES.forEach((q, i) => { if (!this.moduleGone[i]) facade += this.moduleMass[i]; }); for (const b of this.bodies) if (b.kind === KIND.PIECE && b.state) pieces += b.mass;
    const fine = this.heapMass + this.trapMass, total = stand + facade + pieces + this.smallMass + fine; return { total, of: this.weight0, standing: stand + facade, pieces, small: this.smallMass, fine, share: total / this.weight0 };
  },
};
void OUT; void PANELS_PER_FLOOR;
