// Members, strengths, stiffnesses and masses of the current building (SI units). Everything is derived from
// dimensions and material strengths; the building itself is described in building.js.
import { B, STORIES, PER_FLOOR, NCOL, NELEM, NPANEL, PANELS_PER_FLOOR, STORY_H, LEVEL_Y, BEAM_B, BEAM_D, NN, SLAB_T, G0, CONCRETE, FINISH, FACADE, colSize, beamId, panelNodes } from './building.js';
import { rng } from './rng.js';
export * from './building.js';

// Two sets of detailing. Tie spacing decides where between (or slightly beyond) them a building falls;
// the steel grade, wall type and damping come with the preset it started from.
export const ERAS = {
  1970: {
    label: '1970s concrete', alpha: 0.21, fy: 330e6, tieBar: 0.0095, tieLegs: 2,
    colEI: 0.55, beamEI: 0.35, flange: 2.6,
    // beam moment strength (hogging, sagging) from bottom to top floor for a 0.5 x 0.8 m beam, N m
    beamHog: [820e3, 470e3], beamSag: [430e3, 260e3],
    beamHinge: { tcap: 0.022, tult: 0.07, res: 0.06, hard: 0.05, lam: 8 }, beamFrac: 0.22,
    // clay-block partitions, plastered
    wallE: 2.6e9, wallT: 0.15, wallTau: 0.34e6, gableT: 0.2,
  },
  modern: {
    label: 'Modern code', alpha: 0.27, fy: 480e6, tieBar: 0.0125, tieLegs: 4.889,
    colEI: 0.5, beamEI: 0.3, flange: 2.6,
    beamHog: [1250e3, 780e3], beamSag: [850e3, 520e3],
    beamHinge: { tcap: 0.045, tult: 0.13, res: 0.15, hard: 0.08, lam: 26 }, beamFrac: 0.32,
    // light steel-stud partitions
    wallE: 0.35e9, wallT: 0.12, wallTau: 0.06e6, gableT: 0.12,
  },
};
const LOOSE = { hinge: { tcap: 0.012, tult: 0.035, res: 0.1, hard: 0.05, lam: 6 }, drift: { ds: 0.01, daLo: 0.02, daHi: 0.03, rs: 0.12, ec: 0.03, rN: 0.2 }, tieArea: 1.42e-4 };
const TIGHT = { hinge: { tcap: 0.034, tult: 0.1, res: 0.2, hard: 0.08, lam: 22 }, drift: { ds: 0.03, daLo: 0.06, daHi: 0.08, rs: 0.3, ec: 0.06, rN: 0.3 }, tieArea: 6.0e-4 };
/** Material and detailing properties of the current building. */
export function properties() {
  const era = ERAS[B.base], q = B.detailing, mix = (a, b) => (q === 0 ? a : q === 1 ? b : a + (b - a) * q), blend = (a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, Math.max(0.3 * a[k], mix(a[k], b[k]))]));
  return { ...era, fc: B.params.fc * 1e6, colRho: B.params.rho / 100, tieSpacing: B.params.ties / 1000, tieArea: Math.max(1.0e-4, mix(LOOSE.tieArea, TIGHT.tieArea)), core: B.params.core, coreT: B.params.core ? B.coreT : 0, colHinge: blend(LOOSE.hinge, TIGHT.hinge), drift: blend(LOOSE.drift, TIGHT.drift), shearCut: mix(1, 0.7) };
}

// Names of the doubles in the C structs, in order.
export const ELEM_FIELDS = ['L0', 'oi', 'oj', 'kA', 'kT', 'fz11', 'fz12', 'fz22', 'fy11', 'fy12', 'fy22', 'z01', 'z02',
  'Ms', 'h', 'Pm', 'P0', 'Nt', 'capP1', 'capN1', 'capP2', 'capN2', 'capL', 'tcap', 'tult', 'res', 'hard', 'tfrac', 'lam',
  'Vc', 'Vs', 'ds', 'daLo', 'daHi', 'rs', 'ec', 'rN', 'bB', 'bA', 'Vt',
  'kz11', 'kz12', 'kz22', 'ky11', 'ky12', 'ky22', 'up', 'pz1', 'pz2', 'py1', 'py2', 'gz', 'gy', 'hf0', 'hf1', 'hf2', 'hf3',
  'pmx0', 'pmx1', 'pmx2', 'pmx3', 'pmn0', 'pmn1', 'pmn2', 'pmn3', 'Eh1', 'Eh2', 'Mz1', 'Mz2', 'My1', 'My2', 'N', 'Tq',
  'th0', 'th1', 'th2', 'th3', 'len', 'tw', 'dmax', 'dsi', 'sh', 'el', 'fs', 'fn', 'f1', 'f2', 'Vn', 'Vd', 'Ep', 'Mc', 'drift', 'spare'];
