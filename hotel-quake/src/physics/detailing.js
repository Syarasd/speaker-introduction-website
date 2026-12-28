// Real reinforcement for the whole hotel: which bars and ties every column, beam and joint has, and when a member
// is worked out bar by bar. Until a member leaves the elastic range the plain hinge model describes it exactly.
import { B, STORIES, PER_FLOOR, NCOL, NELEM, STORY_H, BEAM_B, BEAM_D, EF, colSize, beamId, beamInfo } from './model.js';
import { columnBars, beamBars, writeSection, pullOut, SECTION_FIELDS, DETAIL, NTIE } from './rebar.js';
export const beamTies = (props) => Math.max(0.15, props.tieSpacing * 0.8);
export const DETAIL_SIZE = DETAIL.end(2) + NTIE + 13;

/** Sections are shared by all members built alike: one per storey for columns, one per level and span for beams. */
export function plan(model) {
  const S = model.ed.length / NELEM, list = [], keys = new Map(), of = new Int32Array(NELEM), { props } = model, area = (M) => M / (0.88 * (BEAM_D - 0.08) * props.fy);
  const add = (key, make) => { let i = keys.get(key); if (i === undefined) { i = list.length; list.push(make()); keys.set(key, i); } return i; };
  for (let e = 0; e < NCOL; e++) { const s = Math.floor(e / PER_FLOOR); of[e] = add(`c${s}`, () => { const b = colSize(s); return { column: true, b, h: b, bars: columnBars(b, props.colRho, props.tieBar), L: STORY_H[s] - BEAM_D, ax: Math.min(0.5, (0.32 * (STORIES - s)) / STORIES + 0.03) }; }); }
  for (let l = 1; l <= STORIES; l++) for (const q of B.beams) { const e = beamId(l, q.id), o = e * S; of[e] = add(`b${l},${q.len.toFixed(2)},${Math.round(model.ed[o + EF.capP1] / 2e4)},${Math.round(model.ed[o + EF.capN1] / 2e4)}`, () => { const bars = beamBars(BEAM_B, BEAM_D, area(model.ed[o + EF.capP1]), area(model.ed[o + EF.capN1]), props.tieBar); return { column: false, b: BEAM_B, h: BEAM_D, bars, L: q.len - colSize(Math.min(l, STORIES - 1)), ax: 0, flange: 1.6, pull: B.detailing > 0.5 ? 0 : pullOut(props, bars.at(-1).d) }; }); }
  return { list, of };
}

