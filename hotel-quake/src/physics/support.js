// Loose pieces in the building: how the simulation uses the engine for loose concrete (rigid.js). Nothing here decides
// that a piece stays where it is. The engine lets a piece rest only when the forces that carry it lead down to something
// firm, and frees it the moment that changes; this file keeps the books, moves the floors along and hands forces back to
// the building. Mixed into Simulation.
import { B as BD, PER_FLOOR, NCOL, NELEM, NPANEL, SLAB_T, G0, colSize, elemStory, panelInfo } from './building.js';
import { KIND, MAT } from './shapes.js';
import { columnPose, panelPose } from './pose.js';
import { Rigid, KIN, DYN, KIN0, HIT, SNAP, CRACK, CRUSH, REST, WAKE, INTO } from './rigid.js';
import { baryQuad, qRot, quatMul } from './sim.js';
import { crewFor } from './crew.js';
const TICK = 0.008, PG = 4, SG = 2.5, W4 = [0, 0, 0, 0], NONE = [], SPAN = { below: 0, panel: -1, above: 1e9, over: -1, vUp: 0, vLow: 0 };
/** Most force one contact passes on before the material there is crushed, N. */
const crushOf = (mat, size, fc) => { const s = size.slice().sort((a, b) => a - b), A = s[0] * s[1]; return mat <= MAT.CORE ? Math.max(1.5e5, Math.min(8e6, 0.45 * fc * 1e6 * A)) : mat === MAT.THING ? 3e4 : Math.max(5e4, Math.min(1e6, 0.2 * fc * 1e6 * A)); };

