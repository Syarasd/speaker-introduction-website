// Single parts dropped on the ground or loaded across a gap, with the same breaking as in the hotel. Used by the bench page
// and by tests/drops.mjs.
import { Simulation, initPhysics, TICK } from './sim.js';
import { setBuilding, PRESET_BUILDINGS, B as BD, NPANEL, NELEM, SLAB_T, BEAM_B, BEAM_D } from './building.js';
import { properties } from './model.js';
import { columnBars, beamBars } from './rebar.js';
import { MODULES } from './facade.js';
import { MAT, KIND } from './shapes.js';
import { box, measure } from './poly.js';
import { rng } from './rng.js';
import { DENSITY } from './breaking.js';
export { initPhysics, TICK };
const axisQ = (k, a) => { const q = [0, 0, 0, Math.cos(a / 2)]; q[k] = Math.sin(a / 2); return q; };
export const PARTS = { beam: { mat: MAT.BEAM, L: 6.5 }, column: { mat: MAT.COLUMN, L: 2.7 }, slab: { mat: MAT.SLAB, L: 5 } };

export class DropLab {
  constructor() { this.s = null; }
  /** part: beam, column, slab. how: flat, end, across, gap. height in m (for gap: ignored). era: 1970 or modern. */
  start({ part = 'beam', how = 'flat', height = 3, era = '1970', seed = 1 } = {}) {
    setBuilding(PRESET_BUILDINGS[era]); const s = this.s = Object.create(Simulation.prototype), nn = 4; this.how = how; this.part = part; this.load = 0; this.cracked = this.folded = 0; this.weight = undefined;
    Object.assign(s, { frame: { X: new Float64Array(nn * 3), V: new Float64Array(nn * 3), W: new Float64Array(nn * 3), Q: new Float64Array(nn * 4), FX: new Float64Array(nn * 3), nn, mass: new Float64Array(nn) }, model: { panelMass: new Float64Array(NPANEL), elemMass: new Float64Array(NELEM), panelSlabMass: new Float64Array(NPANEL) }, tough: BD.detailing > 0.5, time: 0, ticks: 0, events: [], random: rng(77 + seed), bodies: [], activeN: 0, ties: [], roots: [], nodeGone: new Uint8Array(nn), panelState: new Uint8Array(NPANEL).fill(2), panelN: [], restMean: new Float64Array(nn * 3), crushed: new Uint8Array(100), motion: { a: [0, 0, 0], mode: 'rest' }, failing: true, collapsed: true, debrisActive: false, resting: true, quiet: 0 });
    s.startSupport(); s.startBreaking(); s.BP = s.R.P.subarray(0, 48000 * 7); s.moduleGone = new Uint8Array(MODULES.length); s.startRubble(); s.trap.fill(0); s.trapOwn.fill(0); s.debrisActive = true; s.anchors = new Set();
    const props = properties(), P = PARTS[part], w = part === 'beam' ? BEAM_B : part === 'column' ? 0.6 : 5, h = part === 'beam' ? BEAM_D : part === 'column' ? 0.6 : SLAB_T, bars = part === 'beam' ? beamBars(BEAM_B, BEAM_D, 0.0015, 0.0011, props.tieBar) : part === 'column' ? columnBars(0.6, props.colRho, props.tieBar) : null;
    const turn = how === 'end' ? axisQ(2, 1.5) : how === 'across' ? axisQ(2, 0.02) : how === 'gap' ? [0, 0, 0, 1] : axisQ(2, 0.035), up = how === 'end' ? P.L / 2 : h / 2 + 0.018 * P.L; let y = height + up;
    if (how === 'across' || how === 'gap') { const block = (x, id, sz) => { const r = s.addRoot({ type: 'plain', block: 1 }, [x, sz[1] / 2, 0], [0, 0, 0, 1]), i = s.addPiece(r, MAT.CORE, box(sz.map((v) => -v / 2), sz.map((v) => v / 2)), sz[0] * sz[1] * sz[2] * DENSITY, () => [0, 0, 0], [0, 0, 0]); const b = s.bodies[i]; b.sets = null; b.fixed = true; s.R.CRU[i] = 5e7; s.R.x.turn(i, 3); b.state = 4; void id; }; if (how === 'gap') { block(-P.L / 2 + 0.05, 0, [0.4, 0.8, 1.2]); block(P.L / 2 - 0.05, 1, [0.4, 0.8, 1.2]); y = 0.8 + h / 2 + 0.001; } else { block(0.3, 0, [0.7, 0.7, 1.6]); y += 0.7; } s.followNode = () => {}; s.aim = () => {}; }
    const full = part === 'slab' ? [5, h, 5] : [P.L, h, w], root = s.addRoot({ type: 'plain', member: bars ? part : undefined, L: P.L, bars, slab: part === 'slab' ? 1 : 0 }, [0, y, 0], turn), poly = box(full.map((v) => -v / 2), full.map((v) => v / 2)), id = s.addPiece(root, P.mat, poly, measure(poly).v * DENSITY, () => [0, 0, 0], [0, 0, 0]);
    this.mass = s.bodies[id]?.mass || 1; this.first = id; if (how === 'gap') { this.weight = s.bodies.length; const r = s.addRoot({ type: 'plain', block: 1 }, [0, y + h / 2 + 0.301, 0], [0, 0, 0, 1]), i = s.addPiece(r, MAT.CORE, box([-0.3, -0.3, -0.3], [0.3, 0.3, 0.3]), 100, () => [0, 0, 0], [0, 0, 0]); s.bodies[i].sets = null; s.R.CRU[i] = 5e7; s.bodies[i].fixed = true; this.weight = i; }
    this.events = []; return this;
  }
  step() {
    const s = this.s; s.time += TICK; s.ticks++; s.frame.FX.fill(0); if (this.weight !== undefined && this.how === 'gap' && !this.folded) { this.load = Math.min(30000, 100 + s.time * 1500); const b = s.bodies[this.weight]; b.mass = this.load; s.R.IM[this.weight] = 1 / this.load; if (s.cracks > 0 && !this.cracked) this.cracked = this.load; if (s.ties.length) this.folded = this.load; }
    s.stepBodies([0, -9.81, 0], this.how === 'gap' ? 2 : 0);      // while it is being loaded nothing is taken to be at rest
    s.stepSmall();
  }
  /** What there is now: lumps by size, how many are still tied, how many cracks. */
  look() {
    const s = this.s, L = s.bodies.filter((b) => b.state && b.kind === KIND.PIECE && !b.fixed), par = new Map(L.map((b) => [b, b])), find = (b) => { while (par.get(b) !== b) b = par.get(b); return b; }; for (const t of s.ties) if (typeof t.to !== 'number' && par.has(t.b) && par.has(t.to)) par.set(find(t.b), find(t.to)); const groups = new Map(); for (const b of L) groups.set(find(b), (groups.get(find(b)) || 0) + b.mass); let whole = 0; for (const m of groups.values()) whole = Math.max(whole, m);
    const big = Math.max(0, ...L.map((b) => Math.max(...b.size))); return { lumps: L.length, biggest: big, small: s.sN, cracks: s.cracks, groups: groups.size, held: whole / this.mass, pieces: L.reduce((q, b) => q + b.mass, 0) / this.mass, joints: s.ties.length };
  }
}
