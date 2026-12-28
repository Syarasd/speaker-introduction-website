// The whole simulation: frame solver + damage bookkeeping + rigid-body debris, advanced in ticks of 8 ms.
import RAPIER from '@dimforge/rapier3d-compat';
import { buildModel, B as BD, setBuilding, PRESET_BUILDINGS, STORIES, PER_FLOOR, NCOL, NELEM, NPANEL, PANELS_PER_FLOOR, STORY_H, LEVEL_Y, EF, TF, G0, SLAB_T, BEAM_D, BEAM_B, FACADE, colSize, beamId, beamInfo, panelInfo, panelLevel, panelUnder } from './model.js';
import { Frame } from './frame.js';
import { modes, frequencyLimit } from './modal.js';
import { GroundMotion } from './motion.js';
import { makePose, columnPose, beamPose, panelPose, elemStory, isXBeam, beamHalf, panelNodes, rotAdd } from './pose.js';
import { slabPatterns, slabShapes, slabHull, rockShapes, PANEL_SIZE, KIND } from './shapes.js';
import { MODULES, glassStrength, OUT } from './facade.js';
import { CARS, CAR_SIZE, CANOPY, SIGN, ROOF_UNITS, LAMPS, TREES, LAMP_DYN, treeDyn } from './street.js';
import { Interior } from './interior.js';
import { FURNITURE, LOBBY_ITEMS } from './furniture.js';
import { rng } from './rng.js';

export const TICK = 0.008;
/** Solver steps per tick: about a quarter of the largest step the stiffest part of the building allows. */
export const stepsFor = (omegaMax) => Math.max(8, 4 * Math.ceil((TICK * omegaMax) / (2 * 0.27) / 4));
export { MAXB } from './limits.js';
import { MAXB } from './limits.js';
const ACTIVE_LIMIT = 1150;            // moving bodies; beyond this, pieces stay whole or stay on their floor
const SMALL_PIECE = 12;               // structural fragments up to this many joints become rigid bodies
const RUBBLE = 0.25;                  // thickness of crushed material caught between two floors
const G_STRUCT = 1, G_DEBRIS = 2, G_GROUND = 4;
const groups = (member, filter) => ((member << 16) | filter) >>> 0;

// Height of the rubble layer on the ground, on a 1.5 m grid. It makes sure crushed material keeps its volume:
// floors that come down later land on it instead of passing through.
const RC = 1.5, BULK = 1.35;
let RX, RZ, RW, RD;

export const MODULE_OK = 0, MODULE_CRACKED = 1, MODULE_FALLEN = 2, MODULE_OFF = 3, MODULE_CRUSHED = 4;

let ready = null;
export const initPhysics = () => (ready ||= RAPIER.init());

/** Period of the mode that carries most of the mass along (x) and across (z), and the first that is mainly sway. */
export const swayPeriods = (list) => { const best = (k) => list.reduce((a, b) => (b[k] > a[k] ? b : a)).period; return { x: best('mx'), z: best('mz'), first: (list.find((q) => q.mx + q.mz > 0.3) || list[0]).period }; };

export class Simulation {
  /** building: slider values (see building.js), or the name of a preset. */
  constructor({ building = '1970', interior = true } = {}) {
    this.params = PRESET_BUILDINGS[building] || building; this.withInterior = interior;
    this.motion = new GroundMotion();
    this.build();
  }