export class Detailing {
  constructor(frame, model, plan) {
    this.f = frame; this.plan = plan; const w = frame.x, mem = w.memory.buffer, SS = w.sizes(3), DS = (this.DS = w.sizes(4)), JS = (this.JS = w.sizes(5)), { props } = model; if (SS !== SECTION_FIELDS.size || DS !== DETAIL_SIZE) throw new Error(`detail layout ${SS}/${SECTION_FIELDS.size} ${DS}/${DETAIL_SIZE}`);
    plan.list.forEach((s, i) => { s.set = writeSection(new Float64Array(mem, w.ptr(21) + i * SS * 8, SS), { ...s, props }); });
    this.D = new Float64Array(mem, w.ptr(22), DS * NELEM); this.DX = new Int32Array(mem, w.ptr(23), NELEM); this.J = new Float64Array(mem, w.ptr(24), frame.nn * JS); this.props = props; this.modern = B.detailing > 0.5; w.details(3); this.count = 0;
    // Joint blocks. Beams on all four sides hold the concrete together; at an edge or a corner nothing does.
    const rc = Math.sqrt(props.fc / 1e6) * 1e6, q = B.detailing;
    for (let n = PER_FLOOR; n < frame.nn; n++) {
      const l = Math.floor(n / PER_FLOOR), c = n % PER_FLOOR, b = colSize(Math.min(l - 1, STORIES - 1)), around = B.beams.filter((k) => k.a === c || k.b === c).length, old = [0.5, 0.5, 0.5, 0.7, 0.95][around], now = [1.05, 1.05, 1.05, 1.35, 1.7][around], v = (old + (now - old) * q) * rc, H = STORY_H[Math.min(l, STORIES - 1)];
      const cap = (v * b * Math.min(b, BEAM_B + b / 2) * 0.85 * BEAM_D) / (1 - (0.85 * BEAM_D) / H); this.J.set([0, 0, 0, 0, cap, cap, 0, 0.009 + 0.007 * q, 3e9, 1, 0.12 + 0.23 * q, 0, 1, 0], n * JS);
    }
  }
  /** Switches members on that have left the elastic range. */
  watch(kindled) {
    const { f, DX } = this, E = f.E, S = f.ES, EN = f.EN, sagAt = this.modern ? 0.8 : 0.24;       // poorly anchored bottom bars let go long before they yield
    for (let e = 0; e < NELEM; e++) {
      if (DX[e] >= 0 || EN[e * 6 + 5]) continue; const o = e * S; let hot = false;
      for (let k = 0; k < 4 && !hot; k++) if (E[o + EF.pmx0 + k] > 1e-5 || E[o + EF.pmn0 + k] < -1e-5) hot = true;
      if (!hot && e < NCOL) { const m = 0.8 * E[o + EF.Mc]; hot = Math.hypot(E[o + EF.Mz1], E[o + EF.My1]) > m || Math.hypot(E[o + EF.Mz2], E[o + EF.My2]) > m || E[o + EF.sh] > 0 || E[o + EF.Vd] > 0.8 * E[o + EF.Vn]; }
      if (!hot && e >= NCOL) hot = E[o + EF.Mz1] < -sagAt * E[o + EF.capN1] || E[o + EF.Mz2] > sagAt * E[o + EF.capP2] || E[o + EF.Mz1] > 0.8 * E[o + EF.capP1] || E[o + EF.Mz2] < -0.8 * E[o + EF.capN2];
      if (hot) { this.activate(e); kindled?.(e); }
    }
  }
  activate(e) { if (this.DX[e] < 0) { this.f.x.activate(e, this.plan.of[e]); this.count++; } return this.DX[e]; }
  view(e) { const i = this.DX[e]; return i < 0 ? null : this.D.subarray(i * this.DS, (i + 1) * this.DS); }
  section(e) { return this.plan.list[this.plan.of[e]]; }
  joint(n) { const o = n * this.JS, J = this.J; return { gx: J[o], gz: J[o + 1], dm: J[o + 6], start: J[o + 7], left: J[o + 9], ax: J[o + 12], sink: J[o + 13] }; }
  /** 0 sound .. 1 shattered. */
  jointDamage(n) { const o = n * this.JS, J = this.J, t = Math.max(Math.hypot(J[o], J[o + 1]), 0.12 * J[o + 6]); return Math.min(1, Math.max(0, t - 0.0015) / (this.modern ? 0.052 : 0.036)); }
  /** What has given way in a member: bars broken at each end, crushed core, the diagonal crack. */
  health(e) {
    const D = this.view(e); if (!D) return null; const s = this.section(e), nb = s.bars.length, out = { broken: [0, 0], pulled: [0, 0], buckled: [0, 0], core: [0, 0], cover: [0, 0], nb };
    for (let k = 0; k < 2; k++) { const o = DETAIL.end(k); for (let i = 0; i < nb; i++) { const g = D[o + DETAIL.bars + i * 9 + 6]; if (g & 4) out.broken[k]++; if (g & 2) out.buckled[k]++; if (g & 8) out.pulled[k]++; } for (let i = 0; i < 36; i++) { const r = Math.floor(i / 6), c = i % 6, d = D[o + DETAIL.cells + i * 2 + 1]; if (d >= 1) { if (r === 0 || r === 5 || c === 0 || c === 5) out.cover[k]++; else out.core[k]++; } } }
    const c = DETAIL.end(2) + NTIE + 1; out.crack = D[c] > 0.5; out.slip = D[c + 4]; out.drop = D[c + 5]; out.rub = D[c + 8]; return out;
  }
  /** Where a column gave way, for the report. */
  place(e) {
    const f = this.f, h = this.health(e), a = f.EN[e * 6], b = f.EN[e * 6 + 1], j = Math.max(a >= PER_FLOOR ? this.joint(a).sink : 0, this.joint(b).sink); if (j > 0.05 && (!h || h.drop < j)) return 'joint'; if (h?.crack && h.drop > 0.02) return 'diagonal'; if (h && (h.core[0] + h.core[1] > 0 || h.broken[0] + h.broken[1] > 0 || h.buckled[0] + h.buckled[1] > 1)) return 'end'; return h?.crack ? 'diagonal' : f.el(e, 'el') > 0.05 ? 'end' : 'middle';
  }
}
