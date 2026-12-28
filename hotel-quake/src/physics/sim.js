// The whole simulation: frame solver + damage bookkeeping + rigid-body debris, advanced in ticks of 8 ms.
import RAPIER from '@dimforge/rapier3d-compat';
import { buildModel, B as BD, setBuilding, PRESET_BUILDINGS, STORIES, PER_FLOOR, NCOL, NELEM, NPANEL, PANELS_PER_FLOOR, STORY_H, LEVEL_Y, EF, TF, G0, SLAB_T, BEAM_D, BEAM_B, FACADE, colSize, beamId, beamInfo, panelInfo, panelLevel, panelUnder } from './model.js';
import { crewFor } from './crew.js';
import { Frame } from './frame.js';
import { Detailing, plan } from './detailing.js';
import { Fragments } from './fragments.js';
import { Rubble } from './rubble.js';
import { Support } from './support.js';
import { Breaking } from './breaking.js';
import { rawState, lookOf } from './memberstate.js';
import { Blast } from './blast.js';
import { box } from './poly.js';
import { DETAIL, NTIE } from './rebar.js';
import { modes, frequencyLimit } from './modal.js';
import { GroundMotion } from './motion.js';
import { makePose, columnPose, beamPose, panelPose, elemStory, isXBeam, beamHalf, panelNodes, rotAdd } from './pose.js';
import { slabPatterns, slabShapes, slabHull, rockShapes, PANEL_SIZE, KIND, MAT } from './shapes.js';
import { MODULES, glassStrength, OUT } from './facade.js';
import { CARS, CAR_SIZE, CANOPY, SIGN, ROOF_UNITS, LAMPS, TREES, LAMP_DYN, treeDyn } from './street.js';
import { Interior } from './interior.js';
import { FURNITURE, LOBBY_ITEMS } from './furniture.js';
import { rng } from './rng.js';

export const TICK = 0.008;
/** Solver steps per tick: about a quarter of the largest step the stiffest part of the building allows. */
export const stepsFor = (omegaMax) => Math.max(8, 4 * Math.ceil((TICK * omegaMax) / (2 * 0.27) / 4));
export { MAXB } from './limits.js';
import { MAXB, MAXU } from './limits.js';
const SMALL_PIECE = 2;                // a joint or two with what still hangs on them become rigid bodies; larger parts fall as the connected floors they are
const CK = DETAIL.end(2) + NTIE + 1;
const KEEP = new Set(['spawn', 'gone', 'root', 'tie', 'untie', 'detail', 'joint', 'cut', 'bend', 'grit', 'heap', 'drape', 'wires', 'crackline', 'squash', 'blast', 'charge', 'chargegone', 'spill']);   // the picture depends on these

// Height of the rubble layer on the ground, on a 1.5 m grid. It makes sure crushed material keeps its volume:
// floors that come down later land on it instead of passing through.
const RC = 1.5, BULK = 1.35;
let RX, RZ, RW, RD;

export const MODULE_OK = 0, MODULE_CRACKED = 1, MODULE_FALLEN = 2, MODULE_OFF = 3, MODULE_CRUSHED = 4;

let ready = null;
export const initPhysics = () => (ready ||= RAPIER.init());

/** Period of the mode that carries most of the mass along (x) and across (z), and the first that is mainly sway. */
export const swayPeriods = (list) => { const best = (k) => list.reduce((a, b) => (b[k] > a[k] ? b : a)).period; return { x: best('mx'), z: best('mz'), first: (list.find((q) => q.mx + q.mz > 0.3) || list[0]).period }; };

export const ACCURATE = { lump: 0.55, iters: 14, pressed: 0.1, mask: 3, looks: 3, still: 0.0118 }, GAME = { lump: 1.2, whole: 1.9, cap: 2200, cuts: 14, many: 14, things: 320, small: 36000, hops: 14, iters: 8, pressed: 0.08, deep: 0.17, mask: 7, looks: 1, still: 0.028, reuse: 0.03, face: 8 };
/** Game mode on a single core: fewer bodies still. */
export const LITE = { iters: 5, lump: 1.8, whole: 3, things: 140, cap: 1500, small: 26000 };
export class Simulation {
  /** building: slider values (see building.js), or the name of a preset. */
  constructor({ building = '1970', interior = true, mode = 'accurate' } = {}) {
    this.mode = mode;
    this.params = PRESET_BUILDINGS[building] || building; this.withInterior = interior;
    this.motion = new GroundMotion();
    this.build();
  }