  build() {
    this.dispose();
    setBuilding(this.params); this.era = BD.base; this.tough = BD.detailing > 0.5;
    const model = buildModel();
    this.model = model;
    const f = (this.frame = new Frame(model));
    // The stiffest part of the building sets the time step, so find that before anything moves.
    this.sub = stepsFor(frequencyLimit(f)); this.dt = TICK / this.sub;
    // How long settling takes tells how fast this building will run on this computer.
    const t0 = performance.now(); f.settle(this.dt); this.expectedSpeed = 2 / Math.max(0.001, (performance.now() - t0) / 1000);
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
    this.contactPanel = new Int32Array(f.nn).fill(-2);
    this.contactFn = new Float64Array(f.nn); this.contactPen = new Float64Array(f.nn); this.restLoad = new Float64Array(f.nn * 3); this.restMean = new Float64Array(f.nn * 3);
    // rigid bodies
    this.bodies = []; this.BP = new Float32Array(MAXB * 7); this.crushed = new Uint8Array(MAXB);
    this.colliderMap = new Map(); this.activeN = 0;
    this.world = new RAPIER.World({ x: 0, y: -G0, z: 0 });
    this.world.timestep = TICK; this.world.integrationParameters.numSolverIterations = 4;
    this.queue = new RAPIER.EventQueue(true);
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(300, 5, 300).setTranslation(0, -5, 0).setFriction(0.8).setCollisionGroups(groups(G_GROUND, G_DEBRIS)));
    this.proxyPanel = new Array(NPANEL).fill(null); this.proxyCol = new Array(NCOL).fill(null);
    this.hanging = [];
    const reach = 30 + BD.height * 0.35; RX = BD.x0 - reach; RZ = -reach; RW = Math.ceil((BD.length + 2 * reach) / RC); RD = Math.ceil((BD.depth + 2 * reach) / RC); this.rubble = new Float32Array(RW * RD);
    this.panelN = Array.from({ length: NPANEL }, (_, p) => panelNodes(p));
    this.nodeMass0 = Float64Array.from(f.mass);
    this.pose = makePose(); this.pose2 = makePose();
    this.placeStreet();
    this.oscLamp = LAMPS.map((_, i) => ({ f: LAMP_DYN.f * (1 + 0.06 * Math.sin(i * 7.1)), zeta: LAMP_DYN.zeta, x: 0, z: 0, vx: 0, vz: 0 }));
    this.oscTree = TREES.map((t, i) => ({ ...treeDyn(t.h), x: 0, z: 0, vx: 0, vz: 0, k: i }));
    this.oscCar = [{ f: 1.5, zeta: 0.16, x: 0, z: 0, vx: 0, vz: 0 }];                 // cars rocking on their springs
    this.interior = this.withInterior ? new Interior(RAPIER, this) : null;
    this.status = 'Standing, no damage'; this.stats = { wallsCracked: 0, wallsOut: 0, glassCracked: 0, glassFallen: 0, colsShear: 0, colsCrushed: 0, colsGone: 0, hinges: 0, beamsGone: 0, panelsGone: 0 };
  }
  dispose() { this.world?.free(); this.queue?.free(); this.interior?.dispose(); this.world = null; this.queue = null; this.interior = null; }
  reset(building = this.params) { this.params = PRESET_BUILDINGS[building] || building; this.motion.reset(); this.build(); }

  emit(k, x, y, z, e = 0, extra) { if (this.events.length < 4000) this.events.push({ k, t: this.time, x, y, z, e, ...extra }); }

  // ---- one tick --------------------------------------------------------------------------------
  tick() {
    const f = this.frame;
    this.motion.fill(f.AG, this.sub, this.dt);
    // A heap at rest on quiet ground has nothing left to solve; the solver wakes up with the next shaking.
    if (this.resting && this.motion.mode === 'rest') { this.time += TICK; this.ticks++; this.stepDebris(); this.oscillate(); if (this.ticks % 12 === 0) this.updateStatus(); return; }
    this.resting = false;
    f.x.step(this.sub, this.dt);
    this.time += TICK; this.ticks++;
    this.scanMembers();
    if (this.ticks % 2 === 0) this.scanFacade();
    this.measure();
    if (this.failing) {
      this.updateContacts();
      this.scanPanels();
      if (this.topoDirty && this.ticks % 4 === 0) this.checkPieces();
    }
    this.stepDebris();
    this.oscillate();
    this.interior?.step(this);
    if (this.ticks % 12 === 0) this.updateStatus();
    if (this.motion.mode !== 'rest') this.quiet = 0;
    if (this.collapsed && this.motion.mode === 'rest') { let v = 0; this.quiet += TICK; const kv = Math.max(0.86, 0.978 - 0.015 * this.quiet); for (let i = PER_FLOOR; i < f.nn; i++) if (!this.nodeGone[i]) {
      // tangled bars and rubble damp slow movements of what is left; fast falls are untouched
      const o = i * 3; if (f.V[o] ** 2 + f.V[o + 1] ** 2 + f.V[o + 2] ** 2 < 1) for (let k = 0; k < 3; k++) { const q = this.quiet > 4 && f.CN[i * 6 + 5] ? 0 : kv; f.V[o + k] *= q; f.W[o + k] *= q; }
      v = Math.max(v, Math.abs(f.V[i * 3]), Math.abs(f.V[i * 3 + 1]), Math.abs(f.V[i * 3 + 2])); }
      this.calm = v < 0.1 || (this.quiet > 8 && v < 0.8) ? (this.calm || 0) + 1 : 0; if (this.calm > 60) { this.resting = true; this.calm = 0; f.V.fill(0); f.W.fill(0); } }
  }
  run(seconds, cb) { const n = Math.round(seconds / TICK); for (let i = 0; i < n; i++) { this.tick(); if (cb && cb(this) === false) break; } }

  // ---- member damage ---------------------------------------------------------------------------
  scanMembers() {
    const f = this.frame, E = f.E, EN = f.EN, S = this.ES, X = f.X;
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
    if (this.activeCount() > ACTIVE_LIMIT * 0.8 || m.kind === 'lobby') { this.moduleState[m.id] = m.kind === 'lobby' ? MODULE_OFF : MODULE_CRUSHED; return; }
    this.moduleState[m.id] = MODULE_OFF;
    this.beginDebris();
    const t = (m.u0 + m.u1) / 2, out = OUT[m.side], wide = m.width - 0.25;
    const at = (k, up) => { const lo = X[a * 3 + k] + (X[b * 3 + k] - X[a * 3 + k]) * t, hi = X[c * 3 + k] + (X[d * 3 + k] - X[c * 3 + k]) * t; return lo + (hi - lo) * up; };
    const vat = (k, up) => { const lo = V[a * 3 + k] + (V[b * 3 + k] - V[a * 3 + k]) * t, hi = V[c * 3 + k] + (V[d * 3 + k] - V[c * 3 + k]) * t; return lo + (hi - lo) * up; };
    const yaw = m.side < 2 ? 0 : Math.PI / 2, q = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
    // tilt with the bay
    const lean = this.moduleDrift[m.id] || 0;
    const qt = quatMul(q, [0, 0, Math.sin(-lean / 2), Math.cos(lean / 2)]);
    const wall = (up, h, w, dep, kind, extra = 0) => {
      const p = [at(0, up) + out[0] * (0.36 + dep), at(1, up), at(2, up) + out[2] * (0.36 + dep)], v = [vat(0, up), vat(1, up), vat(2, up)];
      this.addBody({ kind, p, q: qt, size: [w, h, extra || 0.14], v, w: [0, 0, 0], mass: w * h * (extra || 0.14) * 2300 });
    };
    if (m.kind === 'room') {
      wall(0.0, 0.16, wide, 0.72, KIND.BALCONY, 1.35);
      wall(0.86, 0.55, wide, 0, KIND.WALL);
    } else if (m.kind === 'gable') { wall(0.27, m.height * 0.5, m.width * 0.48, 0, KIND.WALL); wall(0.77, m.height * 0.42, m.width * 0.46, 0, KIND.WALL); }
    else { wall(0.14, 0.8, wide, 0, KIND.WALL); wall(0.88, 0.5, wide, 0, KIND.WALL); }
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
    const f = this.frame; f.kill(e); this.topoDirty = true; this.failing = true; this.elemState[e] = 2; this.elemDamage[e] = 250;
    if (!keepMass) for (const n of [f.EN[e * 6], f.EN[e * 6 + 1]]) if (!f.fixed[n]) f.mass[n] = Math.max(6000, f.mass[n] - (this.bodyMass(e) / 2));
    if (e < NCOL) { this.dropProxy(this.proxyCol, e); this.elemCrush[e] = 250; }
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
  /** A crushed or torn column: what is left of its shaft becomes loose blocks. */
  columnGone(e) {
    const f = this.frame, a = f.EN[e * 6], b = f.EN[e * 6 + 1];
    const P = columnPose(f.X, f.Q, a, b, this.pose), b0 = colSize(elemStory(e)), mo = this.memberMotion(P, a, b, P.ey);
    const L = P.len; this.beginDebris();
    if (P.ey[1] > 0.3 || L > 1.2) {
      const many = this.activeCount() < ACTIVE_LIMIT * 0.6 && this.bodies.length < MAXB * 0.6 && !this.trappedAt(P.p[0], P.p[1], P.p[2], 0.4), n = many ? 3 : 1, r = this.random;
      for (let i = 0; i < n; i++) {
        const t = ((i + 0.5) / n - 0.5) * L * 0.8, len = Math.min(L * 0.8 / n, 1.1) * (0.75 + 0.2 * r());
        const j = [(r() - 0.5) * 0.1, (r() - 0.5) * 0.1];
        this.addBody({ kind: many || L > 1 ? KIND.BLOCK : KIND.ROCK, q: quatMul(P.q, [0, 0, Math.SQRT1_2, Math.SQRT1_2]),
          p: [P.p[0] + P.ey[0] * t + j[0], P.p[1] + P.ey[1] * t, P.p[2] + P.ey[2] * t + j[1]], size: [len, b0 * 0.8, b0 * 0.8],
          v: [mo.v[0], mo.v[1], mo.v[2]], w: mo.w, mass: len * b0 * b0 * 0.7 * 2400, small: true });
      }
    }
    this.emit('crush', P.p[0], P.p[1], P.p[2], 3e5 + f.el(e, 'Ep') * 0.2, { id: e, final: true });
    this.stats.colsGone++;
    this.removeElement(e);
  }
  beamGone(e) {
    const f = this.frame, a = f.EN[e * 6], b = f.EN[e * 6 + 1];
    if (this.activeCount() < ACTIVE_LIMIT) this.memberBody(e, a, b);
    this.stats.beamsGone++;
    const x = a * 3; this.emit('beam', f.X[x], f.X[x + 1], f.X[x + 2], f.el(e, 'Ep'), { id: e });
    this.removeElement(e);
  }
  /** Turns a member into one rigid body with the member's exact position and motion. */
  memberBody(e, a, b) {
    const f = this.frame;
    this.beginDebris();
    if (e < NCOL) {
      const P = columnPose(f.X, f.Q, a, b, this.pose), m = this.memberMotion(P, a, b, P.ey), s = colSize(elemStory(e));
      return this.addBody({ kind: KIND.COLUMN, p: P.p, q: P.q, size: [s, P.len, s], v: m.v, w: m.w, mass: this.bodyMass(e) });
    }
    const zb = !isXBeam(e), P = beamPose(f.X, f.Q, a, b, zb, beamHalf(e), this.pose), m = this.memberMotion(P, a, b, P.ex);
    return this.addBody({ kind: KIND.BEAM, p: P.p, q: P.q, size: [P.len, BEAM_D - SLAB_T, BEAM_B], v: m.v, w: m.w, mass: this.bodyMass(e) });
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
  /** A slab panel tears out. It breaks along its cracks; pieces next to a surviving beam hang from the bars. */
  panelGone(p, hang = true) {
    if (this.panelState[p] === 2) return;
    const f = this.frame, n = this.panelN[p];
    this.beginDebris();
    const P = panelPose(f.X, ...n, this.pose), mo = this.panelMotion(P, n);
    const info = panelInfo(p), type = info.type, l = panelLevel(p);
    this.panelState[p] = 2; this.stats.panelsGone++;
    this.dropProxy(this.proxyPanel, p);
    for (let k = 0; k < 2; k++) f.TN[(p * 2 + k) * 4 + 3] = 1;
    const q = this.model.panelMass[p] / 4;
    for (const i of n) if (!f.fixed[i]) f.mass[i] = Math.max(6000, f.mass[i] - q);
    const act = this.activeCount();
    this.emit('slab', P.p[0], P.p[1], P.p[2], 2e5, { id: p });
    if (act > ACTIVE_LIMIT) return;
    const extra = this.model.panelMass[p] / this.model.panelSlabMass[p];
    if (act > ACTIVE_LIMIT * 0.7 || this.trappedAt(P.p[0], P.p[1], P.p[2], 0.15)) {
      const [w, d] = PANEL_SIZE[type];
      this.addBody({ kind: KIND.SLAB, shape: -1, p: P.p, q: P.q, size: [w - 0.1, SLAB_T, d - 0.1], v: mo.v, w: mo.w, mass: this.model.panelSlabMass[p] * extra });
      return;
    }
    const edges = Object.fromEntries(Object.entries(info.edges).map(([k, v]) => [k, beamId(l, v)]));
    const pattern = p % 3;
    for (const si of slabPatterns[type][pattern]) {
      const s = slabShapes[si], c = s.center;
      const r = [P.ex[0] * c[0] + P.ez[0] * c[1], P.ex[1] * c[0] + P.ez[1] * c[1], P.ex[2] * c[0] + P.ez[2] * c[1]];
      const v = [mo.v[0] + mo.w[1] * r[2] - mo.w[2] * r[1], mo.v[1] + mo.w[2] * r[0] - mo.w[0] * r[2], mo.v[2] + mo.w[0] * r[1] - mo.w[1] * r[0]];
      const id = this.addBody({ kind: KIND.SLAB, shape: si, p: [P.p[0] + r[0], P.p[1] + r[1], P.p[2] + r[2]], q: P.q, size: [1, 1, 1], v, w: mo.w, mass: s.area * SLAB_T * 2400 * extra });
      if (!hang || id < 0 || this.bodies[id].state !== 1) continue;
      for (const k of ['z0', 'z1', 'x0', 'x1']) if (s.edges[k] && !f.dead(edges[k]) && this.elemDamage[edges[k]] < 235) { this.hangPiece(id, edges[k], P, r); break; }
    }
  }
  hangPiece(id, beam, P, r) {
    const f = this.frame, a = f.EN[beam * 6], b = f.EN[beam * 6 + 1], zb = !isXBeam(beam), R = RAPIER;
    const B = beamPose(f.X, f.Q, a, b, zb, beamHalf(beam), this.pose2);
    const anchor = this.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(...B.p).setRotation({ x: B.q[0], y: B.q[1], z: B.q[2], w: B.q[3] }));
    const rb = this.bodies[id].rb, t = rb.translation();
    // hinge line: the slab edge over the beam, at slab height
    const c = [t.x - B.p[0], t.y - B.p[1], t.z - B.p[2]], along = c[0] * B.ex[0] + c[1] * B.ex[1] + c[2] * B.ex[2], h = (BEAM_D - SLAB_T) / 2 + SLAB_T / 2;
    const w = [0, 1, 2].map((k) => B.p[k] + B.ex[k] * along + B.ey[k] * h), d = [w[0] - t.x, w[1] - t.y, w[2] - t.z];
    const inBody = [d[0] * P.ex[0] + d[1] * P.ex[1] + d[2] * P.ex[2], d[0] * P.ey[0] + d[1] * P.ey[1] + d[2] * P.ey[2], d[0] * P.ez[0] + d[1] * P.ez[1] + d[2] * P.ez[2]];
    const side = zb ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
    const joint = this.world.createImpulseJoint(R.JointData.revolute({ x: along, y: h, z: 0 }, { x: inBody[0], y: inBody[1], z: inBody[2] }, side), anchor, rb, true);
    void joint;
    // bars bend plastically: some resistance to turning
    try { joint.configureMotorVelocity(0, this.bodies[id].mass * 1.2); } catch { /* optional */ }
    this.hanging.push({ id, beam, anchor, joint, a, b, zb, turn: 0, last: 0 });
  }
  updateHanging() {
    const f = this.frame, X = f.X;
    for (let i = this.hanging.length - 1; i >= 0; i--) {
      const h = this.hanging[i], body = this.bodies[h.id], rb = body.rb;
      if (body.state !== 1) { this.world.removeRigidBody(h.anchor); this.hanging.splice(i, 1); continue; }
      const B = beamPose(X, f.Q, h.a, h.b, h.zb, beamHalf(h.beam), this.pose2);
      h.anchor.setNextKinematicTranslation({ x: B.p[0], y: B.p[1], z: B.p[2] }); h.anchor.setNextKinematicRotation({ x: B.q[0], y: B.q[1], z: B.q[2], w: B.q[3] });
      const w = rb.angvel(), v = rb.linvel(), rate = Math.hypot(w.x, w.y, w.z);
      h.turn += rate * TICK;
      const pull = Math.hypot(v.x, v.y, v.z);
      // Bars snap after being folded back and forth, or when the beam they are cast into is gone.
      if (f.dead(h.beam) || h.turn > 4.2 || pull > 9) {
        this.emit('rebar', B.p[0], B.p[1], B.p[2], 2e4);
        this.world.removeRigidBody(h.anchor); this.hanging.splice(i, 1); continue;
      }
      const load = body.mass * G0 / 2;
      f.FX[h.a * 3 + 1] -= load; f.FX[h.b * 3 + 1] -= load;
    }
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
    const soft = 1.1, clr = BEAM_D + RUBBLE + soft, w = [0, 0, 0, 0], best = [0, 0, 0, 0];
    for (let n = PER_FLOOR; n < nn; n++) {
      const o = n * CS;
      if (f.fixed[n]) { CN[n * 6 + 5] = 0; continue; }
      const x = X[n * 3], y = X[n * 3 + 1], z = X[n * 3 + 2], level = Math.floor(n / PER_FLOOR);
      let top = this.rubbleAt(x, z) + (this.contactPanel[n] === -1 ? 0.2 : 0), bp = -1, held = this.contactPanel[n] === -1 ? 0.2 : 0;
      for (let p = 0; p < (level - 1) * PANELS_PER_FLOOR; p++) {
        const b = p * 4; const mine = p === this.contactPanel[n], g = mine ? 0.4 : 0; if (x < boxes[b] - g || x > boxes[b + 1] + g || z < boxes[b + 2] - g || z > boxes[b + 3] + g) continue;
        const q = this.panelN[p]; const s = baryQuad(X, q, x, z, w, mine ? 0.06 : 1e-3); if (s === null) continue;
        // stay on the same support unless another one is clearly higher, so two floors at one level do not swap
        const lift = mine ? 0.2 : 0;
        if (s + lift > top && s < y + (mine ? 1.6 : 0.2)) { top = s + lift; bp = p; held = lift; best[0] = w[0]; best[1] = w[1]; best[2] = w[2]; best[3] = w[3]; }
      }
      top -= held;
      const pen = top + clr - y;
      CN[n * 6] = n;
      if (pen < -0.8) { CN[n * 6 + 5] = 0; this.contactPanel[n] = -2; C[o + 4] = clr; continue; }
      const fresh = !CN[n * 6 + 5];
      if (fresh || this.contactPanel[n] !== bp) {
        C[o + 7] = C[o + 8] = 0; C[o + 6] = 0; C[o + 5] = 1.2e9; C[o + 10] = 4.5e7; C[o + 11] = soft; C[o + 12] = 4.5e6;
        // Entering sideways under or beside another floor must not start with a jump in force.
        C[o + 4] = pen > soft + 0.1 && (fresh || C[o + 9] === 0) ? clr - pen + 0.02 : fresh ? clr : Math.max(clr - 1.2, Math.min(clr + 0.2, this.contactPen[n] - top + y));
        this.contactPanel[n] = bp;
      }
      if (bp < 0) { CN[n * 6 + 1] = -1; C[o] = top; } else for (let k = 0; k < 4; k++) { CN[n * 6 + 1 + k] = this.panelN[bp][k]; C[o + k] = best[k]; }
      CN[n * 6 + 5] = 1;
      const fn = C[o + 9];
      if (fn > 2e5 && this.contactFn[n] === 0) {
        const vy = -V[n * 3 + 1];
        if (vy > 0.4 || fn > 4e6) this.emit('impact', x, top + 0.2, z, 0.5 * f.mass[n] * Math.max(1, vy * vy) * 3, { v: vy });
      }
      this.contactFn[n] = fn > 0 ? fn : 0;
      this.contactPen[n] = top + C[o + 4] - y;
    }
    if (f.nc !== nn) { f.nc = nn; f.setCounts(); }
  }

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
    const f = this.frame, nn = f.nn, inside = new Set();
    for (let i = PER_FLOOR; i < nn; i++) if (!f.fixed[i] && find(i) === root) inside.add(i);
    for (let p = 0; p < NPANEL; p++) if (this.panelState[p] !== 2 && this.panelN[p].every((i) => inside.has(i))) this.panelGone(p, false);
    for (let e = 0; e < NELEM; e++) {
      if (f.EN[e * 6 + 5]) continue;
      const a = f.EN[e * 6], b = f.EN[e * 6 + 1];
      if (!inside.has(a)) continue;
      if (this.activeCount() < ACTIVE_LIMIT) this.memberBody(e, a, b);
      this.removeElement(e, true);
    }
    for (const i of inside) { f.fixed[i] = 2; this.nodeGone[i] = 1; f.CN[i * 6 + 5] = 0; f.FX.fill(0, i * 3, i * 3 + 3); }
    for (const t of trussOf(this, inside)) f.TN[t * 4 + 3] = 1;
    for (const m of MODULES) if (this.moduleState[m.id] < MODULE_OFF && m.nodes.some((n) => inside.has(n))) this.moduleOff(m);
    this.topoDirty = true;
  }

  // ---- rigid bodies ----------------------------------------------------------------------------
  activeCount() { return this.activeN || 0; }
  makeRigid(id, { kind, shape, size, mass, friction }, p, q, v, w) {
    const R = RAPIER;
    const d = R.RigidBodyDesc.dynamic().setTranslation(p[0], p[1], p[2]).setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] })
      .setLinvel(v[0], v[1], v[2]).setAngvel({ x: w[0], y: w[1], z: w[2] }).setLinearDamping(0.02).setAngularDamping(kind === KIND.CAR ? 0.8 : 0.15);
    if (kind === KIND.FURN && this.time === 0) d.setSleeping(true);
    if (kind === KIND.CAR) d.setCanSleep(true);
    const rb = this.world.createRigidBody(d);
    let c;
    if (kind === KIND.SLAB && shape >= 0) c = R.ColliderDesc.convexHull(slabHull(slabShapes[shape], 0.975));
    else if (kind === KIND.ROCK) { const s = rockShapes[shape % rockShapes.length], a = new Float32Array(s.length * 3); s.forEach((k, i) => { a[i * 3] = k[0] * size[0]; a[i * 3 + 1] = k[1] * size[1]; a[i * 3 + 2] = k[2] * size[2]; }); c = R.ColliderDesc.convexHull(a); }
    else { const m = Math.min(0.03, Math.min(...size) * 0.12); c = R.ColliderDesc.cuboid(size[0] / 2 - m, size[1] / 2 - m, size[2] / 2 - m); }
    c.setMass(mass).setFriction(friction).setRestitution(0.06).setCollisionGroups(groups(G_DEBRIS, G_DEBRIS | G_GROUND | G_STRUCT))
      .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(mass * 90);
    const col = this.world.createCollider(c, rb);
    this.colliderMap.set(col.handle, { body: id });
    return { rb, col };
  }
  /** A piece that was lying on a floor becomes free again when that floor goes. */
  release(b, v) {
    const o = b.id * 7, P = this.BP, r = this.makeRigid(b.id, b, [P[o], P[o + 1], P[o + 2]], [P[o + 3], P[o + 4], P[o + 5], P[o + 6]], v, [0, 0, 0]);
    b.rb = r.rb; b.col = r.col; b.state = 1; b.attach = null; b.born = this.time; b.vel = v.slice(); if (b.counted) this.activeN++;
  }
  addBody({ kind, shape = 0, p, q, size, v, w, mass, small = false, fixed = false, friction = 0.75 }) {
    if (this.bodies.length >= MAXB) return -1;
    const id = this.bodies.length, { rb, col } = this.makeRigid(id, { kind, shape, size, mass, friction }, p, q, v, w);
    this.bodies.push({ id, rb, col, kind, shape, size, mass, friction, state: 1, small, vel: v.slice(), free: Math.min(16, Math.hypot(v[0], v[2]) + 2), born: this.time, hit: 0, attach: null });
    const loose = kind !== KIND.CAR && kind !== KIND.FURN; this.bodies[id].counted = loose; if (loose) this.activeN = (this.activeN || 0) + 1;
    this.writePose(id, p, q);
    if (this.failing && this.boxes && kind !== KIND.CAR && this.trapped(this.bodies[id])) this.embed(this.bodies[id], this.trapPanel);
    this.emit('spawn', p[0], p[1], p[2], 0, { id, kind, shape, size: size.slice(), seed: (id * 7919) % 1000 });
    return id;
  }
  writePose(id, p, q) { const o = id * 7, B = this.BP; B[o] = p[0]; B[o + 1] = p[1]; B[o + 2] = p[2]; B[o + 3] = q[0]; B[o + 4] = q[1]; B[o + 5] = q[2]; B[o + 6] = q[3]; }
  removeBody(b) { this.colliderMap.delete(b.col.handle); this.world.removeRigidBody(b.rb); b.rb = null; b.col = null; if (b.counted) this.activeN--; }

  beginDebris() {
    if (this.debrisActive) return;
    this.debrisActive = true;
  }
  dropProxy(list, i) { const p = list[i]; if (p) { this.colliderMap.delete(p.col.handle); this.world.removeRigidBody(p.rb); list[i] = null; } }
  /** Moving copies of the standing structure for debris to hit. They follow the solver; forces go back to it. */
  syncProxies() {
    const f = this.frame, X = f.X, R = RAPIER, P = this.pose;
    const make = (x, y, z, desc, tag) => {
      const rb = this.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(P.p[0], P.p[1], P.p[2]).setRotation({ x: P.q[0], y: P.q[1], z: P.q[2], w: P.q[3] }));
      const col = this.world.createCollider(R.ColliderDesc.cuboid(x, y, z).setFriction(0.8).setCollisionGroups(groups(G_STRUCT, G_DEBRIS)).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(400), rb);
      this.colliderMap.set(col.handle, tag); return { rb, col };
    };
    const place = (q) => { q.rb.setNextKinematicTranslation({ x: P.p[0], y: P.p[1], z: P.p[2] }); q.rb.setNextKinematicRotation({ x: P.q[0], y: P.q[1], z: P.q[2], w: P.q[3] }); };
    for (let p = 0; p < NPANEL; p++) {
      if (this.panelState[p] === 2) continue;
      panelPose(X, ...this.panelN[p], P);
      if (!this.proxyPanel[p]) this.proxyPanel[p] = make(panelInfo(p).w / 2 - 0.01, SLAB_T / 2 - 0.005, panelInfo(p).d / 2 - 0.01, null, { panel: p }); else place(this.proxyPanel[p]);
    }
    for (let e = 0; e < NCOL; e++) {
      if (f.EN[e * 6 + 5]) continue;
      if (this.elemCrush[e] > 120) { this.dropProxy(this.proxyCol, e); continue; }
      columnPose(X, f.Q, f.EN[e * 6], f.EN[e * 6 + 1], P);
      const s = colSize(elemStory(e)) / 2;
      if (!this.proxyCol[e]) this.proxyCol[e] = make(s, Math.max(0.2, P.len / 2 - 0.05), s, null, { column: e }); else place(this.proxyCol[e]);
    }
  }
  stepDebris() {
    const f = this.frame, g = this.motion.a, W = this.world;
    f.FX.fill(0); f.TX.fill(0); this.restLoad.fill(0);
    const shaking = Math.abs(g[0]) + Math.abs(g[1]) + Math.abs(g[2]);
    if (!this.debrisActive) {
      if (this.canopyLoose !== true) this.checkFixtures();
      if (shaking < 0.8 && this.ticks % 4) return;       // parked cars only: nothing moves below their friction
    } else { this.checkFixtures(); this.syncProxies(); this.updateHanging(); }
    // Inertial load of the shaking ground, averaged over the tick.
    let ax = 0, ay = 0, az = 0; const SUB = this.sub; for (let i = 0; i < SUB; i++) { ax += f.AG[i * 3]; ay += f.AG[i * 3 + 1]; az += f.AG[i * 3 + 2]; }
    W.gravity = { x: -ax / SUB, y: -G0 - ay / SUB, z: -az / SUB };
    if (shaking > 2.5) for (const b of this.bodies) if (b.state === 1 && b.rb.isSleeping()) b.rb.wakeUp();
    W.step(this.queue);
    const breakList = [];
    this.queue.drainContactForceEvents((ev) => {
      const A = this.colliderMap.get(ev.collider1()), B = this.colliderMap.get(ev.collider2());
      const bodyTag = A?.body !== undefined ? A : B?.body !== undefined ? B : null;
      if (!bodyTag) return;
      const body = this.bodies[bodyTag.body], struct = A && A.body === undefined ? A : B && B.body === undefined ? B : null;
      const mag = ev.totalForceMagnitude();
      if (struct && body.rb) this.pushStructure(struct, body, ev.totalForce(), mag);
      const dv = (mag * TICK) / body.mass;
      // A piece under load shows a large force without moving; only a moving one makes an impact.
      const speed = Math.hypot(body.vel[0], body.vel[1], body.vel[2]);
      if (dv > 0.9 && speed > 1.2) {
        const t = body.rb.translation();
        if (this.time - body.hit > 0.12) { body.hit = this.time; this.emit('hit', t.x, Math.max(0.05, t.y - 0.3), t.z, 0.5 * body.mass * Math.min(dv, speed) ** 2, { kind: body.kind }); }
        if (dv > 3.2 && speed > 2.5) breakList.push(body);
        if (body.kind === KIND.CAR) this.crushed[body.id] = Math.min(250, Math.max(this.crushed[body.id], dv * 22));
      }
      if (A?.body !== undefined && B?.body !== undefined) for (const o of [A.body, B.body]) { const c = this.bodies[o]; if (c.kind === KIND.CAR && mag > 9e4) this.crushed[o] = Math.min(250, Math.max(this.crushed[o], mag / 3000)); }
    });
    // The heap's resting weight reaches the structure smoothly; the engine's own step-to-step chatter does not.
    if (this.debrisActive) for (let i = 0; i < f.nn * 3; i++) { const v = (this.restMean[i] += 0.14 * (this.restLoad[i] - this.restMean[i])); f.FX[i] += v; }
    for (const b of breakList) this.breakBody(b);
    for (const b of this.bodies) {
      if (b.state === 1) {
        if (b.rb.isSleeping()) { b.vel.fill(0); continue; }
        const t = b.rb.translation(), q = b.rb.rotation(), o = b.id * 7, P = this.BP;
        P[o] = t.x; P[o + 1] = t.y; P[o + 2] = t.z; P[o + 3] = q.x; P[o + 4] = q.y; P[o + 5] = q.z; P[o + 6] = q.w;
        if (this.debrisActive) this.tameRebound(b);
        if (t.y < -3 || Math.abs(t.x) > 280 || Math.abs(t.z) > 280) { this.removeBody(b); b.state = 0; P[o + 1] = -50; }
      } else if (b.state === 2 && b.attach.panel >= 0) this.followPanel(b);
    }
    if (this.debrisActive && this.failing && this.ticks % 2 === 0) this.embedSqueezed();
  }
  /** Concrete does not bounce. When the rigid-body solver pushes overlapping pieces apart it can add energy
      that no real impact gave them, so rebound speed is held to what a near-plastic impact allows. */
  tameRebound(b) {
    const v = b.rb.linvel(); let hit = false;
    const h = Math.hypot(v.x, v.z), most = Math.max(b.free, 8);
    if (v.y > 2.5) { v.y = 2.5; hit = true; } else if (v.y < -34) { v.y = -34; hit = true; }
    if (h > most) { v.x *= most / h; v.z *= most / h; hit = true; }
    if (hit) { b.rb.setLinvel(v, true); const w = b.rb.angvel(), s = Math.hypot(w.x, w.y, w.z); if (s > 5) b.rb.setAngvel({ x: (w.x * 5) / s, y: (w.y * 5) / s, z: (w.z * 5) / s }, true); }
    b.vel[0] = v.x; b.vel[1] = v.y; b.vel[2] = v.z;
  }
  /** Contact force on a slab or column goes to its corner joints. */
  pushStructure(tag, body, F, mag) {
    const f = this.frame, t = body.rb.translation();
    const n = tag.panel !== undefined ? this.panelN[tag.panel] : [f.EN[tag.column * 6], f.EN[tag.column * 6 + 1]];
    let M = 0; for (const i of n) M += f.mass[i];
    const c = [0, 0, 0]; for (const i of n) for (let k = 0; k < 3; k++) c[k] += f.X[i * 3 + k] / n.length;
    // The moving copy acts like an infinitely heavy partner. Keep the resting weight as it is and
    // reduce the impact part to what two bodies of these masses exchange in an inelastic hit.
    // A free piece cannot hand over more momentum than it has; anything above that is the solver
    // squeezing it between two plates, which the floor-to-floor contact already accounts for.
    const v = f.V, i0 = n[0] * 3, rel = Math.hypot(body.vel[0] - v[i0], body.vel[1] - v[i0 + 1], body.vel[2] - v[i0 + 2]);
    mag = Math.max(mag, 1e-9);
    const most = Math.min(mag, body.mass * (4 * G0 + (1.1 * rel) / TICK));
    const rest = Math.min(most, body.mass * G0 * 4), hit = (most - rest) * (M / (M + body.mass));
    let sg = 1; if (F.x * (c[0] - t.x) + F.y * (c[1] - t.y) * 4 + F.z * (c[2] - t.z) < 0) sg = -1;
    const cap = 1.5e7, kr = (sg * Math.min(rest, cap)) / mag, kh = (sg * Math.min(hit, cap)) / mag, S = this.restLoad;
    const add = (i, w) => { i *= 3; f.FX[i] += F.x * kh * w; f.FX[i + 1] += F.y * kh * w; f.FX[i + 2] += F.z * kh * w; S[i] += F.x * kr * w; S[i + 1] += F.y * kr * w; S[i + 2] += F.z * kr * w; };
    if (tag.panel !== undefined) {
      const w = [0.25, 0.25, 0.25, 0.25]; baryQuad(f.X, n, t.x, t.z, w); for (let k = 0; k < 4; k++) add(n[k], w[k]);
    } else {
      const y0 = f.X[n[0] * 3 + 1], y1 = f.X[n[1] * 3 + 1], u = Math.max(0, Math.min(1, (t.y - y0) / (y1 - y0 || 1))); add(n[0], 1 - u); add(n[1], u);
    }
  }
  /** Long or large pieces snap when they land hard. The parts keep the motion of the whole. */
  breakBody(b) {
    if (b.state !== 1 || this.time - b.born < 0.03 || this.activeCount() > ACTIVE_LIMIT * 0.85) return;
    const t = b.rb.translation(), q = b.rb.rotation(), v = b.rb.linvel(), w = b.rb.angvel(), Q = [q.x, q.y, q.z, q.w], r = this.random;
    const parts = [];
    if ((b.kind === KIND.BEAM || b.kind === KIND.COLUMN) && Math.max(...b.size) > 2) {
      const ax = b.kind === KIND.BEAM ? 0 : 1, L = b.size[ax], n = L > 5 ? 3 : 2; let cuts = [0];
      for (let i = 1; i < n; i++) cuts.push((i + (r() - 0.5) * 0.4) / n); cuts.push(1);
      for (let i = 0; i < n; i++) { const l = (cuts[i + 1] - cuts[i]) * L, c = ((cuts[i + 1] + cuts[i]) / 2 - 0.5) * L; const off = [0, 0, 0]; off[ax] = c;
        parts.push({ kind: KIND.BLOCK, off, size: ax === 0 ? [l - 0.03, b.size[1], b.size[2]] : [l - 0.03, b.size[0], b.size[2]], turn: ax === 1, mass: b.mass * l / L }); }
    } else if (b.kind === KIND.SLAB && b.shape === -1) {
      const type = PANEL_SIZE.reduce((k, [w, d], i) => (Math.abs(w - 0.1 - b.size[0]) + Math.abs(d - 0.1 - b.size[2]) < 0.02 ? i : k), 0); for (const si of slabPatterns[type][b.id % 3]) { const s = slabShapes[si]; parts.push({ kind: KIND.SLAB, shape: si, off: [s.center[0], 0, s.center[1]], size: [1, 1, 1], mass: b.mass * s.area / (b.size[0] * b.size[2]) }); }
    } else if ((b.kind === KIND.WALL && b.size[0] > 2.5) || b.kind === KIND.BALCONY) {
      for (const s of [-1, 1]) parts.push({ kind: KIND.WALL, off: [s * b.size[0] / 4, 0, 0], size: [b.size[0] / 2 - 0.04, b.size[1], b.size[2]], mass: b.mass / 2 });
    } else return;
    this.removeBody(b); b.state = 0; this.BP[b.id * 7 + 1] = -50;
    for (const p of parts) {
      const o = qRot(Q, p.off), vv = [v.x + w.y * o[2] - w.z * o[1], v.y + w.z * o[0] - w.x * o[2], v.z + w.x * o[1] - w.y * o[0]];
      this.addBody({ kind: p.kind, shape: p.shape ?? 0, p: [t.x + o[0], t.y + o[1], t.z + o[2]], q: p.turn ? quatMul(Q, [0, 0, Math.SQRT1_2, Math.SQRT1_2]) : Q, size: p.size, v: vv, w: [w.x, w.y, w.z], mass: p.mass });
    }
    this.emit('snap', t.x, t.y, t.z, 0.5 * b.mass * 10);
  }
  /** Debris caught between a descending floor and what is under it is pressed in place: it stops being a
      free body and moves with the floor it lies on, instead of being squeezed out by two rigid plates. */
  embedSqueezed() { if (this.boxes) for (const b of this.bodies) if (b.state === 1 && b.kind !== KIND.CAR && this.trapped(b)) this.embed(b, this.trapPanel); }
  /** Is this piece about to be caught between a coming-down floor and what lies below it? */
  trapped(b) { const o = b.id * 7; return this.trappedAt(this.BP[o], this.BP[o + 1], this.BP[o + 2], b.kind === KIND.SLAB ? 0.15 : 0.35 * Math.max(...b.size) + 0.15 * Math.min(...b.size)); }
  trappedAt(x, y, z, half) {
    if (!this.boxes) return false;
    const f = this.frame, X = f.X, V = f.V, box = this.boxes, w = TMP_W;
    let below = 0, bp = -1, above = 1e9, vUp = 0, vLow = 0;
    for (let p = 0; p < NPANEL; p++) {
      const k = p * 4; if (x < box[k] - 0.4 || x > box[k + 1] + 0.4 || z < box[k + 2] - 0.4 || z > box[k + 3] + 0.4) continue;
      const q = this.panelN[p]; let s = baryQuad(X, q, x, z, w);
      if (s === null) { s = Math.min(X[q[0] * 3 + 1], X[q[1] * 3 + 1], X[q[2] * 3 + 1], X[q[3] * 3 + 1]); w[0] = w[1] = w[2] = w[3] = 0.25; }
      const v = w[0] * V[q[0] * 3 + 1] + w[1] * V[q[1] * 3 + 1] + w[2] * V[q[2] * 3 + 1] + w[3] * V[q[3] * 3 + 1];
      if (s <= y + 0.05) { if (s > below) { below = s; bp = p; vLow = v; } } else if (s < above) { above = s; vUp = v; }
    }
    if (above > 1e8) return false;
    if (bp < 0) below = this.rubbleAt(x, z);
    if (y - below > (bp < 0 ? 0.6 : 1.3) + half) return false;           // still falling: it has to land on something first
    const closing = Math.max(0, vLow - vUp), gap = above - below - SLAB_T;
    this.trapPanel = bp;
    // compacted storey, or a floor that reaches the piece within the next few ticks
    return (gap < BEAM_D + 1.1 && above - SLAB_T < y + half + 0.5) || (closing > 1 && above - SLAB_T - BEAM_D * 0.5 < y + half + closing * 5 * TICK);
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
  embed(b, panel) {
    if (panel < 0) { // lies on the ground: stays as a fixed obstacle and adds to the rubble layer
      const o = b.id * 7; b.state = 3; b.attach = { panel }; b.vel.fill(0); b.rb.setBodyType(RAPIER.RigidBodyType.Fixed, false); if (b.counted) this.activeN--;
      this.addRubble(this.BP[o], this.BP[o + 2], Math.min(b.mass / 3200, 6)); return;
    }
    const o = b.id * 7, p = [this.BP[o], this.BP[o + 1], this.BP[o + 2]], q = [this.BP[o + 3], this.BP[o + 4], this.BP[o + 5], this.BP[o + 6]];
    this.removeBody(b); b.state = 2; b.attach = { panel };
    if (panel >= 0) {
      const P = panelPose(this.frame.X, ...this.panelN[panel], this.pose), iq = [-P.q[0], -P.q[1], -P.q[2], P.q[3]];
      b.attach.off = qRot(iq, [p[0] - P.p[0], p[1] - P.p[1], p[2] - P.p[2]]); b.attach.q = quatMul(iq, q);
    }
  }
  followPanel(b) {
    const p = b.attach.panel; if (this.panelState[p] === 2) { if (this.BP[b.id * 7 + 1] > this.rubbleAt(this.BP[b.id * 7], this.BP[b.id * 7 + 2]) + 0.8) return this.release(b, b.vel); b.attach.panel = -1; this.addRubble(this.BP[b.id * 7], this.BP[b.id * 7 + 2], b.mass / 3200); return; }
    const P = panelPose(this.frame.X, ...this.panelN[p], this.pose), r = qRot(P.q, b.attach.off);
    this.writePose(b.id, [P.p[0] + r[0], P.p[1] + r[1], P.p[2] + r[2]], quatMul(P.q, b.attach.q));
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
        if (load > x.hold || this.panelState[x.panel] === 2 || P.ey[1] < 0.93) { x.loose = true; this.beginDebris(); this.syncProxies(); this.addBody({ kind: x.kind, p: [x.pose.p[0], x.pose.p[1] + 0.02, x.pose.p[2]], q: x.pose.q, size: x.size, v, w: m.w, mass: x.mass }); this.emit('fixture', ...x.pose.p, 2e4, { id: x.name }); }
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
    if (!this.collapsed && !crushing.length) { if (calm) t = t === 'No damage' ? 'Standing, no damage' : `At rest after shaking. ${({ 'Partition walls cracking': 'Partition walls cracked', 'Windows cracking': 'Windows cracked', 'Beams yielding, permanent damage': 'Beams permanently damaged' })[t] || t.replace('failing', 'failed').replace('cracking', 'cracked').replace('Glass falling, ', 'Damaged, ')}`; else if (t === 'No damage') t = 'Swaying, no damage'; }
    this.status = now + t;
  }
}

// ---- small maths ----
export function quatMul(a, b) { return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]; }
export function qRot(q, v) { const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; }
/** Height of a slab panel under (x, z) and the weights of its corners; null when outside. */
function baryQuad(X, q, x, z, w, tol = 1e-3) {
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
const TMP_W = [0, 0, 0, 0];
function* trussOf(sim, nodes) { const f = sim.frame; for (let t = 0; t < f.nt; t++) if (!f.TN[t * 4 + 3] && (nodes.has(f.TN[t * 4]) || nodes.has(f.TN[t * 4 + 1]))) yield t; }
export { G_DEBRIS, G_GROUND };
