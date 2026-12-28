// A laboratory specimen: one column with its top and bottom joints and short beam stubs. The weight above stays
// constant while the loading head pushes the top back and forth, further every cycle. The solver is the hotel's own.
import { buildModel, setBuilding, PRESET_BUILDINGS, ELEM_FIELDS, EF, properties, colSize, beamId, STORY_H, BEAM_B, BEAM_D, B, NCOL } from './model.js';
import { Frame } from './frame.js';
import { pullOut, columnBars, beamBars, writeSection, SECTION_FIELDS, DETAIL, NCF, NBF, NTIE } from './rebar.js';

export const CYCLES = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6, 7, 8].flatMap((d) => [d, d]);      // drift in percent, two rounds each
const SPEED = 0.05;       // head speed, m/s: slow enough that inertia plays no part
export const STUB = 2.4;

export class Bench {
  /** base: '1970' | 'modern' or a full set of building parameters; what: 'column' or 'joint' (the specimen that is made to fail). */
  constructor({ building = '1970', what = 'column' } = {}) {
    const params = typeof building === 'string' ? PRESET_BUILDINGS[building] : building; setBuilding(params); const hotel = buildModel(), props = properties(), S = ELEM_FIELDS.length;
    // an inner column of the lobby with the weight it carries in the hotel
    const c = B.jointAt?.[`${Math.floor(B.NX / 2)},1`] ?? 9, H = STORY_H[0], b = colSize(0), row = (e) => hotel.ed.slice(e * S, e * S + S), beam = B.beams.find((q) => !q.alongZ && (q.a === c || q.b === c));
    const nn = 6, ne = 5, pos = new Float64Array([0, 0, 0, 0, H, 0, -STUB, 0, 0, STUB, 0, 0, -STUB, H, 0, STUB, H, 0]);
    let mass = 0; { const f = new Frame(hotel); f.settle(0.0005); this.P = -f.el(c, 'N'); } mass = this.P / 9.81;
    const ed = new Float64Array(ne * S), ei = new Int32Array(ne * 6), joint = what === 'joint', col = row(c); col[EF.oi] = col[EF.oj] = 0.42 * BEAM_D; col[EF.L0] = H - 2 * col[EF.oi];
    // Specimens are not scattered: the middle of the range that hotel columns have.
    { const k = (0.4 * 0.8 * props.colRho * b * b * props.fy * b) / col[EF.Ms]; for (const n of ['Ms', 'Vc', 'Vt', 'P0', 'Pm']) col[EF[n]] *= k; const q = props.drift.ds / col[EF.ds]; for (const n of ['ds', 'dsi', 'daLo', 'daHi']) col[EF[n]] *= q; }
    if (joint) { col[EF.Vc] *= 2; col[EF.Vt] *= 2; }
    ed.set(col, 0); ei.set([0, 1, 1, 2, 1, 0], 0);
    [[2, 0], [0, 3], [4, 1], [1, 5]].forEach(([i, j], k) => {
      const o = row(beamId(1, beam.id)), e = k + 1, L0 = o[EF.L0], L = STUB - 0.4 * b, left = i !== 0 && i !== 1; o[EF.L0] = L; o[EF.oi] = left ? 0 : 0.4 * b; o[EF.oj] = left ? 0.4 * b : 0;
      for (const n of ['fz11', 'fz12', 'fz22', 'fy11', 'fy12', 'fy22']) o[EF[n]] *= L / L0; o[EF.kA] *= L0 / L; o[EF.z01] = o[EF.z02] = 0;
      const strong = joint ? 2.6 : 6;       // the part under test is the weakest one, as in a laboratory
       for (const n of ['capP1', 'capN1', 'capP2', 'capN2', 'capL']) o[EF[n]] *= strong; if (!joint) o[EF.kA] *= 1;
      ed.set(o, e * S); ei.set([i, j, 0, 1, 0, 0], e * 6);
    });
    const f = this.frame = new Frame({ nn, ne, nt: 0, pos, mass: new Float64Array([900, mass, 300, 300, 300, 300]), inertia: new Float64Array([900, 900, 200, 200, 200, 200]), fixed: new Int32Array([4, 3, 6, 6, 5, 5]), ed, ei, td: new Float64Array(0), ti: new Int32Array(0), props, details: { sections: 2, members: 5 } });
    f.x.setHeadStop(H * 0.72);
    // ---- reinforcement and fibre section ----
    this.b = b; this.H = H; this.props = props; this.what = what; this.h = BEAM_D; this.bw = BEAM_B; this.bars = columnBars(b, props.colRho, props.tieBar); this.modern = props.tieSpacing <= 0.16;
    const mem = f.x.memory.buffer, SS = f.x.sizes(3), DS = f.x.sizes(4), JS = f.x.sizes(5); if (SS !== SECTION_FIELDS.size) throw new Error(`section layout ${SS} ${SECTION_FIELDS.size}`);
    this.sec = writeSection(new Float64Array(mem, f.x.ptr(21), SS), { b, h: b, bars: this.bars, props, L: col[EF.L0], ax: this.P / (props.fc * b * b) });
    // beam bars from the bending strengths; in the 1970s the bottom ones reach only 15 cm into the joint
    const area = (M) => M / (0.88 * (BEAM_D - 0.08) * props.fy), k = joint ? 1.5 : 6, rb = hotel.ed.subarray(beamId(1, beam.id) * S, beamId(1, beam.id) * S + S); this.beamBars = beamBars(BEAM_B, BEAM_D, area(rb[EF.capP1]) * (joint ? 2.6 : 1.5), area(rb[EF.capN1]) * Math.min(k, 1.5), props.tieBar);
    this.beamSec = writeSection(new Float64Array(mem, f.x.ptr(21) + SS * 8, SS), { b: BEAM_B, h: BEAM_D, bars: this.beamBars, props, L: 4.8, ax: 0, flange: 1.6, pull: this.modern ? 0 : pullOut(props, this.beamBars.at(-1).d) });
    this.D = new Float64Array(mem, f.x.ptr(22), DS); this.DD = [0, 1, 2, 3, 4].map((i) => new Float64Array(mem, f.x.ptr(22) + i * DS * 8, DS)); this.J = new Float64Array(mem, f.x.ptr(24), nn * JS); this.JS = JS;
    // ---- joints: shear strength of the block, MPa x area x lever arm ----
    const rc = Math.sqrt(props.fc / 1e6) * 1e6, tied = Math.min(1, Math.max(0, (0.35 - props.tieSpacing) / 0.25)); this.vj = (this.modern ? (joint ? 1.05 : 1.15 + 0.35 * tied) : 0.75) * rc;
    const cap = (this.vj * b * Math.min(b, BEAM_B + b / 2) * 0.85 * BEAM_D) / (1 - (0.85 * BEAM_D) / H) * (joint ? 1 : 3);
    this.jointCap = cap; for (const n of [0, 1]) this.J.set([0, 0, 0, 0, cap, cap, 0, this.modern ? 0.016 : 0.009, 3e9, 1, this.modern ? 0.35 : 0.12, 0, 1, 0], n * JS);
    f.x.updateRot(); this.dt = 0.00025; this.time = 0; this.step = 0; this.dir = 1; this.turns = 0; this.events = {}; this.log = []; this.maxDrift = 0; this.done = false;
    f.AG.fill(0); f.x.params(25, 9.81); f.x.step(4000, this.dt); f.x.params(props.alpha, 9.81);
    f.x.activate(0, 0); if (joint) for (let e = 1; e < 5; e++) f.x.activate(e, 1); this.y0 = f.X[4];
  }
  get drift() { return this.frame.X[3] / (this.H - this.h); }
  get shortening() { return this.y0 - this.frame.X[4]; }
  /** Horizontal force the head needs, N. */
  get force() { return (this.frame.el(0, 'My1') + this.frame.el(0, 'My2')) / this.frame.el(0, 'len'); }
  end(s) { const o = DETAIL.end(s), D = this.D; return { phi: D[o], health: D[o + DETAIL.health], dil: D[o + DETAIL.dil], cell: (i) => D[o + DETAIL.cells + i * 2 + 1], bar: (i) => { const q = o + DETAIL.bars + i * 9; return { ep: D[q], sig: D[q + 1], emax: D[q + 2], bow: D[q + 3], D: D[q + 5], flag: D[q + 6], wmax: D[q + 7] }; } }; }
  get crack() { const o = DETAIL.end(2) + NTIE + 1, D = this.D; return { n: D[o], az: D[o + 1], tan: D[o + 2], at: D[o + 3], slip: D[o + 4], drop: D[o + 5], w: D[o + 6], second: D[o + 7] }; }
  ties() { const o = DETAIL.end(2); return this.D.subarray(o, o + this.D[o + NTIE]); }
  joint(n) { const o = n * this.JS, J = this.J; return { g: J[o + 1], dm: J[o + 6], left: J[o + 9], cap: J[o + 5], ax: J[o + 12], sink: J[o + 13], twist: Math.hypot(J[o], J[o + 1]) }; }
  /** Advances by `time` seconds of the test. Stops by itself after the last cycle. */
  advance(time) {
    const f = this.frame, n = Math.round(time / 0.004); f.AG.fill(0);
    for (let i = 0; i < n && !this.done; i++) {
      const target = (CYCLES[this.step] / 100) * (this.H - this.h) * this.dir, x = f.X[3]; if ((target - x) * this.dir <= 0) { this.dir = -this.dir; if (++this.turns % 2 === 0 && ++this.step >= CYCLES.length) { this.done = true; } }
      f.V[3] = SPEED * this.dir * (1 + 2 * Math.abs(f.X[3])); f.x.step(16, this.dt); this.time += 0.004; this.watch();
      if (this.shortening > 0.72 || (this.what === 'joint' && this.maxDrift > 0.0605)) this.done = true;
    }
    if (this.done) f.V[3] = 0;
  }
  note(name) { if (!(name in this.events)) { this.events[name] = +(this.maxDrift * 100).toFixed(2); this.log.push({ t: this.time, name, drift: this.drift, shortening: this.shortening }); } }
  watch() {
    this.maxDrift = Math.max(this.maxDrift, Math.abs(this.drift)); const F = SECTION_FIELDS, nb = this.bars.length, n = this.sec && NCF; let snapped = 0, buckled = 0, cover = 0, core = 0;
    for (let s = 0; s < 2; s++) { const e = this.end(s); for (let i = 0; i < nb; i++) { const q = e.bar(i); if (q.emax > 0.0006) this.note('fine horizontal cracks'); if (q.flag & 1) this.note('first bar yields'); if (q.flag & 2 && q.bow > 0.002) { buckled++; this.note('first bar bows out'); } if (q.flag & 4) snapped++; } for (let i = 0; i < 36; i++) { const r = Math.floor(i / 6), c = i % 6, edge = r === 0 || r === 5 || c === 0 || c === 5; if (e.cell(i) >= 1) { if (edge) cover++; else core++; } } }
    if (cover) this.note('cover flakes off'); if (core) this.note('core crumbles'); if (buckled >= nb) this.note('all bars bowed'); if (snapped) this.note('first bar snaps'); if (snapped >= 4) this.note('fourth bar snaps');
    const t = this.ties(); let open = 0; for (const v of t) if (v > 0.5) open++; if (open) this.note('first tie opens'); if (open > 2) this.note('three ties open');
    if (this.what === 'joint') for (const e of [1, 2, 3, 4]) { const o = DETAIL.end(e % 2 ? 1 : 0) + DETAIL.bars; for (let i = 0; i < this.beamBars.length; i++) if (this.DD[e][o + i * 9 + 6] & 8 && this.DD[e][o + i * 9 + 7] > 0.01) this.note('bottom beam bars pull out'); }
    const k = this.crack; if (k.drop > 0.03) this.note('all bars bowed'); if (k.n) this.note('diagonal crack'); if (Math.abs(k.slip) > 0.02) this.note('slides 2 cm along the crack'); if (this.shortening > 0.05) this.note('5 cm shorter'); if (this.shortening > 0.3) this.note('30 cm shorter');
    for (const j of [0, 1]) { const q = this.joint(j); if (q.twist > 0.001) this.note('joint cracks'); if (q.left < 0.8) this.note('joint corners break out'); if (q.left < 0.4) this.note('joint core breaks up'); }
    this.peak = Math.max(this.peak || 0, Math.abs(this.force)); if (Math.abs(this.force) < 0.5 * this.peak) this.weak = true; { let m = 0; for (let s = 0; s < 2; s++) { const e = this.end(s); for (let i = 0; i < nb; i++) m = Math.max(m, e.bar(i).emax); } this.emax = m; } this.counts = { snapped, buckled, cover, core, open };
  }
}