  build() {
    this.dispose();
    setBuilding(this.params); this.era = BD.base; this.tough = BD.detailing > 0.5;
    const model = buildModel();
    this.model = model; const bars = plan(model); model.details = { sections: bars.list.length, members: NELEM };
    const f = (this.frame = new Frame(Object.assign(model, { perFloor: PER_FLOOR }), crewFor(this)));
    // The stiffest part of the building sets the time step, so find that before anything moves.
    this.sub = stepsFor(frequencyLimit(f)); this.dt = TICK / this.sub;
    // How long settling takes tells how fast this building will run on this computer.
    const t0 = performance.now(); f.settle(this.dt); this.expectedSpeed = 2 / Math.max(0.001, (performance.now() - t0) / 1000);
    this.det = new Detailing(f, model, bars); this.places = [];
    const m = modes(f, 6);
    this.modes = m.modes.map(({ period, mx, mz }) => ({ period, mx, mz }));
    this.omegaMax = m.omegaMax;
    this.sway = swayPeriods(m.modes);
    this.time = 0; this.ticks = 0; this.events = [];
    this.random = rng(77);
    this.ES = f.ES; this.TS = f.TS;
    // damage state per part (0-250), what the renderer needs
    this.elemDamage = new Uint8Array(NELEM); this.elemShear = new Uint8Array(NELEM); this.elemCrush = new Uint8Array(NELEM);
    this.elemState = new Uint8Array(NELEM);        // 0 intact, 1 failing, 2 gone
    this.elemEp = new Float64Array(NELEM);
    this.wallState = new Uint8Array(model.walls.length);
    this.panelState = new Uint8Array(NPANEL);      // 0 whole, 1 cracked, 2 broken away
    this.panelCrack = new Uint8Array(NPANEL);
    this.moduleState = new Uint8Array(MODULES.length); this.moduleDrift = new Float32Array(MODULES.length);
    this.drift = new Float32Array(STORIES); this.peakDrift = new Float32Array(STORIES);
    this.roof = [0, 0, 0]; this.peakRoof = 0;
    this.nodeGone = new Uint8Array(f.nn); this.floorLost = new Uint8Array(STORIES + 1);
    this.resting = false; this.calm = 0; this.quiet = 0; this.failing = false; this.debrisActive = false; this.topoDirty = false; this.collapsed = false; this.firstFailure = null; this.lostBefore = 0; this.lostAt = 0; this.firstCollapse = null;
    this.contactPanel = new Int32Array(f.nn).fill(-2); this.space = new Float64Array(f.nn).fill(BEAM_D + 1.35);
    this.contactFn = new Float64Array(f.nn); this.contactPen = new Float64Array(f.nn); this.restLoad = new Float64Array(f.nn * 3); this.restMean = new Float64Array(f.nn * 3);
    // loose pieces
    this.bodies = []; this.startSupport(); this.startBreaking(); this.startBlasts(); this.BP = this.R.P.subarray(0, MAXB * 7); this.crushed = new Uint8Array(MAXB); this.activeN = 0; this.sentFor = null;
    this.ties = []; this.roots = []; this.moduleGone = new Uint8Array(MODULES.length); this.startRubble(); this.bodiesOf = new Map(); this.looks = new Int32Array(NELEM); this.jlooks = new Int32Array(f.nn); this.sent = new Float32Array(NELEM * 8); this.nowBend = new Float64Array(8); this.landings = []; this.hitCount = new Uint8Array(f.nn); this.splitSent = new Uint8Array(NELEM);
    const reach = 30 + BD.height * 0.35; RX = BD.x0 - reach; RZ = -reach; RW = Math.ceil((BD.length + 2 * reach) / RC); RD = Math.ceil((BD.depth + 2 * reach) / RC); this.rubble = new Float32Array(RW * RD);
    this.panelN = Array.from({ length: NPANEL }, (_, p) => panelNodes(p));
    this.nodeMass0 = Float64Array.from(f.mass);
    this.pose = makePose(); this.pose2 = makePose();
    this.placeStreet();
    this.oscLamp = LAMPS.map((_, i) => ({ f: LAMP_DYN.f * (1 + 0.06 * Math.sin(i * 7.1)), zeta: LAMP_DYN.zeta, x: 0, z: 0, vx: 0, vz: 0 }));
    this.oscTree = TREES.map((t, i) => ({ ...treeDyn(t.h), x: 0, z: 0, vx: 0, vz: 0, k: i }));
    this.oscCar = [{ f: 1.5, zeta: 0.16, x: 0, z: 0, vx: 0, vz: 0 }];                 // cars rocking on their springs
    this.interior = this.withInterior ? new Interior(RAPIER, this) : null;
    this.applyMode(); this.status = 'Standing, no damage'; this.stats = { wallsCracked: 0, wallsOut: 0, glassCracked: 0, glassFallen: 0, colsShear: 0, colsCrushed: 0, colsGone: 0, hinges: 0, beamsGone: 0, panelsGone: 0 };
  }
  /**
   * Accurate: every lump down to 55 cm is a body of its own. Game: the same building solver, but lumps below 1.6 m move in the
   * cheaper way, damaged sections are worked out half as often, and what is held up comes to rest sooner. The time step is the same.
   */
  applyMode() { const g = this.mode === 'game', q = this.tuning = { ...(g ? GAME : ACCURATE), ...this.tuned }; this.lump = q.lump; this.iters = q.iters; this.frame.x.details(q.mask); this.R.x.tune(q.looks, q.still, q.reuse || 0.0122, q.face || 3); this.R.x.tune2(q.pressed ?? 1, q.deep ?? 0.09); }
  setMode(mode, tuned = null) { this.mode = mode; this.tuned = tuned; this.applyMode(); }
  /** Is everything that this event set going at an end? */
  settled() { return this.motion.mode === 'rest' && !this.blasts.length && !this.fuse.length && (this.resting || (this.activeN <= Math.max(2, 0.006 * this.bodies.length) && this.flyN < 60 && (!this.collapsed || this.frameMoved < 0.06))); }
  dispose() { this.interior?.dispose(); this.interior = null; }
  reset(building = this.params) { this.params = PRESET_BUILDINGS[building] || building; this.motion.reset(); this.build(); }

  emit(k, x, y, z, e = 0, extra) { if (this.events.length < 4000 || KEEP.has(k)) this.events.push({ k, t: this.time, x, y, z, e, ...extra }); }

  // ---- one tick --------------------------------------------------------------------------------
  tick() {
    const f = this.frame;
    this.motion.fill(f.AG, this.sub, this.dt);
    // A heap at rest on quiet ground has nothing left to solve; the solver wakes up with the next shaking, or when something under it gives way.
    this.stepBlasts(); const still = this.motion.mode === 'rest';
    if (this.resting && still) { this.quiet += TICK; this.time += TICK; this.ticks++; this.stepDebris(); this.stepSmall(); this.oscillate(); if (this.ticks % 25 === 0) this.checkBeds(); if (this.ticks % 12 === 0) this.updateStatus(); return; }
    this.resting = false; if (this.collapsed && !still && this.motion.mode !== 'settle' && this.wasQuiet) this.wakeHeap(); this.wasQuiet = still;
    f.x.step(this.sub, this.dt);
    this.time += TICK; this.ticks++;
    this.scanMembers();
    if (this.ticks % 2 === 0) this.scanFacade();
    this.measure();
    if (this.failing) {
      this.updateContacts(); if (this.collapsed) this.bedded(); if (this.landings?.length) this.land(); if (this.ticks % 10 === 0) this.weighFloors();
      this.scanPanels();
      if (this.topoDirty && this.ticks % 4 === 0) this.checkPieces();
    }
    this.stepDebris(); this.stepSmall();
    this.oscillate();
    this.interior?.step(this);
    if (this.ticks % 12 === 0) this.updateStatus();
    this.reportDamage();
    // Quiet is when the ground is still and nothing is coming down any more, not just when the ground is still.
    if (!still || !this.collapsed) { this.quiet = 0; this.stillFor = 0; return; }
    if (this.ticks % 15 === 0) this.settleFrame();
    this.quiet = this.unheld || this.frameMoved > 0.06 || this.fast > 0 ? 0 : this.quiet + TICK;
    if (this.collapsed) this.calmFrame();
    if (this.stillFor >= 4) { this.resting = true; f.V.fill(0); f.W.fill(0); }
  }
  run(seconds, cb) { const n = Math.round(seconds / TICK); for (let i = 0; i < n; i++) { this.tick(); if (cb && cb(this) === false) break; } }

  /** Tells the page about members and joints that look different now. A twelfth of them per tick. */
  reportDamage() {
    const f = this.frame, DX = this.det.DX; for (let e = this.ticks % 12; e < NELEM; e += 12) if (DX[e] >= 0 && !f.EN[e * 6 + 5]) { const r = rawState(this.det, f, e), k = lookOf(r); if (k !== this.looks[e]) { this.looks[e] = k; this.sent.set([...r.p, ...r.g, ...r.sink], e * 8); this.emit('detail', 0, 0, 0, 0, { raw: r }); this.crumble(e, r); } }
    this.reportBends();
    const J = this.det.J, S = this.det.JS; for (let n = PER_FLOOR + (this.ticks % 12); n < f.nn; n += 12) { const o = n * S; if (J[o + 6] === 0 && J[o + 13] === 0) continue; const d = this.det.jointDamage(n), k = Math.round(d * 60) + 100 * Math.round(J[o] * 500) + 1e5 * Math.round(J[o + 1] * 500) + 7e6 * Math.round(J[o + 13] * 60); if (k !== this.jlooks[n]) { this.jlooks[n] = k; this.emit('joint', 0, 0, 0, 0, { id: n, d, gx: J[o], gz: J[o + 1], sink: J[o + 13], w: Math.min(3, Math.max(Math.hypot(J[o], J[o + 1]), 0.12 * J[o + 6]) * 260) }); } }
  }