export const Support = {
  startSupport() {
    this.spare = []; this.spareAt = 0; this.uids = 0;
    const reach = 30 + BD.height * 0.35, box = { x0: BD.x0 - reach, z0: -reach, x1: BD.x1 + reach, z1: BD.depth + reach, height: BD.height + 12 }; if (this.R) { this.R.cell = this.mode === 'game' ? 2 : 1.25; this.R.reset(box); } else this.R = new Rigid(box, this.mode === 'game' ? 2 : 1.25, crewFor(this));
    this.kPanel = KIN0; this.kCol = KIN0 + NPANEL; this.kNode = this.kCol + NCOL; this.hasPanel = new Uint8Array(NPANEL); this.hasCol = new Uint8Array(NCOL); this.anchors = new Set(); this.jointOf = new Map();
    this.pgx = BD.x0 - reach; this.pgz = -reach; this.pgw = Math.ceil((BD.length + 2 * reach) / PG); this.pgd = Math.ceil((BD.depth + 2 * reach) / PG); this.panelCells = Array.from({ length: this.pgw * this.pgd }, () => []); this.usedCells = [];
    this.pieceCells = new Map(); this.pieceTick = -1; this.blockOf = new Int32Array(this.frame.nn).fill(-1); this.blockList = new Map(); this.fnMean = new Map(); this.wear = new Float32Array(NELEM + NPANEL); this.touched = new Uint8Array(this.frame.nn); this.sunk = new Uint8Array(this.frame.nn); this.xRef = Float64Array.from(this.frame.X); this.stillFor = 0; this.unheld = 0; this.fast = 0;
  },
  // ---- grids --------------------------------------------------------------------------------------------------
  /** Floors by where they are, seen from above. Filled once per tick by updateContacts. */
  gridPanels() {
    for (const c of this.usedCells) this.panelCells[c].length = 0; this.usedCells.length = 0; const b = this.boxes;
    for (let p = 0; p < NPANEL; p++) { if (this.panelState[p] === 2) continue; const k = p * 4, i0 = Math.max(0, Math.floor((b[k] - 0.4 - this.pgx) / PG)), i1 = Math.min(this.pgw - 1, Math.floor((b[k + 1] + 0.4 - this.pgx) / PG)), j0 = Math.max(0, Math.floor((b[k + 2] - 0.4 - this.pgz) / PG)), j1 = Math.min(this.pgd - 1, Math.floor((b[k + 3] + 0.4 - this.pgz) / PG)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = j * this.pgw + i, L = this.panelCells[c]; if (!L.length) this.usedCells.push(c); L.push(p); } }
  },
  panelsAt(x, z) { const i = Math.floor((x - this.pgx) / PG), j = Math.floor((z - this.pgz) / PG); return i < 0 || j < 0 || i >= this.pgw || j >= this.pgd ? NONE : this.panelCells[j * this.pgw + i]; },
  /** Half the height a piece takes up the way it lies now. */
  halfTall(b) { const P = this.BP, o = b.id * 7, x = P[o + 3], y = P[o + 4], z = P[o + 5], w = P[o + 6], s = b.size; return (Math.abs(2 * (x * y + w * z)) * s[0] + Math.abs(1 - 2 * (x * x + z * z)) * s[1] + Math.abs(2 * (y * z - w * x)) * s[2]) / 2; },
  /** The floors just above and below a place: heights of their upper faces, their speeds, and which one is below (-1: the ground). */
  between2(x, y, z) {
    const f = this.frame, X = f.X, V = f.V, box = this.boxes, w = W4, r = SPAN; r.below = 0; r.panel = -1; r.above = 1e9; r.over = -1; r.vUp = r.vLow = 0; if (!box) return r;
    for (const p of this.panelsAt(x, z)) {
      if (this.panelState[p] === 2) continue; const k = p * 4; if (x < box[k] || x > box[k + 1] || z < box[k + 2] || z > box[k + 3]) continue;
      const q = this.panelN[p], s = baryQuad(X, q, x, z, w, 0.01); if (s === null) continue;
      const v = w[0] * V[q[0] * 3 + 1] + w[1] * V[q[1] * 3 + 1] + w[2] * V[q[2] * 3 + 1] + w[3] * V[q[3] * 3 + 1];
      if (s <= y + 0.05) { if (s > r.below) { r.below = s; r.panel = p; r.vLow = v; } } else if (s < r.above) { r.above = s; r.vUp = v; r.over = p; }
    }
    return r;
  },
  /** How much broken concrete lies on each floor. It takes up room between that floor and the next one that lands. */
  weighFloors() { this.held.fill(0); for (const b of this.bodies) { if ((b.state !== 1 && b.state !== 5) || b.kind !== KIND.PIECE || Math.abs(b.vel[1]) > 6) continue; const o = b.id * 7, y = this.BP[o + 1], r = this.between2(this.BP[o], y, this.BP[o + 2]); if (r.panel >= 0 && r.above < 1e8 && y - r.below < 2.2) this.held[r.panel] += b.mass / 2400; } },

  /** Corners of a floor as they are now, to notice when it moves. */
  panelMark(p) { const X = this.frame.X, m = []; for (const i of this.panelN[p]) m.push(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]); return m; },

  panelY(q) { const X = this.frame.X, n = this.panelN[q]; return (X[n[0] * 3 + 1] + X[n[1] * 3 + 1] + X[n[2] * 3 + 1] + X[n[3] * 3 + 1]) / 4; },

  // ---- bodies ------------------------------------------------------------------------------------------------------------------
  activeCount() { return this.activeN || 0; },
  makeRigid(id, { kind, size, mass, friction, solid, mat = MAT.CORE }, p, q, v, w) { const c = kind === KIND.CAR ? 2.5e5 : kind === KIND.FURN ? 2e4 : kind === KIND.PIECE ? crushOf(mat, size, BD.params.fc) : 4e5; this.R.add(id, { solid, flat: mat === MAT.SLAB, size, p, q, v, w, mass, mu: friction, crush: c }); },
  removeBody(b) { if (b.root) b.root.lumps -= b.mass; this.cutTies(b); if (b.counted && b.state === 1) this.activeN--; b.state = 0; this.R.remove(b.id); this.fallFrom(b.id); this.spare.push([b.id, this.ticks]); this.emit('gone', 0, 0, 0, 0, { id: b.uid }); },
  /** Floors, columns and the joints that bars hang on go where the building solver has them. */
  syncProxies() {
    const f = this.frame, X = f.X, P = this.pose, R = this.R, fc = BD.params.fc, deep = SLAB_T - 0.03, punch = 0.33e6 * Math.sqrt(fc) * deep * 4 * (0.45 + deep);         // a lump that carries more than this goes through the slab
    for (let p = 0; p < NPANEL; p++) {
      if (this.panelState[p] === 2) { if (this.hasPanel[p]) { this.hasPanel[p] = 0; R.remove(this.kPanel + p); } continue; }
      const n = this.panelN[p]; panelPose(X, ...n, P); if (this.hasPanel[p]) { R.target(this.kPanel + p, P.p, P.q); continue; }
      const i = panelInfo(p); this.hasPanel[p] = 1; R.add(this.kPanel + p, { size: [i.w - 0.02, SLAB_T - 0.01, i.d - 0.02], p: P.p, q: P.q, mass: Math.max(2e4, f.mass[n[0]] + f.mass[n[1]] + f.mass[n[2]] + f.mass[n[3]]), state: KIN, mu: 0.75, crush: punch });
    }
    for (let e = 0; e < NCOL; e++) {
      const k = this.kCol + e; if (f.EN[e * 6 + 5] || this.elemCrush[e] > 120) { if (this.hasCol[e]) { this.hasCol[e] = 0; R.remove(k); } continue; }
      const a = f.EN[e * 6], b = f.EN[e * 6 + 1]; columnPose(X, f.Q, a, b, P); if (this.hasCol[e]) { R.target(k, P.p, P.q); continue; }
      const s = colSize(elemStory(e)); this.hasCol[e] = 1; R.add(k, { size: [s, Math.max(0.4, P.len - 0.1), s], p: P.p, q: P.q, mass: Math.max(1e4, f.mass[a] + f.mass[b]), state: KIN, mu: 0.7, crush: 4e6, flag: 2 });
    }
    for (const n of this.anchors) if (!this.nodeGone[n]) { const i = n * 3, o = n * 4; R.target(this.kNode + n, [X[i], X[i + 1], X[i + 2]], [f.Q[o + 1], f.Q[o + 2], f.Q[o + 3], f.Q[o]]); }
  },
  anchor(n) { if (!this.anchors.has(n)) { const f = this.frame, i = n * 3, o = n * 4; this.anchors.add(n); this.R.add(this.kNode + n, { size: [0.1, 0.1, 0.1], p: [f.X[i], f.X[i + 1], f.X[i + 2]], q: [f.Q[o + 1], f.Q[o + 2], f.Q[o + 3], f.Q[o]], mass: Math.max(6000, f.mass[n]), state: KIN, flag: 1 }); } return this.kNode + n; },
  /** What the pieces press on floors, columns and bars goes back to the building. */
  handBack() {
    const f = this.frame, FX = f.FX, R = this.R, K = R.KF, S = R.KS, L = R.LOAD, id = 1 / TICK;
    for (let p = 0; p < NPANEL; p++) { if (!this.hasPanel[p]) continue; const k = this.kPanel + p, s = S[k] * 12, n = this.panelN[p], w = (L[k] * G0) / 4; for (let c = 0; c < 4; c++) { const o = n[c] * 3; FX[o] += K[s + c * 3] * id; FX[o + 1] += K[s + c * 3 + 1] * id - w; FX[o + 2] += K[s + c * 3 + 2] * id; } }
    for (let e = 0; e < NCOL; e++) { if (!this.hasCol[e]) continue; const s = S[this.kCol + e] * 12; for (let c = 0; c < 2; c++) { const o = f.EN[e * 6 + c] * 3; for (let k = 0; k < 3; k++) FX[o + k] += K[s + c * 3 + k] * id; } }
    for (const n of this.anchors) { if (this.nodeGone[n]) continue; const k = this.kNode + n, s = S[k] * 12, o = n * 3; for (let c = 0; c < 3; c++) FX[o + c] += K[s + c] * id; FX[o + 1] -= L[k] * G0; }
    for (let i = 0; i < f.nn; i++) this.restMean[i * 3 + 1] += 0.1 * (FX[i * 3 + 1] - this.restMean[i * 3 + 1]);
  },
  /** One step of everything loose. */
  stepBodies(g, shaking) {
    this.R.step(TICK, g, this.iters || 5, shaking < 1.2); if (this.debrisActive) this.handBack(); const blows = [], slip = [], cracks = [], squeezed = [], into = []; this.fast = 0;
    this.R.events((kind, id, a, b, x, y, z, v) => {
      if (kind === SNAP) { const t = this.jointOf.get(id); if (t) this.untie(t, true); return; } const B = this.bodies[id]; if (!B || !B.state) return;
      if (kind === REST) { if (B.state !== 1) return;
        // gripped by its sides alone, with air under it: it may not stay there, so it loses its grip and slides on down
        if (B.kind === KIND.PIECE && !B.tied?.size && this.R.x.air(id, 0.3) > 0.045) { slip.push(B); return; } if (B.slick) { B.slick = false; this.R.MU[id] = B.friction; }
        B.state = 5; if (B.sets) this.workedLoose(B, this.R.peaks(id) || NONE, 0.02); if (B.counted) this.activeN--; if (B.kind === KIND.PIECE) { if (B.thing === 'mattress' || B.thing === 'curtain') this.drape(B); else if (B.mat <= MAT.SLAB && !B.wired) this.wires(B); } }
      else if (kind === WAKE) { if (B.state === 5) { B.state = 1; if (B.counted) this.activeN++; } this.fallFrom(id); }
      else if (kind === HIT) { if (this.time - (B.blowAt ?? -1) > 0.05) { B.blow = 0; B.from = v; } B.blow += a; B.blowAt = this.time; const dv = Math.min(B.blow, B.from * 1.2);      // one landing can take several steps; what counts is the speed lost in all of it
        if (a > 0.9 && v > 1.2) { if (this.time - B.hit > 0.12) { B.hit = this.time; this.emit('hit', x, Math.max(0.05, y), z, 0.5 * B.mass * Math.min(a, v) ** 2, { kind: B.kind }); } if (dv > 2.4 && B.from > 2 && B.kind === KIND.PIECE) blows.push([B, dv, [x, y, z]]); if (B.kind === KIND.CAR) this.crushed[id] = Math.min(250, Math.max(this.crushed[id], a * 22)); } }
      else if (kind === CRUSH) { if (B.kind === KIND.CAR) this.crushed[id] = Math.min(250, Math.max(this.crushed[id], a / 1200)); else if (B.kind === KIND.PIECE) squeezed.push([B, a, [x, y, z]]); }
      else if (kind === INTO) { const n = [Math.floor(v / 65536) / 127.5 - 1, (Math.floor(v / 256) % 256) / 127.5 - 1, (v % 256) / 127.5 - 1]; into.push([B, a < this.bodies.length ? this.bodies[a] : null, b, [x, y, z], n]); }
      else if (kind === CRACK) { if (B.kind === KIND.PIECE) cracks.push([B, a, b, v]); }
    });
    // what rests is looked at again and again, a few pieces per step: what carried it may have been ground away little by little
    { const L = this.bodies, n = L.length; for (let k = 0, i = this.lookAt || 0; k < 60 && k < n; k++, i++) { const b = L[i % n]; this.lookAt = (i + 1) % n; if (b.state !== 5 || b.kind !== KIND.PIECE || b.tied?.size || b.slick) continue; if (this.R.x.air(b.id, 0.3) > 0.045) slip.push(b); } }
    for (const b of slip) { b.slick = true; this.R.MU[b.id] = 0.02; this.R.x.free(b.id); } this.breakUp(blows, cracks, squeezed); this.grindInto(into);
    const P = this.BP; for (const b of this.bodies) { if (b.state !== 1) { if (b.state === 4) this.followNode(b); continue; } const o = b.id * 7, y = P[o + 1]; if (b.counted && b.vel[0] ** 2 + b.vel[1] ** 2 + b.vel[2] ** 2 > 1) this.fast++; if (!(y > -3) || Math.abs(P[o]) > 280 || Math.abs(P[o + 2]) > 280) { if (b.kind === KIND.PIECE) this.heapMass += b.mass; this.removeBody(b); } }
  },
  /** New shaking: everything on top of the heap can move again, and loose material can slide. */
  wakeHeap() { this.stood = 1; this.mapTop(); for (const b of this.bodies) if (b.state === 5) { const o = b.id * 7, c = this.cellAt(this.BP[o], this.BP[o + 2]); if (c < 0 || this.BP[o + 1] + b.size[1] > this.top[c] - 1.6) this.free(b); } this.loosen(); },
  /** Ground to grit and small pieces. */
  crushAway(b, P) { this.removeBody(b); const v = [...b.vel]; this.toFines(P, b.mass, v, 0.4, 1); },
  free(b) { this.R.x.free(b.id); if (b.state === 5) { b.state = 1; if (b.counted) this.activeN++; } },
  /** Anything that breaks or is hit while everything rests sets the building going again. */
  wake() { this.resting = false; this.quiet = 0; this.stillFor = 0; },

  // ---- parts that stay standing on a joint ------------------------------------------------------
  plant(b, n) {
    const f = this.frame, Q = f.Q, iq = [-Q[n * 4 + 1], -Q[n * 4 + 2], -Q[n * 4 + 3], Q[n * 4]], P = this.bodyPos(b), o = b.id * 7; b.state = 4; b.attach = { node: n, off: qRot(iq, [P[0] - f.X[n * 3], P[1] - f.X[n * 3 + 1], P[2] - f.X[n * 3 + 2]]), q: quatMul(iq, [this.BP[o + 3], this.BP[o + 4], this.BP[o + 5], this.BP[o + 6]]) }; if (b.counted) this.activeN--; this.R.x.turn(b.id, KIN); this.aim(b); b.stood = this.time;
  },
  aim(b) { const f = this.frame, n = b.attach.node, Q = [f.Q[n * 4 + 1], f.Q[n * 4 + 2], f.Q[n * 4 + 3], f.Q[n * 4]], r = qRot(Q, b.attach.off), q = quatMul(Q, b.attach.q); this.R.target(b.id, [f.X[n * 3] + r[0], f.X[n * 3 + 1] + r[1], f.X[n * 3 + 2] + r[2]], q); },
  followNode(b) {
    if (this.nodeGone[b.attach.node]) return this.unplant(b); const V = this.frame.V, n = b.attach.node * 3; b.vel[0] = V[n]; b.vel[1] = V[n + 1]; b.vel[2] = V[n + 2];
    // a floor that comes down on it, or up against it, breaks it off
    if ((this.ticks + b.id) % 4) return; const o = b.id * 7, y = this.BP[o + 1], r = this.between2(this.BP[o], y, this.BP[o + 2]), h = this.halfTall(b); if (r.above < 1e8 && r.above - SLAB_T < y + h - 0.12 && y - h < r.below + 0.3) this.unplant(b, true);
  },
  unplant(b, crushed = false) { if (b.state !== 4) return; b.state = 1; b.attach = null; b.born = this.time; if (b.counted) this.activeN++; const v = b.vel.slice(); this.R.x.turn(b.id, DYN); b.vel.set(v); if (b.stood === this.time) for (let k = 0; k < 3; k++) this.BP[b.id * 7 + k] += v[k] * TICK;      /* let go in the step in which it was put there: it has missed that step's movement */ if (crushed) this.breakBody(b, 6, true); },

  // ---- bars between a piece and what it hangs on --------------------------------------------------
  /** to: a joint number, or another piece. */
  tie(b, to, at, bars, d, { full = 0, most = 1.6 + 2.6 * this.random() } = {}) {
    if (this.ties.length > 20000 || b.state !== 1 || (typeof to !== 'number' && (!to.state || to.state === 4))) return null; const f = this.frame, node = typeof to === 'number', P = this.bodyPos(b), o = b.id * 7, inv = (q) => [-q[0], -q[1], -q[2], q[3]], la = qRot(inv([this.BP[o + 3], this.BP[o + 4], this.BP[o + 5], this.BP[o + 6]]), at.map((v, k) => v - P[k])); let lb;
    if (node) lb = qRot(inv([f.Q[to * 4 + 1], f.Q[to * 4 + 2], f.Q[to * 4 + 3], f.Q[to * 4]]), at.map((v, k) => v - f.X[to * 3 + k])); else { const O = this.bodyPos(to), i = to.id * 7; lb = qRot(inv([this.BP[i + 3], this.BP[i + 4], this.BP[i + 5], this.BP[i + 6]]), at.map((v, k) => v - O[k])); }
    const j = this.R.join(node ? this.anchor(to) : to.id, b.id, at, bars * 0.785 * d * d * 4.2e8, (bars * d * d * d * 4.5e8) / 6, most, full); if (j < 0) return null;
    const t = { id: this.tieId = (this.tieId || 0) + 1, j, b, to, bars, d, la, lb, most }; this.ties.push(t); this.jointOf.set(j, t); (b.tied ||= new Set()).add(t); if (!node) (to.tied ||= new Set()).add(t); this.emit('tie', at[0], at[1], at[2], 0, { id: t.id, body: b.uid, node: node ? to : -1, other: node ? -1 : to.uid, la, lb, bars: Math.round(bars), d }); return t;
  },
  untie(t, snapped = false) { this.jointOf.delete(t.j); if (!snapped) this.R.unjoin(t.j); else this.emit('rebar', ...this.bodyPos(t.b), 2e4); this.emit('untie', 0, 0, 0, 0, { id: t.id }); const i = this.ties.indexOf(t); if (i >= 0) { this.ties[i] = this.ties[this.ties.length - 1]; this.ties.pop(); } t.b.tied?.delete(t); if (typeof t.to !== 'number') t.to.tied?.delete(t); },
  cutTies(b) { if (b.tied) for (const t of [...b.tied]) this.untie(t); },
  /** A joint of the building is gone: nothing hangs on it any more. */
  dropAnchor(n) { if (!this.anchors.delete(n)) return; for (const t of this.ties.filter((q) => q.to === n)) this.untie(t); this.R.remove(this.kNode + n); },

  // ---- parts of the frame -------------------------------------------------------------------------------------------------
  /** Which joints hang together, and what carries each part: columns down to the foundation, or the bed it lies on. */
  findBlocks() {
    const f = this.frame, nn = f.nn, EN = f.EN, par = this.parent ||= new Int32Array(nn), base = PER_FLOOR; for (let i = 0; i < nn; i++) par[i] = i < base ? 0 : i;
    const find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; }, join = (a, b) => { const x = find(a), y = find(b); if (x !== y) par[Math.max(x, y)] = Math.min(x, y); };
    for (let e = 0; e < NELEM; e++) if (!EN[e * 6 + 5]) join(EN[e * 6], EN[e * 6 + 1]); for (let p = 0; p < NPANEL; p++) if (this.panelState[p] !== 2) { const q = this.panelN[p]; join(q[0], q[3]); join(q[1], q[2]); join(q[0], q[1]); }
    const M = new Map(), of = this.blockOf; for (let i = base; i < nn; i++) { if (f.fixed[i] || this.nodeGone[i]) { of[i] = -1; continue; } const r = find(i); let g = M.get(r); if (!g) M.set(r, (g = { root: r, base: r === 0, n: 0, W: 0, fn: 0, held: false })); of[i] = r; g.n++; g.W += f.mass[i] * G0; if (f.CN[i * 6 + 5]) g.fn += Math.max(0, f.C[i * f.CS + 9]); g.fn += this.restMean[i * 3 + 1]; }
    this.blockList = M; return M;
  },
  /**
   * Has everything come down? The frame may rest once no joint has moved for half a second and every part of it is
   * carried: by its columns, or by contact forces that make up for its weight.
   */
  settleFrame() {
    const f = this.frame, X = f.X, M = this.findBlocks(); let loose = 0;
    for (const g of M.values()) { const old = this.fnMean.get(g.root), m = old === undefined ? g.fn : old + 0.35 * (g.fn - old); this.fnMean.set(g.root, m); g.held = g.base || m > 0.8 * g.W; if (!g.held) loose++; }
    let far = 0; for (let i = PER_FLOOR; i < f.nn; i++) { if (this.nodeGone[i]) continue; const o = i * 3; far = Math.max(far, Math.abs(X[o] - this.xRef[o]), Math.abs(X[o + 1] - this.xRef[o + 1]), Math.abs(X[o + 2] - this.xRef[o + 2])); } this.xRef.set(X); this.unheld = loose; this.frameMoved = far;
    this.stillFor = loose || far > 0.004 ? 0 : this.stillFor + 1;
  },
  /**
   * A floor that has come down lies between broken concrete on all sides. It can be pressed further down, but it does not
   * spring back up through what lies on it: whatever it still has of upward speed is used up within a hand's width.
   */
  bedded() {
    const f = this.frame, V = f.V, W = f.W, X = f.X, X0 = f.restX; for (let i = PER_FLOOR; i < f.nn; i++) { const o = i * 3 + 1; if (this.nodeGone[i]) continue; if (X0[o] - X[o] >= 2) this.sunk[i] = 1; if (!this.sunk[i]) continue; /* what has come down does not rise again on the rubble that flows under it */ const hit = f.CN[i * 6 + 5] && f.C[i * f.CS + 9] > 0 || this.restMean[o] < -2e3; if (hit) this.touched[i] = 12; else if (this.touched[i]) this.touched[i]--; if (!this.touched[i]) continue; if (V[o] > 0) { V[o] *= 0.4; W[o - 1] *= 0.93; W[o] *= 0.93; W[o + 1] *= 0.93; } }
  },
  /** Tangled bars and rubble take the last movement out of parts that already lie on something. What is in the air is not touched. */
  calmFrame() {
    const f = this.frame, k0 = Math.max(0.86, 0.95 - 0.02 * this.quiet), M = this.blockList; if (!M.size) return;
    for (let i = PER_FLOOR; i < f.nn; i++) { const r = this.blockOf[i]; if (r < 0 || !M.get(r)?.held) continue; const o = i * 3; if (f.V[o] ** 2 + f.V[o + 1] ** 2 + f.V[o + 2] ** 2 < 0.25) for (let k = 0; k < 3; k++) { f.V[o + k] *= k0; f.W[o + k] *= k0; } }
  },
};