export const TRUSS_FIELDS = ['L0', 'k', 'Fc', 'Ft', 'ey', 'eu', 'res', 'beta', 'up', 'N', 'smax', 'f', 'Ep', 'len', 'cum', 'spare'];
export const EF = Object.fromEntries(ELEM_FIELDS.map((n, i) => [n, i]));
export const TF = Object.fromEntries(TRUSS_FIELDS.map((n, i) => [n, i]));

const DAMP_BEND = 0.0042, DAMP_AXIAL = 0.0009, DAMP_TRUSS = 0.0007;


/** Real columns are not identical: strength scatters by about 10 %, drift capacity by about 15 %. */
const scatter = (() => { const r = rng(1970), c = (s) => Math.exp(s * Math.max(-2, Math.min(2, r.normal()))); return Array.from({ length: 6000 }, () => [c(0.1), c(0.15)]); })();

export function buildModel() {
  const era = properties();
  const E = 4700e6 * Math.sqrt(era.fc / 1e6), Gm = E / 2.4, nn = NN;
  const pos = new Float64Array(nn * 3), mass = new Float64Array(nn), inertia = new Float64Array(nn), fixed = new Int32Array(nn);
  for (let l = 0; l <= STORIES; l++) B.joints.forEach((j, k) => { const n = l * PER_FLOOR + k; pos[n * 3] = j.x; pos[n * 3 + 1] = LEVEL_Y[l]; pos[n * 3 + 2] = j.z; fixed[n] = l === 0 ? 1 : 0; });

  // ---- masses, kept per part so that a part can later take its own mass with it ----
  const elemMass = new Float64Array(NELEM), panelMass = new Float64Array(NPANEL), panelSlabMass = new Float64Array(NPANEL);
  const coreCell = (q) => era.core && !q.wing && q.iz !== 1 && B.cores.includes(q.ix);
  for (let s = 0; s < STORIES; s++) for (let c = 0; c < PER_FLOOR; c++) elemMass[s * PER_FLOOR + c] = colSize(s) ** 2 * STORY_H[s] * CONCRETE;
  for (let l = 1; l <= STORIES; l++) {
    for (const b of B.beams) elemMass[beamId(l, b.id)] = BEAM_B * (BEAM_D - SLAB_T) * b.len * CONCRETE + (b.edge ? FACADE * b.len : 0);
    B.panels.forEach((q, i) => {
      const A = q.w * q.d, p = (l - 1) * PANELS_PER_FLOOR + i;
      panelSlabMass[p] = A * SLAB_T * CONCRETE;
      panelMass[p] = panelSlabMass[p] + A * FINISH + (coreCell(q) ? 2 * q.d * era.coreT * 2.8 * CONCRETE * 0.5 : 0);
    });
  }

  // ---- members ----
  const S = ELEM_FIELDS.length;
  const ed = new Float64Array(NELEM * S), ei = new Int32Array(NELEM * 6);
  const flex = (o, key, L, EI, GAs) => {
    const s = 1 / (GAs * L);
    o[EF[key + '11']] = L / (3 * EI) + s; o[EF[key + '22']] = L / (3 * EI) + s; o[EF[key + '12']] = -L / (6 * EI) + s;
  };
  // Core wall lengths tied to a column line: [across, along]
  const tied = B.joints.map((j, k) => era.core ? [Math.max(0, ...B.beams.filter((b) => b.alongZ && B.isCore(b) && (b.a === k || b.b === k)).map((b) => b.len)), Math.max(0, ...B.beams.filter((b) => !b.alongZ && B.isCore(b) && (b.a === k || b.b === k)).map((b) => b.len))] : [0, 0]);
  for (let s = 0; s < STORIES; s++) for (let c = 0; c < PER_FLOOR; c++) {
    const id = s * PER_FLOOR + c, o = ed.subarray(id * S, id * S + S);
    const b = colSize(s), A = b * b, I = (b ** 4) / 12, As = era.colRho * A;
    ei.set([id, id + PER_FLOOR, 1, 2, 1, 0], id * 6);
    const oi = s === 0 ? 0 : 0.3125 * BEAM_D, oj = 0.5625 * BEAM_D;     // joint zones: half a beam depth, partly rigid
    const L = STORY_H[s] - oi - oj;
    const [wt, wl] = tied[c], tw = era.coreT || 0;
    const chord = tw * (wt / 6 + (wl * 0.65) / 6), wallA = tw * (wt / 2 + (wl * 0.65) / 2);
    o[EF.L0] = L; o[EF.oi] = oi; o[EF.oj] = oj;
    o[EF.kA] = (E * (A + 0.45 * chord)) / L;
    o[EF.kT] = (0.15 * Gm * 0.141 * b ** 4) / L;
    flex(o, 'fz', L, era.colEI * E * I, 0.4 * Gm * A); flex(o, 'fy', L, era.colEI * E * I, 0.4 * Gm * A);
    o[EF.Ms] = 0.8 * 0.4 * As * era.fy * b; o[EF.h] = b;
    const P0 = 0.85 * era.fc * (A - As) + era.fy * As;
    o[EF.P0] = P0 + 0.85 * era.fc * 0.7 * wallA; o[EF.Pm] = o[EF.P0];
    o[EF.Nt] = As * era.fy + 0.007 * wallA * era.fy;
    const ratio = Math.max(2, Math.min(4, L / 2 / (0.9 * b))), rt = 0.5 * Math.sqrt(era.fc / 1e6) * 1e6;
    o[EF.Vc] = (rt / ratio) * 0.8 * A * era.shearCut; o[EF.Vs] = rt * A;
    o[EF.Vt] = (era.tieArea * era.fy * 0.8 * b) / era.tieSpacing;
    const H = era.colHinge, Dr = era.drift;
    o[EF.tcap] = H.tcap; o[EF.tult] = H.tult; o[EF.res] = H.res; o[EF.hard] = H.hard; o[EF.lam] = H.lam; o[EF.tfrac] = 1;
    const [ks, kd] = scatter[id % scatter.length];
    for (const n of ['Ms', 'Vc', 'Vt', 'P0', 'Pm']) o[EF[n]] *= ks;
    o[EF.ds] = Dr.ds * kd; o[EF.dsi] = Dr.ds * kd; o[EF.daLo] = Dr.daLo * kd; o[EF.daHi] = Dr.daHi * kd; o[EF.rs] = Dr.rs; o[EF.ec] = Dr.ec; o[EF.rN] = Dr.rN;
    o[EF.bB] = DAMP_BEND; o[EF.bA] = DAMP_AXIAL;
  }
  // Beam strength follows the section and, towards the bottom, the height that has to be held against sway.
  const sect = (BEAM_B * BEAM_D ** 2) / (0.5 * 0.8 ** 2), tall = Math.min(1.8, STORIES / 18);
  const lerp = (p, l) => { const top = p[1], bottom = top + (p[0] - top) * tall; return sect * (bottom + ((top - bottom) * (l - 1)) / Math.max(1, STORIES - 1)); };
  for (let l = 1; l <= STORIES; l++) for (const bm of B.beams) {
    const id = beamId(l, bm.id), o = ed.subarray(id * S, id * S + S), span = bm.len, trib = bm.trib;
    ei.set([l * PER_FLOOR + bm.a, l * PER_FLOOR + bm.b, bm.alongZ ? 2 : 0, 1, 0, 0], id * 6);
    const off = 0.4 * colSize(Math.min(l, STORIES - 1));
    const L = span - 2 * off;
    // T-section: web with part of the slab acting as a flange
    const bf = 0.62 * era.flange;
    const A1 = BEAM_B * (BEAM_D - SLAB_T), A2 = bf * SLAB_T, y1 = (BEAM_D - SLAB_T) / 2, y2 = BEAM_D - SLAB_T / 2;
    const yc = (A1 * y1 + A2 * y2) / (A1 + A2);
    const I = (BEAM_B * (BEAM_D - SLAB_T) ** 3) / 12 + A1 * (yc - y1) ** 2 + (bf * SLAB_T ** 3) / 12 + A2 * (yc - y2) ** 2;
    o[EF.L0] = L; o[EF.oi] = off; o[EF.oj] = off;
    o[EF.kA] = (0.6 * E * (A1 + A2)) / L; o[EF.kT] = (0.15 * Gm * 0.02) / L;
    flex(o, 'fz', L, era.beamEI * E * I, 0.4 * Gm * BEAM_B * BEAM_D);
    flex(o, 'fy', L, era.beamEI * E * 0.12, 0.4 * Gm * A2);
    // Gravity on the span gives hogging moments at both ends before anything moves; the beam is made to carry them.
    const w = (SLAB_T * CONCRETE + FINISH) * trib * G0 + BEAM_B * (BEAM_D - SLAB_T) * CONCRETE * G0, M0 = (w * L * L) / 12;
    const need = 1.7 * M0, hog = Math.max(need, lerp(era.beamHog, l)), sag = Math.max(0.55 * need, lerp(era.beamSag, l));
    o[EF.capP1] = hog; o[EF.capN1] = sag; o[EF.capP2] = sag; o[EF.capN2] = hog; o[EF.capL] = 1.4 * hog;
    o[EF.h] = BEAM_D; o[EF.P0] = 0.6 * era.fc * (A1 + 0.5 * A2); o[EF.Pm] = o[EF.P0];
    o[EF.Nt] = 0.012 * BEAM_B * BEAM_D * era.fy + 0.003 * A2 * era.fy;
    const H = era.beamHinge;
    o[EF.tcap] = H.tcap; o[EF.tult] = H.tult; o[EF.res] = H.res; o[EF.hard] = H.hard; o[EF.lam] = H.lam; o[EF.tfrac] = era.beamFrac;
    o[EF.ds] = 1; o[EF.dsi] = 1; o[EF.daLo] = 2; o[EF.daHi] = 2; o[EF.rs] = 1; o[EF.ec] = 0.06; o[EF.rN] = 0.3;
    o[EF.bB] = DAMP_BEND; o[EF.bA] = DAMP_AXIAL * 0.6;
    o[EF.z01] = -(o[EF.fz11] * M0 - o[EF.fz12] * M0); o[EF.z02] = -(o[EF.fz12] * M0 - o[EF.fz22] * M0);
  }

  // ---- slab diaphragms, partition walls, core walls ----
  const trusses = [], walls = [];
  const addPair = (n00, n10, n01, n11, props, type) => { trusses.push([n00, n11, type, props], [n10, n01, type, props]); };
  const dist = (a, b) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
  for (let p = 0; p < NPANEL; p++) {
    const { w: a, d: b } = B.panels[p % PANELS_PER_FLOOR], dg = Math.hypot(a, b);
    const k = (0.5 * Gm * SLAB_T * dg * dg) / (2 * a * b);
    const vn = (0.17 * Math.sqrt(era.fc / 1e6) * 1e6 + 0.003 * era.fy) * SLAB_T;
    const f = (vn * dg) / 2;
    addPair(...panelNodes(p), { k, Fc: f, Ft: f, ey: 0.006, eu: 0.03, res: 0.1 }, 0);
  }
  const slabTrusses = trusses.length;
  const place = (s, b) => ({ dir: b.alongZ ? 'z' : 'x', story: s, ix: b.ix, iz: b.iz, len: b.len, beam: b.id, nodes: [s * PER_FLOOR + b.a, s * PER_FLOOR + b.b, (s + 1) * PER_FLOOR + b.a, (s + 1) * PER_FLOOR + b.b], truss: trusses.length });
  const addWall = (s, b, thick) => {
    // Equivalent compression strut (Mainstone): width 0.175 (lambda h)^-0.4 times the diagonal.
    const len = b.len, at = place(s, b), [n00, n10, n01, n11] = at.nodes;
    const h = STORY_H[s] - BEAM_D, dg = Math.hypot(len - 0.7, h), full = dist(n00, n11);
    const Ic = colSize(s) ** 4 / 12, sin2 = Math.sin(2 * Math.atan2(h, len));
    const lam = Math.pow((era.wallE * thick * sin2) / (4 * E * Ic * h), 0.25);
    const width = 0.175 * Math.pow(lam * STORY_H[s], -0.4) * dg;
    const cos = len / full, sc = (len / full) * (STORY_H[s] / full);
    const k = (era.wallE * width * thick) / full;
    const Fc = (era.wallTau * thick * len) / cos;
    // Strut strain at 0.3 % story drift is where it cracks; at 1 % little is left.
    const dcr = 0.003 * sc, dend = 0.0095 * sc;
    const kk = Math.max(k, Fc / (dcr * full));
    walls.push({ kind: 'partition', thick, ...at });
    addPair(n00, n10, n01, n11, { k: Math.min(kk, k * 1.6), Fc: Math.min(Fc, k * 1.6 * dcr * full), Ft: 0, ey: dcr, eu: dend, res: 0.12, mass: 0 }, 1);
  };
  const walled = B.params.lobby === 'walled';
  for (let s = 0; s < STORIES; s++) {
    for (const { b, gable } of B.party) {
      const shaft = B.isCore(b); if (era.core && shaft) continue;
      // Guest floors have a wall on every frame line, plus one between frames (shared by both sides).
      // An open lobby has none but the lift shaft; a walled one is divided like the floor above it.
      const few = gable || b.ix % 3 === 0 ? era.gableT : 0;
      const t = s === 0 ? (shaft ? era.wallT : walled ? few : 0) : s === 1 ? few : gable ? era.gableT + era.wallT * 0.5 : era.wallT * 2;
      if (t) addWall(s, b, t);
    }
    for (const b of B.corridorWalls) {
      const shaft = B.isCore(b); if (era.core && shaft) continue;
      const few = (b.alongZ ? b.iz : b.ix) % 2 ? era.wallT : 0;
      const t = s === 0 ? (shaft ? era.wallT * 0.7 : walled ? few : 0) : s === 1 ? few : era.wallT;
      if (t) addWall(s, b, t);
    }
    if (era.core) {
      const core = B.beams.filter((b) => B.isCore(b)).sort((m, n) => n.alongZ - m.alongZ || (m.alongZ ? m.ix - n.ix || m.iz - n.iz : m.iz - n.iz || m.ix - n.ix));
      for (const b of core) {
        const factor = b.alongZ ? 1 : 0.65, at = place(s, b), [n00, n10, n01, n11] = at.nodes, len = b.len;
        const full = dist(n00, n11), cos = len / full, sc = cos * (STORY_H[s] / full), Aw = len * era.coreT * factor;
        const kLat = (0.4 * Gm * Aw) / STORY_H[s];
        const Vw = (0.17 * Math.sqrt(era.fc / 1e6) * 1e6 + 0.0035 * era.fy) * Aw;
        walls.push({ kind: 'core', thick: era.coreT, ...at });
        addPair(n00, n10, n01, n11, { k: kLat / (2 * cos * cos), Fc: Vw / (2 * cos), Ft: Vw / (2 * cos), ey: 0.013 * sc, eu: 0.04 * sc, res: 0.25 }, 2);
      }
    }
  }
  const TS = TRUSS_FIELDS.length, td = new Float64Array(trusses.length * TS), ti = new Int32Array(trusses.length * 4);
  trusses.forEach(([a, b, type, q], i) => {
    ti.set([a, b, type, 0], i * 4);
    const o = td.subarray(i * TS, i * TS + TS), L = dist(a, b);
    o[TF.L0] = L; o[TF.len] = L; o[TF.k] = q.k; o[TF.Fc] = q.Fc; o[TF.Ft] = q.Ft; o[TF.ey] = q.ey; o[TF.eu] = q.eu; o[TF.res] = q.res;
    o[TF.beta] = type === 2 ? DAMP_TRUSS * 0.6 : DAMP_TRUSS; o[TF.f] = 1;
  });

  // ---- nodal masses, gravity load per column, camber ----
  const addMass = (n, m) => { mass[n] += m; };
  for (let e = 0; e < NELEM; e++) { addMass(ei[e * 6], elemMass[e] / 2); addMass(ei[e * 6 + 1], elemMass[e] / 2); }
  for (let p = 0; p < NPANEL; p++) for (const n of panelNodes(p)) addMass(n, panelMass[p] / 4);
  for (let n = 0; n < nn; n++) inertia[n] = Math.max(2e4, mass[n] * 1.0);
  const colLoad = new Float64Array(NCOL);
  for (let c = 0; c < PER_FLOOR; c++) {
    let P = 0;
    for (let s = STORIES - 1; s >= 0; s--) {
      P += mass[(s + 1) * PER_FLOOR + c] * G0;
      colLoad[s * PER_FLOOR + c] = P;
      const o = (s * PER_FLOOR + c) * S;
      ed[o + EF.up] = P / ed[o + EF.kA];   // floors were cast level, so shortening is built in
      ed[o + EF.N] = -P;
    }
  }
  for (let e = 0; e < NELEM; e++) {
    const o = e * S;
    ed[o + EF.len] = ed[o + EF.L0]; ed[o + EF.fs] = 1; ed[o + EF.fn] = 1; ed[o + EF.f1] = 1; ed[o + EF.f2] = 1;
    if (e >= NCOL) { const [a, b, c] = [EF.fz11, EF.fz12, EF.fz22]; const det = ed[o + a] * ed[o + c] - ed[o + b] ** 2;
      const z1 = -ed[o + EF.z01], z2 = -ed[o + EF.z02];
      ed[o + EF.Mz1] = (ed[o + c] * z1 - ed[o + b] * z2) / det; ed[o + EF.Mz2] = (-ed[o + b] * z1 + ed[o + a] * z2) / det; }
  }
  let weight = 0;
  for (let n = 0; n < nn; n++) weight += mass[n] * G0;
  return { era: B.base, building: B, props: era, nn, ne: NELEM, nt: trusses.length, pos, mass, inertia, fixed, ed, ei, td, ti, slabTrusses, walls,
    elemMass, panelMass, panelSlabMass, colLoad, weight, E };
}