  /** Bends that grow quickly are sent every tick, in one small packet, so that nothing jumps when the member breaks. */
  reportBends(only = -1) {
    const f = this.frame, E = f.E, S = this.ES, DX = this.det.DX, J = this.det.J, JS = this.det.JS, sent = this.sent, ids = [], v = [], now = this.nowBend;
    for (let e = only < 0 ? 0 : only; e < (only < 0 ? NELEM : only + 1); e++) { if (DX[e] < 0 || f.EN[e * 6 + 5]) continue; const o = e * S, k = e * 8, D = this.det.D, c = DX[e] * this.det.DS + CK, cracked = D[c] > 0.5 && (D[c + 8] > 0.004 || D[c + 5] > 0.004) ? 1 : 0; now[0] = E[o + EF.pz1]; now[1] = E[o + EF.pz2]; now[2] = E[o + EF.py1]; now[3] = E[o + EF.py2]; now[4] = E[o + EF.gz]; now[5] = E[o + EF.gy]; now[6] = now[7] = 0; if (e < NCOL) { const a = f.EN[e * 6]; if (a >= PER_FLOOR) now[6] = J[a * JS + 13]; now[7] = J[f.EN[e * 6 + 1] * JS + 13]; }
      let d = 0; for (let i = 0; i < 8; i++) d = Math.max(d, Math.abs(now[i] - sent[k + i]) * (i > 5 ? 0.5 : 1)); if (d < (only < 0 ? 0.0012 : 1e-5) && cracked === this.splitSent[e]) continue; if (this.looks[e] === 0 || cracked !== this.splitSent[e]) { this.splitSent[e] = cracked; const r = rawState(this.det, f, e); this.looks[e] = lookOf(r); this.emit('detail', 0, 0, 0, 0, { raw: r }); } for (let i = 0; i < 8; i++) { sent[k + i] = now[i]; v.push(now[i]); } ids.push(e); }
    if (ids.length) this.emit('bend', 0, 0, 0, 0, { ids: Uint16Array.from(ids), v: Float32Array.from(v) });
  }

  // ---- member damage ---------------------------------------------------------------------------
  scanMembers() {
    const f = this.frame, E = f.E, EN = f.EN, S = this.ES, X = f.X; this.det.watch();
    const st = this.stats; st.colsShear = st.colsCrushed = st.hinges = 0;
    for (let e = 0; e < NELEM; e++) {
      if (EN[e * 6 + 5]) continue;
      const o = e * S;
      const column = e < NCOL;
      const tcap = E[o + EF.tcap], tult = E[o + EF.tult];
      let pm = 0;
      for (let k = 0; k < 4; k++) { const a = E[o + EF.pmx0 + k], b = -E[o + EF.pmn0 + k]; if (a > pm) pm = a; if (b > pm) pm = b; }
      let flex = pm < tcap ? 0.55 * (pm / tcap) : 0.55 + 0.45 * Math.min(1, (pm - tcap) / (tult - tcap));
      if (pm > 0.004) st.hinges++;
      if (column) {
        const fs = E[o + EF.fs], fn = E[o + EF.fn], drift = E[o + EF.drift], dmax = E[o + EF.dmax], ds = E[o + EF.ds];
        const near = 0.35 * Math.min(1, dmax / ds);           // cracking on the way to failure
        const shear = Math.max(near, fs < 0.999 ? 0.4 + 0.6 * (1 - fs) : 0);
        this.elemShear[e] = Math.max(this.elemShear[e], Math.min(250, shear * 250));
        this.elemCrush[e] = Math.max(this.elemCrush[e], Math.min(250, (1 - fn) * 270));
        if (fs < 0.95) st.colsShear++;
        if (fn < 0.9) st.colsCrushed++;
        if (fs < 0.95 && !(this.elemState[e] & 1)) {
          this.elemState[e] |= 1;
          if (this.firstFailure === null) this.firstFailure = this.time;
          const a = EN[e * 6] * 3; this.emit('shear', X[a], X[a + 1] + 1.5, X[a + 2], E[o + EF.Ep], { id: e });
        }
        if (fn < 0.85) {
          if (!this.failing) { this.failing = true; if (this.firstCollapse === null) this.firstCollapse = this.time; }
          const dE = E[o + EF.Ep] - this.elemEp[e];
          if (dE > 2.2e5) { this.elemEp[e] = E[o + EF.Ep]; const a = EN[e * 6] * 3; this.emit('crush', X[a], X[a + 1] + 1.2, X[a + 2], dE, { id: e }); }
        } else this.elemEp[e] = E[o + EF.Ep];
        flex = Math.max(flex, 1 - fs, 1 - fn);
        const L0 = E[o + EF.L0];
        if (E[o + EF.sh] > 0.45 * L0 || drift > 0.3 || E[o + EF.el] > 0.09 * L0) this.columnGone(e);
      } else {
        const frac = E[o + EF.tfrac];
        const p1 = Math.max(E[o + EF.pmx0], -E[o + EF.pmn0]), p2 = Math.max(E[o + EF.pmx1], -E[o + EF.pmn1]);
        if (pm > 1.7 * frac || (p1 > frac && p2 > frac) || E[o + EF.el] > 0.05 * E[o + EF.L0] || E[o + EF.sh] > 0.16 * E[o + EF.L0]) this.beamGone(e);
      }
      const dmg = Math.min(250, flex * 250);
      if (dmg > this.elemDamage[e]) {
        if (!column && this.elemDamage[e] < 60 && dmg >= 60) { const a = EN[e * 6] * 3; this.emit('crack', X[a], X[a + 1], X[a + 2], E[o + EF.Ep], { id: e }); }
        this.elemDamage[e] = dmg;
      }
    }
    // partition and core walls
    const T = f.T, TN = f.TN, W = this.model.walls;
    st.wallsCracked = st.wallsOut = 0;
    for (let i = 0; i < W.length; i++) {
      const w = W[i], a = w.truss, o = a * this.TS, p = o + this.TS;
      const gone = TN[a * 4 + 3] && TN[a * 4 + 7];
      const fr = Math.min(T[o + TF.f], T[p + TF.f]);
      const s = gone ? 250 : Math.min(240, (1 - fr) * 260);
      if (w.kind === 'partition') { if (s > 12) st.wallsCracked++; if (gone) st.wallsOut++; }
      const old = this.wallState[i];
      if (s > old) {
        const n = TN[a * 4] * 3, m = TN[a * 4 + 1] * 3, x = (X[n] + X[m]) / 2, y = (X[n + 1] + X[m + 1]) / 2, z = (X[n + 2] + X[m + 2]) / 2;
        if (old < 12 && s >= 12) this.emit('partition', x, y, z, T[o + TF.Ep] + T[p + TF.Ep], { id: i });
        if (gone && old < 250 && w.kind === 'core') this.wallGone(w);
        if (gone && old < 250) this.emit('wallout', x, y, z, T[o + TF.Ep] + T[p + TF.Ep], { id: i });
        this.wallState[i] = s;
      }
    }
  }

  scanFacade() {
    const X = this.frame.X, X0 = this.frame.restX, st = this.stats, gone = this.nodeGone;
    const modern = this.tough, off = modern ? 0.075 : 0.05;
    st.glassCracked = st.glassFallen = 0;
    for (const m of MODULES) {
      const s = this.moduleState[m.id];
      if (s === MODULE_FALLEN) st.glassFallen++;
      if (s === MODULE_CRACKED) st.glassCracked++;
      if (s >= MODULE_OFF) { st.glassFallen += m.glass ? 1 : 0; continue; }
      const [a, b, c, d] = m.nodes, h = m.side < 2 ? 0 : 2;
      if (gone[a] || gone[b] || gone[c] || gone[d]) { this.moduleOff(m); continue; }
      const u = (n, k) => X[n * 3 + k] - X0[n * 3 + k];
      const w = m.span;
      // racking of this bay: sideways slope plus tilt of the floors
      const rack = ((u(c, h) + u(d, h)) / 2 - (u(a, h) + u(b, h)) / 2) / m.height + ((u(b, 1) - u(a, 1)) + (u(d, 1) - u(c, 1))) / (2 * w);
      const squash = 1 - ((X[c * 3 + 1] + X[d * 3 + 1]) - (X[a * 3 + 1] + X[b * 3 + 1])) / (2 * m.height);
      const q = Math.max(Math.abs(rack), Math.abs(squash) * 0.8);
      this.moduleDrift[m.id] = rack;
      const k = glassStrength[m.id];
      if (m.glass) {
        const x = X[a * 3] + (X[b * 3] - X[a * 3]) * (m.u0 + m.u1) / 2, z = X[a * 3 + 2] + (X[b * 3 + 2] - X[a * 3 + 2]) * (m.u0 + m.u1) / 2, y = X[a * 3 + 1] + m.height * 0.45;
        if (s < MODULE_CRACKED && q > 0.01 * k) { this.moduleState[m.id] = MODULE_CRACKED; this.emit('glasscrack', x, y, z, 10, { id: m.id }); }
        if (this.moduleState[m.id] === MODULE_CRACKED && q > 0.02 * k) {
          this.moduleState[m.id] = MODULE_FALLEN;
          const V = this.frame.V; this.emit('glass', x, y, z, 200, { id: m.id, v: [V[c * 3], V[c * 3 + 1], V[c * 3 + 2]] });
        }
      }
      if (q > off * k) this.moduleOff(m);
    }
  }
  /** A facade module loses its fixings: window wall and balcony become loose pieces. */
  moduleOff(m) {
    if (this.moduleState[m.id] >= MODULE_OFF) return;
    if (m.glass && this.moduleState[m.id] < MODULE_FALLEN) { const n = m.nodes[0] * 3, k = m.nodes[1] * 3, X = this.frame.X, t = (m.u0 + m.u1) / 2; this.emit('glass', X[n] + (X[k] - X[n]) * t, X[n + 1] + 1.4, X[n + 2] + (X[k + 2] - X[n + 2]) * t, 200, { id: m.id, v: [0, 0, 0] }); }
    const f = this.frame, X = f.X, V = f.V, [a, b, c, d] = m.nodes;
this.moduleGone[m.id] = 1;
    this.moduleState[m.id] = MODULE_OFF;
    this.beginDebris();
    const t = (m.u0 + m.u1) / 2, out = OUT[m.side], wide = m.width - 0.25;
    const at = (k, up) => { const lo = X[a * 3 + k] + (X[b * 3 + k] - X[a * 3 + k]) * t, hi = X[c * 3 + k] + (X[d * 3 + k] - X[c * 3 + k]) * t; return lo + (hi - lo) * up; };
    const vat = (k, up) => { const lo = V[a * 3 + k] + (V[b * 3 + k] - V[a * 3 + k]) * t, hi = V[c * 3 + k] + (V[d * 3 + k] - V[c * 3 + k]) * t; return lo + (hi - lo) * up; };
    const yaw = m.side < 2 ? 0 : Math.PI / 2, q = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
    // tilt with the bay
    const lean = this.moduleDrift[m.id] || 0;
    const qt = quatMul(q, [0, 0, Math.sin(-lean / 2), Math.cos(lean / 2)]);
    const wall = (up, h, w, dep, mat, extra = 0) => {
      const p = [at(0, up) + out[0] * (0.36 + dep), at(1, up), at(2, up) + out[2] * (0.36 + dep)], v = [vat(0, up), vat(1, up), vat(2, up)], t = extra || 0.14;
      list.push([w * h * t, (mass) => this.addPiece(this.addRoot({ type: 'plain', module: m.id }, p, qt), mat, box([-w / 2, -h / 2, -t / 2], [w / 2, h / 2, t / 2]).map((q) => ({ ...q, raw: mat === MAT.BALCONY ? (Math.abs(q.n[0]) > 0.5 || q.n[2] < -0.5 ? 1 : 0) : Math.abs(q.n[2]) < 0.5 ? 1 : 0 })), mass, () => v, [0, 0, 0])]);
    }, list = [];
    if (m.kind === 'room') {
      wall(0.0, 0.16, wide, 0.72, MAT.BALCONY, 1.35);
      wall(0.86, 0.55, wide, 0, MAT.FACADE);
    } else if (m.kind === 'gable') { wall(0.27, m.height * 0.5, m.width * 0.48, 0, MAT.FACADE); wall(0.77, m.height * 0.42, m.width * 0.46, 0, MAT.FACADE); }
    else if (m.kind !== 'lobby') { wall(0.14, 0.8, wide, 0, MAT.FACADE); wall(0.88, 0.5, wide, 0, MAT.FACADE); }
    // window frames and balcony rails are light metal: they come off whole and bend
    const mm = this.moduleMass[m.id], vel = [vat(0, 0.5), vat(1, 0.5), vat(2, 0.5)], metal = (name, up, dep, size) => this.thing(name, [at(0, up) + out[0] * (0.36 + dep), at(1, up), at(2, up) + out[2] * (0.36 + dep)], qt, vel, 0, size); let used = 0;
    if (m.glass) used += metal('frame', 0.42, 0.05, [Math.min(3.2, wide * 0.72), m.height * 0.66, 0.08]); if (m.kind === 'room') used += metal('rail', 0.3, 1.38, [wide, 1.0, 0.07]);
    { const V = list.reduce((q, l) => q + l[0], 0), room = m.story > 0 ? (m.story - 1) * PANELS_PER_FLOOR + m.cell : -1; for (const [v, go] of list) go(((mm - used) * v) / V); if (!list.length) this.toFines([at(0, 0.4), at(1, 0.4), at(2, 0.4)], mm - used, vel); if (room >= 0 && this.panelState[room] !== 2 && this.failing) this.left[room] -= this.spill(room, vel); }
    const w = (FACADE * m.width) / 4;
    for (const n of m.nodes) if (!f.fixed[n]) f.mass[n] = Math.max(6000, f.mass[n] - w);
    this.emit('facade', at(0, 0.5), at(1, 0.5), at(2, 0.5), 5e4, { id: m.id });
  }

  measure() {
    const X = this.frame.X, X0 = this.frame.restX, gone = this.nodeGone;
    for (let s = 0; s < STORIES; s++) {
      let m = 0;
      for (let c = 0; c < PER_FLOOR; c++) {
        const a = s * PER_FLOOR + c, b = a + PER_FLOOR;
        if (gone[a] || gone[b]) continue;
        const dx = X[b * 3] - X[a * 3] - X0[b * 3] + X0[a * 3], dz = X[b * 3 + 2] - X[a * 3 + 2] - X0[b * 3 + 2] + X0[a * 3 + 2];
        const d = Math.hypot(dx, dz) / STORY_H[s]; if (d > m) m = d;
      }
      this.drift[s] = m; if (m > this.peakDrift[s]) this.peakDrift[s] = m;
    }
    let x = 0, y = 0, z = 0, n = 0;
    for (let c = 0; c < PER_FLOOR; c++) { const i = STORIES * PER_FLOOR + c; if (gone[i]) continue; x += X[i * 3] - X0[i * 3]; y += X[i * 3 + 1] - X0[i * 3 + 1]; z += X[i * 3 + 2] - X0[i * 3 + 2]; n++; }
    if (n) { this.roof[0] = x / n; this.roof[1] = y / n; this.roof[2] = z / n; }
    const r = Math.hypot(this.roof[0], this.roof[2]); if (r > this.peakRoof) this.peakRoof = r;
    if (this.failing && this.ticks % 5 === 0) for (let l = 1; l <= STORIES; l++) {
      if (this.floorLost[l]) continue; let low = 0, n2 = 0;
      for (let c = 0; c < PER_FLOOR; c++) { const i = l * PER_FLOOR + c; if (gone[i]) { low++; continue; } n2++; if (X[i * 3 + 1] - X0[i * 3 + 1] < -0.3) low++; }
      if (low > PER_FLOOR * 0.1) { this.floorLost[l] = 1; this.emit('floor', 26, X0[(l * PER_FLOOR) * 3 + 1], 8.5, 0, { id: l }); }
    }
    if (!this.collapsed && (this.roof[1] < -1.6 || this.drift.some((d) => d > 0.3))) this.collapsed = true;
  }

  // ---- members that are lost -------------------------------------------------------------------
  removeElement(e, keepMass = false) {
    const f = this.frame; f.kill(e); this.emit('cut', 0, 0, 0, 0, { id: e }); this.topoDirty = true; this.failing = true; this.elemState[e] = 2; this.elemDamage[e] = 250;
    if (!keepMass) for (const n of [f.EN[e * 6], f.EN[e * 6 + 1]]) if (!f.fixed[n]) f.mass[n] = Math.max(6000, f.mass[n] - (this.bodyMass(e) / 2));
    if (e < NCOL) this.elemCrush[e] = 250;
  }
  bodyMass(e) { const l = e < NCOL ? STORY_H[elemStory(e)] - BEAM_D : beamInfo(e).len; return e < NCOL ? colSize(elemStory(e)) ** 2 * l * 2400 : BEAM_B * (BEAM_D - SLAB_T) * l * 2400; }
  endVel(n, r, out) { // velocity of a point r away from node n
    const V = this.frame.V, W = this.frame.W, i = n * 3;
    out[0] = V[i] + W[i + 1] * r[2] - W[i + 2] * r[1]; out[1] = V[i + 1] + W[i + 2] * r[0] - W[i] * r[2]; out[2] = V[i + 2] + W[i] * r[1] - W[i + 1] * r[0];
    return out;
  }
  /** Linear and angular velocity of a member from its two ends. */
  memberMotion(pose, a, b, axis) {
    const X = this.frame.X, W = this.frame.W, { p1, p2 } = pose;
    const v1 = this.endVel(a, [p1[0] - X[a * 3], p1[1] - X[a * 3 + 1], p1[2] - X[a * 3 + 2]], [0, 0, 0]);
    const v2 = this.endVel(b, [p2[0] - X[b * 3], p2[1] - X[b * 3 + 1], p2[2] - X[b * 3 + 2]], [0, 0, 0]);
    const d = [v2[0] - v1[0], v2[1] - v1[1], v2[2] - v1[2]], L = Math.max(0.2, pose.len), c = axis;
    const tw = 0.5 * (c[0] * (W[a * 3] + W[b * 3]) + c[1] * (W[a * 3 + 1] + W[b * 3 + 1]) + c[2] * (W[a * 3 + 2] + W[b * 3 + 2]));
    return { v: [(v1[0] + v2[0]) / 2, (v1[1] + v2[1]) / 2, (v1[2] + v2[2]) / 2],
      w: [(c[1] * d[2] - c[2] * d[1]) / L + c[0] * tw, (c[2] * d[0] - c[0] * d[2]) / L + c[1] * tw, (c[0] * d[1] - c[1] * d[0]) / L + c[2] * tw] };
  }
  panelMotion(P, n) {
    const V = this.frame.V, v = [0, 0, 0], dx = [0, 0, 0], dz = [0, 0, 0], X = this.frame.X;
    const side = (i, j) => Math.hypot(X[n[j] * 3] - X[n[i] * 3], X[n[j] * 3 + 1] - X[n[i] * 3 + 1], X[n[j] * 3 + 2] - X[n[i] * 3 + 2]) || 1, lx = side(0, 1), wz = side(0, 2);
    for (let k = 0; k < 3; k++) {
      const A = V[n[0] * 3 + k], B = V[n[1] * 3 + k], C = V[n[2] * 3 + k], D = V[n[3] * 3 + k];
      v[k] = (A + B + C + D) / 4; dx[k] = (B + D - A - C) / (2 * lx); dz[k] = (C + D - A - B) / (2 * wz);
    }
    const c = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dy1 = c(dz, P.ex), dy2 = c(P.ez, dx), dy = [dy1[0] + dy2[0], dy1[1] + dy2[1], dy1[2] + dy2[2]];
    const a = c(P.ex, dx), b = c(P.ey, dy), g = c(P.ez, dz);
    const w = [0, 1, 2].map((k) => 0.5 * (a[k] + b[k] + g[k]));
    // the panel centre sits half a slab below the nodes
    const r = [-P.ey[0] * SLAB_T / 2, -P.ey[1] * SLAB_T / 2, -P.ey[2] * SLAB_T / 2], t = c(w, r);
    return { v: [v[0] + t[0], v[1] + t[1], v[2] + t[2]], w };
  }
  // ---- floors landing on floors or on the ground -----------------------------------------------
  updateContacts() {
    const f = this.frame, X = f.X, V = f.V, C = f.C, CN = f.CN, CS = f.CS, nn = f.nn;
    const boxes = this.boxes ||= new Float64Array(NPANEL * 4);
    for (let p = 0; p < NPANEL; p++) {
      if (this.panelState[p] === 2) { boxes[p * 4] = 1e9; continue; }
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const n of this.panelN[p]) { const x = X[n * 3], z = X[n * 3 + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
      boxes[p * 4] = x0 - 0.01; boxes[p * 4 + 1] = x1 + 0.01; boxes[p * 4 + 2] = z0 - 0.01; boxes[p * 4 + 3] = z1 + 0.01;
    }
    this.gridPanels();
    const soft = 0.35, w = [0, 0, 0, 0], best = [0, 0, 0, 0];
    for (let n = PER_FLOOR; n < nn; n++) {
      const o = n * CS;
      if (f.fixed[n]) { CN[n * 6 + 5] = 0; continue; }
      const x = X[n * 3], y = X[n * 3 + 1], z = X[n * 3 + 2], level = Math.floor(n / PER_FLOOR);
      let top = this.rubbleAt(x, z) + (this.contactPanel[n] === -1 ? 0.2 : 0), bp = -1, held = this.contactPanel[n] === -1 ? 0.2 : 0;
      for (const p of this.panelsAt(x, z)) {
        if (p >= (level - 1) * PANELS_PER_FLOOR) continue; const b = p * 4; const mine = p === this.contactPanel[n], g = mine ? 0.4 : 0; if (x < boxes[b] - g || x > boxes[b + 1] + g || z < boxes[b + 2] - g || z > boxes[b + 3] + g) continue;
        const q = this.panelN[p]; const s = baryQuad(X, q, x, z, w, mine ? 0.06 : 1e-3); if (s === null) continue;
        // stay on the same support unless another one is clearly higher, so two floors at one level do not swap
        const lift = mine ? 0.2 : 0;
        if (s + lift > top && s < y + (mine ? 1.6 : 0.2)) { top = s + lift; bp = p; held = lift; best[0] = w[0]; best[1] = w[1]; best[2] = w[2]; best[3] = w[3]; }
      }
      top -= held;
      if (bp !== this.contactPanel[n] || !CN[n * 6 + 5]) this.space[n] = this.between(n, bp) + soft; else if ((n + this.ticks) % 30 === 0) this.sink(n, bp, soft); const clr = this.space[n], pen = top + clr - y;
      CN[n * 6] = n;
      if (pen < -0.8) { CN[n * 6 + 5] = 0; this.contactPanel[n] = -2; C[o + 4] = clr; continue; }
      const fresh = !CN[n * 6 + 5];
      if (fresh || this.contactPanel[n] !== bp) {
        C[o + 7] = C[o + 8] = 0; C[o + 6] = 0; C[o + 5] = 1.2e9; C[o + 10] = 4.5e7; C[o + 11] = soft; C[o + 12] = Math.max(1.5e5, Math.min(4.5e6, 1.3 * f.mass[n] * G0));       // loose material gives way under the floor's own weight until it is compact
       
        // Entering sideways under or beside another floor must not start with a jump in force.
        C[o + 4] = pen > soft + 0.1 && (fresh || C[o + 9] === 0) ? clr - pen + 0.02 : fresh ? clr : Math.max(clr - 0.45, Math.min(clr + 0.2, this.contactPen[n] - top + y));
        this.contactPanel[n] = bp;
      }
      if (bp < 0) { CN[n * 6 + 1] = -1; C[o] = top; } else for (let k = 0; k < 4; k++) { CN[n * 6 + 1 + k] = this.panelN[bp][k]; C[o + k] = best[k]; }
      CN[n * 6 + 5] = 1;
      const fn = C[o + 9];
      if (fn > 2e5 && this.contactFn[n] === 0) {
        const vy = -V[n * 3 + 1];
        if (vy > 1.5) (this.landings ||= []).push([n, bp, vy]); if (vy > 0.4 || fn > 4e6) this.emit('impact', x, top + 0.2, z, 0.5 * f.mass[n] * Math.max(1, vy * vy) * 3, { v: vy });
      }
      this.contactFn[n] = fn > 0 ? fn : 0;
      this.contactPen[n] = top + C[o + 4] - y;
    }
    if (f.nc !== nn) { f.nc = nn; f.setCounts(); }
  }

  /** The bed under a joint has gone lower, because something in it broke or was thrown out: the floor comes down after it. */
  sink(n, bp, soft) { const now = this.between(n, bp) + soft, d = this.space[n] - now; if (d < 0.05) return false; const o = n * this.frame.CS, C = this.frame.C; this.space[n] = now; C[o + 4] -= d; C[o + 6] = C[o + 7] = C[o + 8] = 0; return true; }
  checkBeds() { const f = this.frame; let any = false; for (let n = PER_FLOOR; n < f.nn; n++) if (!this.nodeGone[n] && f.CN[n * 6 + 5] && this.space[n] - this.between(n, this.contactPanel[n]) - 0.35 > 0.05) any = true; if (any) this.wake(); }

  scanPanels() {
    const f = this.frame, X = f.X, T = f.T, TN = f.TN, gone = this.nodeGone, reach = this.tough ? 0.5 : 0.4;
    for (let p = 0; p < NPANEL; p++) {
      if (this.panelState[p] === 2) continue;
      const [a, b, c, d] = this.panelN[p];
      if (gone[a] || gone[b] || gone[c] || gone[d]) { this.panelGone(p); continue; }
      const warp = Math.hypot(X[a * 3] - X[b * 3] - X[c * 3] + X[d * 3], X[a * 3 + 1] - X[b * 3 + 1] - X[c * 3 + 1] + X[d * 3 + 1], X[a * 3 + 2] - X[b * 3 + 2] - X[c * 3 + 2] + X[d * 3 + 2]);
      const sm = Math.max(T[p * 2 * this.TS + TF.smax], T[(p * 2 + 1) * this.TS + TF.smax]);
      const { w: pw, d: pd } = panelInfo(p), limit = reach * Math.min(pw, pd);
      const k = Math.min(240, Math.max(Math.min(1, warp / 0.7), sm / 0.06) * 240);
      if (k > this.panelCrack[p]) this.panelCrack[p] = k;
      if (k > 60 && !this.panelState[p]) this.panelState[p] = 1;
      if (warp > limit || (TN[p * 8 + 3] && TN[p * 8 + 7])) this.panelGone(p);
    }
  }

  /** Finds fragments with no path to the ground. Small ones become rigid bodies; large blocks stay in the
      frame solver, because they are still flexible structures that can go on breaking when they land. */
  checkPieces() {
    this.topoDirty = false;
    const f = this.frame, nn = f.nn, EN = f.EN, parent = this.parent ||= new Int32Array(nn);
    for (let i = 0; i < nn; i++) parent[i] = i < PER_FLOOR ? 0 : i;
    const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    const join = (a, b) => { const x = find(a), y = find(b); if (x !== y) parent[Math.max(x, y)] = Math.min(x, y); };
    for (let e = 0; e < NELEM; e++) if (!EN[e * 6 + 5]) join(EN[e * 6], EN[e * 6 + 1]);
    for (let p = 0; p < NPANEL; p++) if (this.panelState[p] !== 2) { const q = this.panelN[p]; join(q[0], q[3]); join(q[1], q[2]); join(q[0], q[1]); }
    const size = new Map();
    for (let i = PER_FLOOR; i < nn; i++) if (!f.fixed[i]) { const r = find(i); size.set(r, (size.get(r) || 0) + 1); }
    let largest = 0; this.detachedBlocks = 0;
    for (const [r, n] of size) { if (r !== 0) { if (n <= SMALL_PIECE) this.handover(r, find); else { this.detachedBlocks++; largest = Math.max(largest, n); } } }
    this.largestBlock = largest;
  }
  handover(root, find) {
    const f = this.frame, nn = f.nn, inside = new Set(), hub = {};
    for (let i = PER_FLOOR; i < nn; i++) if (!f.fixed[i] && find(i) === root) inside.add(i);
    for (let p = 0; p < NPANEL; p++) if (this.panelState[p] !== 2 && this.panelN[p].every((i) => inside.has(i))) this.panelGone(p, false);
    for (let e = 0; e < NELEM; e++) {
      if (f.EN[e * 6 + 5]) continue;
      const a = f.EN[e * 6], b = f.EN[e * 6 + 1];
      if (!inside.has(a)) continue;
      const id = this.memberBody(e, a, b); if (id >= 0) for (const n of [a, b]) if (inside.has(n)) (hub[n] ||= []).push([id, e]);
      this.removeElement(e, true);
    }
    // the members that met in this joint still hang together by their bars
    for (const n in hub) for (let i = 1; i < hub[n].length; i++) { const [id, e] = hub[n][i], b = this.bodies[id], o = this.bodies[hub[n][0][0]]; if (b.state === 1 && o.state === 1) this.tie(b, o, [f.X[n * 3], f.X[n * 3 + 1], f.X[n * 3 + 2]], this.det.section(e).bars.length * 0.6, this.det.section(e).bars[0].d); }
    for (const i of inside) { f.fixed[i] = 2; this.nodeGone[i] = 1; f.CN[i * 6 + 5] = 0; f.FX.fill(0, i * 3, i * 3 + 3); this.dropAnchor(i); }
    for (const t of trussOf(this, inside)) f.TN[t * 4 + 3] = 1;
    for (const m of MODULES) if (this.moduleState[m.id] < MODULE_OFF && m.nodes.some((n) => inside.has(n))) this.moduleOff(m);
    this.topoDirty = true;
  }

  // ---- rigid bodies ----------------------------------------------------------------------------
  addBody({ kind, shape = 0, p, q, size, v, w, mass, small = false, friction = 0.6, solid = null, mat = MAT.CORE, extra = null }) {
    // places of pieces that no longer exist are used again, a few steps later
    const S = this.spare, again = S.length > this.spareAt && S[this.spareAt][1] < this.ticks - 4; if (!again && this.bodies.length >= MAXB || this.uids >= MAXU) return -1;
    const id = again ? S[this.spareAt++][0] : this.bodies.length, uid = this.uids++; if (this.spareAt > 5000) { S.splice(0, this.spareAt); this.spareAt = 0; } if (this.sentAt) this.sentAt[id * 7] = 1e9; this.makeRigid(id, { kind, size, mass, friction, solid, mat }, p, q, v, w); const loose = kind !== KIND.CAR && kind !== KIND.FURN; if (loose) this.activeN++;
    this.bodies[id] = { id, uid, kind, shape, size, mass, friction, hull: solid?.p || null, state: 1, small, vel: this.R.V.subarray(id * 3, id * 3 + 3), born: this.time, hit: 0, attach: null, counted: loose };
    this.emit('spawn', p[0], p[1], p[2], 0, { id: uid, kind, shape, size: size.slice(), seed: (uid * 7919) % 1000, ...(extra ? { q: q.slice() } : null), ...extra });
    return id;
  }
  beginDebris() {
    if (this.debrisActive) return;
    this.debrisActive = true;
  }
  stepDebris() {
    const f = this.frame, g = this.motion.a;
    f.FX.fill(0); f.TX.fill(0);
    const shaking = Math.abs(g[0]) + Math.abs(g[1]) + Math.abs(g[2]);
    if (!this.debrisActive) {
      if (this.canopyLoose !== true) this.checkFixtures();
      if (shaking < 0.8 && this.ticks % 4) return;       // parked cars only: nothing moves below their friction
    } else { this.checkFixtures(); this.syncProxies(); for (const b of this.bodies) if (b.state === 4) this.aim(b); }
    // Inertial load of the shaking ground, averaged over the tick.
    let ax = 0, ay = 0, az = 0; const SUB = this.sub; for (let i = 0; i < SUB; i++) { ax += f.AG[i * 3]; ay += f.AG[i * 3 + 1]; az += f.AG[i * 3 + 2]; }
    if (shaking > 2.5 && !this.collapsed) for (const b of this.bodies) if (b.state === 5) this.free(b);
    if (this.resting && this.activeN <= 0 && this.ticks % 25) return;       // nothing moves any more
    this.stepBodies([-ax / SUB, -G0 - ay / SUB, -az / SUB], shaking);
  }
  rubbleAt(x, z) {
    const u = (x - RX) / RC - 0.5, v = (z - RZ) / RC - 0.5, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= RW - 1 || j >= RD - 1) return 0;
    const a = u - i, b = v - j, H = this.rubble, o = j * RW + i;
    return (H[o] * (1 - a) + H[o + 1] * a) * (1 - b) + (H[o + RW] * (1 - a) + H[o + RW + 1] * a) * b;
  }
  addRubble(x, z, volume) {
    const i = Math.round((x - RX) / RC - 0.5), j = Math.round((z - RZ) / RC - 0.5), h = (volume * BULK) / (RC * RC), H = this.rubble;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const p = i + a, q = j + b; if (p >= 0 && q >= 0 && p < RW && q < RD) H[q * RW + p] += h * (a || b ? 0.1 : 0.2); }
  }
  // ---- street, canopy, roof items --------------------------------------------------------------
  placeStreet() {
    this.carIds = CARS.map((c) => { const s = CAR_SIZE[c.body];
      return this.addBody({ kind: KIND.CAR, shape: c.body, p: [c.x, s[1] / 2 + 0.01, c.z], q: [0, Math.sin(c.yaw / 2), 0, Math.cos(c.yaw / 2)], size: s, v: [0, 0, 0], w: [0, 0, 0], mass: 1450, friction: 0.7 }); });
    LOBBY_ITEMS.forEach((it) => { const t = FURNITURE[it.type]; this.addBody({ kind: KIND.FURN, shape: it.type, p: [it.x, (it.y || 0) + t.size[1] / 2 + 0.005, it.z], q: [0, Math.sin((it.yaw || 0) / 2), 0, Math.cos((it.yaw || 0) / 2)], size: t.size, v: [0, 0, 0], w: [0, 0, 0], mass: t.mass, friction: t.mu }); });
    this.fixtures = [{ name: 'canopy', kind: KIND.CANOPY, off: [CANOPY.x, CANOPY.y, CANOPY.z], size: CANOPY.size, mass: 9000 },
      { name: 'sign', kind: KIND.SIGN, off: [SIGN.x, LEVEL_Y[STORIES] + 1 + SIGN.size[1] / 2, SIGN.z], size: SIGN.size, mass: SIGN.mass, panel: this.roofPanel(SIGN.x, SIGN.z), hold: 2.4 },
      ...ROOF_UNITS.map((u, i) => ({ name: 'unit' + i, kind: KIND.ROOFUNIT, off: [u.x, LEVEL_Y[STORIES] + 0.12 + u.size[1] / 2, u.z], size: u.size, mass: u.mass, panel: this.roofPanel(u.x, u.z), hold: 1.7 }))];
    for (const x of this.fixtures) {
      x.loose = false; x.lastV = null;
      if (x.panel !== undefined) { const P = panelPose(this.frame.X, ...this.panelN[x.panel], this.pose), iq = [-P.q[0], -P.q[1], -P.q[2], P.q[3]]; x.rel = qRot(iq, [x.off[0] - P.p[0], x.off[1] - P.p[1], x.off[2] - P.p[2]]); }
    }
  }
  roofPanel(x, z) { return panelUnder(STORIES, x, z); }
  checkFixtures() {
    const f = this.frame;
    for (const x of this.fixtures) {
      if (x.loose) continue;
      if (x.panel !== undefined) {
        const P = panelPose(f.X, ...this.panelN[x.panel], this.pose), m = this.panelMotion(P, this.panelN[x.panel]);
        const r = qRot(P.q, x.rel), v = [m.v[0] + m.w[1] * r[2] - m.w[2] * r[1], m.v[1] + m.w[2] * r[0] - m.w[0] * r[2], m.v[2] + m.w[0] * r[1] - m.w[1] * r[0]];
        let load = 0;
        if (x.lastV) { const g = this.motion.a; const a = [0, 1, 2].map((k) => (v[k] - x.lastV[k]) / TICK + g[k]); x.acc = x.acc ? x.acc.map((s, k) => s + 0.3 * (a[k] - s)) : a; load = Math.hypot(...x.acc) / G0; }
        x.lastV = v;
        x.pose = { p: [P.p[0] + r[0], P.p[1] + r[1], P.p[2] + r[2]], q: P.q.slice() };
        // bolts fail when the roof throws the item harder than they can hold, or the roof tilts or breaks
        if (load > x.hold || this.panelState[x.panel] === 2 || P.ey[1] < 0.93) { x.loose = true; this.beginDebris(); this.addBody({ kind: x.kind, p: [x.pose.p[0], x.pose.p[1] + 0.02, x.pose.p[2]], q: x.pose.q, size: x.size, v, w: m.w, mass: x.mass }); this.emit('fixture', ...x.pose.p, 2e4, { id: x.name }); }
      } else {
        // canopy: hinged to the lobby frame, propped by two posts
        if (this.drift[0] > 0.035 || this.collapsed) { x.loose = true; this.beginDebris(); this.canopyLoose = true; this.addBody({ kind: KIND.CANOPY, p: x.off, q: [0, 0, 0, 1], size: x.size, v: [0, 0, 0], w: [0, 0, 0], mass: x.mass }); this.emit('fixture', ...x.off, 3e4, { id: x.name }); }
      }
    }
  }
  oscillate() {
    const g = this.motion.a, h = TICK / 4;
    const go = (o) => { const w = 2 * Math.PI * o.f, c = 2 * o.zeta * w; for (let i = 0; i < 4; i++) { o.vx += h * (-g[0] * 1.3 - c * o.vx - w * w * o.x); o.vz += h * (-g[2] * 1.3 - c * o.vz - w * w * o.z); o.x += h * o.vx; o.z += h * o.vz; } };
    this.oscLamp.forEach(go); this.oscTree.forEach(go); this.oscCar.forEach(go);
  }

  // ---- one line about what is going on ---------------------------------------------------------
  updateStatus() {
    const s = this.stats, f = this.frame, m = this.motion;
    const floors = (list) => { if (!list.length) return ''; const a = list[0] + 1, b = list[list.length - 1] + 1; return a === b ? (a === 1 ? 'in the lobby' : `on floor ${a}`) : a === 1 ? `from the lobby to floor ${b}` : `on floors ${a} to ${b}`; };
    const crushing = [], shear = [];
    for (let st = 0; st < STORIES; st++) { let c = 0, h = 0; for (let k = 0; k < PER_FLOOR; k++) { const e = st * PER_FLOOR + k; if (this.elemCrush[e] > 30) c++; if (this.elemState[e]) h++; } if (c >= 3) crushing.push(st); if (h >= 2) shear.push(st); }
    let vmax = 0; if (this.failing) for (let c = 0; c < PER_FLOOR; c++) { const n = STORIES * PER_FLOOR + c; if (!this.nodeGone[n]) vmax = Math.max(vmax, -f.V[n * 3 + 1]); }
    const calm = !m.active && Math.max(...this.drift) < 0.0012;
    // Has the damage moved on in the last two seconds, or is the hotel standing with what it has lost?
    const lost = this.elemCrush.reduce((a, v, e) => a + (e < NCOL && v > 30 ? 1 : 0), 0); if (lost !== this.lostBefore) { this.lostBefore = lost; this.lostAt = this.time; } const holding = this.time - (this.lostAt ?? 0) > 2;
    let t;
    if (this.collapsed) t = vmax > 1.5 ? (crushing.length && crushing[0] === 0 ? 'Collapsing from the lobby up' : `Collapsing ${floors(crushing.slice(0, 1))}`) : this.roof[1] < -25 ? 'Collapsed' : `Partly collapsed ${floors(crushing)}`;
    else if (crushing.length) t = holding ? `Standing, but ${lost} columns have failed ${floors(crushing)}` : crushing[0] === 0 ? 'Lobby columns failing' : `Columns failing ${floors(crushing)}`;
    else if (shear.length) t = `Columns cracking in shear ${floors(shear)}`;
    else if (s.glassFallen > 3) t = `Glass falling, ${s.glassFallen} windows out`;
    else if (s.hinges > 60) t = 'Beams yielding, permanent damage';
    else if (s.glassCracked > 3) t = 'Windows cracking';
    else if (s.wallsCracked > 6) t = 'Partition walls cracking';
    else t = 'No damage';
    const now = m.mode === 'record' && m.recordT < m.record.tS ? 'P-waves arriving. ' : '';
    if (!this.collapsed && !crushing.length) { if (calm) t = t === 'No damage' ? 'Standing, no damage' : `${this.motion.recordT || this.motion.wasPlayed || !this.blastSeen ? 'At rest after shaking' : 'At rest after the blasts'}. ${({ 'Partition walls cracking': 'Partition walls cracked', 'Windows cracking': 'Windows cracked', 'Beams yielding, permanent damage': 'Beams permanently damaged' })[t] || t.replace('failing', 'failed').replace('cracking', 'cracked').replace('Glass falling, ', 'Damaged, ')}`; else if (t === 'No damage') t = 'Swaying, no damage'; }
    this.status = now + t;
  }
}

Object.assign(Simulation.prototype, Fragments, Rubble, Support, Breaking, Blast);

// ---- small maths ----
export function quatMul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
export function qRot(q, v) { const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; }
/** Height of a slab panel under (x, z) and the weights of its corners; null when outside. */
export function baryQuad(X, q, x, z, w, tol = 1e-3) {
  const tri = (a, b, c, ia, ib, ic) => {
    const ax = X[a * 3], az = X[a * 3 + 2], bx = X[b * 3] - ax, bz = X[b * 3 + 2] - az, cx = X[c * 3] - ax, cz = X[c * 3 + 2] - az, det = bx * cz - bz * cx;
    if (Math.abs(det) < 1) return null;
    const px = x - ax, pz = z - az, u = (px * cz - pz * cx) / det, v = (bx * pz - bz * px) / det;
    if (u < -tol || v < -tol || u + v > 1 + tol) return null;
    w.fill(0); w[ia] = 1 - u - v; w[ib] = u; w[ic] = v;
    return X[a * 3 + 1] * (1 - u - v) + X[b * 3 + 1] * u + X[c * 3 + 1] * v;
  };
  const r = tri(q[0], q[1], q[2], 0, 1, 2);
  return r !== null ? r : tri(q[3], q[2], q[1], 3, 2, 1);
}
function* trussOf(sim, nodes) { const f = sim.frame; for (let t = 0; t < f.nt; t++) if (!f.TN[t * 4 + 3] && (nodes.has(f.TN[t * 4]) || nodes.has(f.TN[t * 4 + 1]))) yield t; }
