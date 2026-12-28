// The hotel: geometry, sections, strengths, stiffnesses and masses for both design eras.
// Everything is derived from dimensions and material strengths (SI units).
import { rng } from './rng.js';
export const NX = 8, NZ = 4, STORIES = 18;
export const GX = Array.from({ length: NX }, (_, i) => i * 7.5);      // 52.5 m
export const GZ = [0, 7, 10, 17];                                     // room, corridor, room
export const STORY_H = [5.5, 4.5, ...Array(16).fill(3.2)];
export const LEVEL_Y = STORY_H.reduce((a, h) => (a.push(a[a.length - 1] + h), a), [0]); // 61.2 m
export const PER_FLOOR = NX * NZ;
export const nodeId = (level, ix, iz) => level * PER_FLOOR + iz * NX + ix;
export const colId = (story, ix, iz) => story * PER_FLOOR + iz * NX + ix;
export const NCOL = STORIES * PER_FLOOR;
export const BEAMS_PER_FLOOR = NZ * (NX - 1) + NX * (NZ - 1);          // 28 + 24
export const xBeamId = (level, ix, iz) => NCOL + (level - 1) * BEAMS_PER_FLOOR + iz * (NX - 1) + ix;
export const zBeamId = (level, ix, iz) => NCOL + (level - 1) * BEAMS_PER_FLOOR + NZ * (NX - 1) + iz * NX + ix;
export const NELEM = NCOL + STORIES * BEAMS_PER_FLOOR;                 // 1512
export const PANELS_PER_FLOOR = (NX - 1) * (NZ - 1);                   // 21
export const panelId = (level, ix, iz) => (level - 1) * PANELS_PER_FLOOR + iz * (NX - 1) + ix;
export const NPANEL = STORIES * PANELS_PER_FLOOR;
export const BEAM_B = 0.5, BEAM_D = 0.8, SLAB_T = 0.2;
export const colSize = (s) => (s < 2 ? 0.85 : s < 6 ? 0.8 : s < 10 ? 0.75 : s < 14 ? 0.65 : 0.6);
export const G0 = 9.81;
const CONCRETE = 2400;

export const ERAS = {
  1970: {
    label: '1970s concrete', alpha: 0.21,
    fc: 26e6, fy: 330e6,
    colRho: 0.011, tieArea: 1.42e-4, tieSpacing: 0.3,
    colEI: 0.55, beamEI: 0.35, flange: 2.6,
    // beam moment strength (hogging, sagging) from bottom to top floor, N m
    beamHog: [820e3, 470e3], beamSag: [430e3, 260e3],
    colHinge: { tcap: 0.012, tult: 0.035, res: 0.1, hard: 0.05, lam: 6 },
    beamHinge: { tcap: 0.022, tult: 0.07, res: 0.06, hard: 0.05, lam: 8 },
    beamFrac: 0.22,
    drift: { ds: 0.01, daLo: 0.02, daHi: 0.03, rs: 0.12, ec: 0.03, rN: 0.2 },
    // clay-block partitions, plastered
    wallE: 2.6e9, wallT: 0.15, wallTau: 0.34e6, gableT: 0.2,
    core: false,
  },
  modern: {
    label: 'Modern code', alpha: 0.27,
    fc: 45e6, fy: 480e6,
    colRho: 0.022, tieArea: 6.0e-4, tieSpacing: 0.1,
    colEI: 0.5, beamEI: 0.3, flange: 2.6,
    beamHog: [1250e3, 780e3], beamSag: [850e3, 520e3],
    colHinge: { tcap: 0.034, tult: 0.1, res: 0.2, hard: 0.08, lam: 22 },
    beamHinge: { tcap: 0.045, tult: 0.13, res: 0.15, hard: 0.08, lam: 26 },
    beamFrac: 0.32,
    drift: { ds: 0.03, daLo: 0.06, daHi: 0.08, rs: 0.3, ec: 0.06, rN: 0.3 },
    // light steel-stud partitions
    wallE: 0.35e9, wallT: 0.12, wallTau: 0.06e6, gableT: 0.12,
    core: true, coreT: 0.3,
  },
};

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
const scatter = (() => { const r = rng(1970), c = (s) => Math.exp(s * Math.max(-2, Math.min(2, r.normal()))); return Array.from({ length: NCOL }, () => [c(0.1), c(0.15)]); })();

export function buildModel(eraKey = '1970') {
  const era = ERAS[eraKey];
  const E = 4700e6 * Math.sqrt(era.fc / 1e6), Gm = E / 2.4;
  const nn = (STORIES + 1) * PER_FLOOR;
  const pos = new Float64Array(nn * 3), mass = new Float64Array(nn), inertia = new Float64Array(nn), fixed = new Int32Array(nn);
  for (let l = 0; l <= STORIES; l++) for (let iz = 0; iz < NZ; iz++) for (let ix = 0; ix < NX; ix++) {
    const n = nodeId(l, ix, iz);
    pos[n * 3] = GX[ix]; pos[n * 3 + 1] = LEVEL_Y[l]; pos[n * 3 + 2] = GZ[iz];
    fixed[n] = l === 0 ? 1 : 0;
  }

  // ---- masses, kept per part so that a part can later take its own mass with it ----
  const elemMass = new Float64Array(NELEM), panelMass = new Float64Array(NPANEL), panelSlabMass = new Float64Array(NPANEL);
  const FINISH = 345;       // finishes, partitions, services, share of live load, kg/m2
  const FACADE = 850;       // glazing, spandrels, balconies along the outside, kg/m
  const wallMassPerPanel = (ix, iz) => (era.core && ix === 3 && iz !== 1 ? 2 * 7 * era.coreT * 2.8 * CONCRETE * 0.5 : 0);
  for (let s = 0; s < STORIES; s++) for (let c = 0; c < PER_FLOOR; c++) elemMass[s * PER_FLOOR + c] = colSize(s) ** 2 * STORY_H[s] * CONCRETE;
  for (let l = 1; l <= STORIES; l++) {
    for (let iz = 0; iz < NZ; iz++) for (let ix = 0; ix < NX - 1; ix++)
      elemMass[xBeamId(l, ix, iz)] = BEAM_B * (BEAM_D - SLAB_T) * 7.5 * CONCRETE + (iz === 0 || iz === NZ - 1 ? FACADE * 7.5 : 0);
    for (let iz = 0; iz < NZ - 1; iz++) for (let ix = 0; ix < NX; ix++) {
      const L = GZ[iz + 1] - GZ[iz];
      elemMass[zBeamId(l, ix, iz)] = BEAM_B * (BEAM_D - SLAB_T) * L * CONCRETE + (ix === 0 || ix === NX - 1 ? FACADE * L : 0);
    }
    for (let iz = 0; iz < NZ - 1; iz++) for (let ix = 0; ix < NX - 1; ix++) {
      const A = 7.5 * (GZ[iz + 1] - GZ[iz]), p = panelId(l, ix, iz);
      panelSlabMass[p] = A * SLAB_T * CONCRETE;
      panelMass[p] = panelSlabMass[p] + A * FINISH + wallMassPerPanel(ix, iz);
    }
  }

  // ---- members ----
  const S = ELEM_FIELDS.length;
  const ed = new Float64Array(NELEM * S), ei = new Int32Array(NELEM * 6);
  const flex = (o, key, L, EI, GAs) => {
    const s = 1 / (GAs * L);
    o[EF[key + '11']] = L / (3 * EI) + s; o[EF[key + '22']] = L / (3 * EI) + s; o[EF[key + '12']] = -L / (6 * EI) + s;
  };
  const wallAt = (ix, iz) => { // wall lengths tied to this column line: [transverse, longitudinal]
    if (!era.core || (ix !== 3 && ix !== 4)) return [0, 0];
    return [7, iz === 1 || iz === 2 ? 7.5 : 0];
  };
  for (let s = 0; s < STORIES; s++) for (let iz = 0; iz < NZ; iz++) for (let ix = 0; ix < NX; ix++) {
    const id = colId(s, ix, iz), o = ed.subarray(id * S, id * S + S);
    const b = colSize(s), A = b * b, I = (b ** 4) / 12, As = era.colRho * A;
    ei.set([nodeId(s, ix, iz), nodeId(s + 1, ix, iz), 1, 2, 1, 0], id * 6);
    const oi = s === 0 ? 0 : 0.25, oj = 0.45;     // joint zones: half a beam depth, partly rigid
    const L = STORY_H[s] - oi - oj;
    const [wt, wl] = wallAt(ix, iz);
    const tw = era.coreT || 0;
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
    o[EF.Vc] = (rt / ratio) * 0.8 * A * (era.core ? 0.7 : 1); o[EF.Vs] = rt * A;
    o[EF.Vt] = (era.tieArea * era.fy * 0.8 * b) / era.tieSpacing;
    const H = era.colHinge, Dr = era.drift;
    o[EF.tcap] = H.tcap; o[EF.tult] = H.tult; o[EF.res] = H.res; o[EF.hard] = H.hard; o[EF.lam] = H.lam; o[EF.tfrac] = 1;
    const [ks, kd] = scatter[id];
    for (const n of ['Ms', 'Vc', 'Vt', 'P0', 'Pm']) o[EF[n]] *= ks;
    o[EF.ds] = Dr.ds * kd; o[EF.dsi] = Dr.ds * kd; o[EF.daLo] = Dr.daLo * kd; o[EF.daHi] = Dr.daHi * kd; o[EF.rs] = Dr.rs; o[EF.ec] = Dr.ec; o[EF.rN] = Dr.rN;
    o[EF.bB] = DAMP_BEND; o[EF.bA] = DAMP_AXIAL;
  }
  const lerp = (p, l) => p[0] + ((p[1] - p[0]) * (l - 1)) / (STORIES - 1);
  const beam = (id, l, ni, nj, axis, span, trib) => {
    const o = ed.subarray(id * S, id * S + S);
    ei.set([ni, nj, axis, 1, 0, 0], id * 6);
    const off = 0.4 * colSize(Math.min(l, STORIES - 1));
    const L = span - 2 * off;
    // T-section: web 0.5 x 0.8 with part of the slab acting as a flange
    const edge = trib < 4.1, bf = edge ? 0.62 * era.flange : era.flange;
    const A1 = BEAM_B * (BEAM_D - SLAB_T), A2 = bf * SLAB_T, y1 = (BEAM_D - SLAB_T) / 2, y2 = BEAM_D - SLAB_T / 2;
    const yc = (A1 * y1 + A2 * y2) / (A1 + A2);
    const I = (BEAM_B * (BEAM_D - SLAB_T) ** 3) / 12 + A1 * (yc - y1) ** 2 + (bf * SLAB_T ** 3) / 12 + A2 * (yc - y2) ** 2;
    o[EF.L0] = L; o[EF.oi] = off; o[EF.oj] = off;
    o[EF.kA] = (0.6 * E * (A1 + A2)) / L; o[EF.kT] = (0.15 * Gm * 0.02) / L;
    flex(o, 'fz', L, era.beamEI * E * I, 0.4 * Gm * BEAM_B * BEAM_D);
    flex(o, 'fy', L, era.beamEI * E * 0.12, 0.4 * Gm * A2);
    const hog = lerp(era.beamHog, l), sag = lerp(era.beamSag, l);
    o[EF.capP1] = hog; o[EF.capN1] = sag; o[EF.capP2] = sag; o[EF.capN2] = hog; o[EF.capL] = 1.4 * hog;
    o[EF.h] = BEAM_D; o[EF.P0] = 0.6 * era.fc * (A1 + 0.5 * A2); o[EF.Pm] = o[EF.P0];
    o[EF.Nt] = 0.012 * BEAM_B * BEAM_D * era.fy + 0.003 * A2 * era.fy;
    const H = era.beamHinge;
    o[EF.tcap] = H.tcap; o[EF.tult] = H.tult; o[EF.res] = H.res; o[EF.hard] = H.hard; o[EF.lam] = H.lam; o[EF.tfrac] = era.beamFrac;
    o[EF.ds] = 1; o[EF.dsi] = 1; o[EF.daLo] = 2; o[EF.daHi] = 2; o[EF.rs] = 1; o[EF.ec] = 0.06; o[EF.rN] = 0.3;
    o[EF.bB] = DAMP_BEND; o[EF.bA] = DAMP_AXIAL * 0.6;
    // Gravity on the span gives hogging moments at both ends before anything moves.
    const w = (SLAB_T * CONCRETE + FINISH) * trib * G0 + BEAM_B * (BEAM_D - SLAB_T) * CONCRETE * G0;
    const M0 = (w * L * L) / 12;
    o[EF.z01] = -(o[EF.fz11] * M0 - o[EF.fz12] * M0); o[EF.z02] = -(o[EF.fz12] * M0 - o[EF.fz22] * M0);
  };
  for (let l = 1; l <= STORIES; l++) {
    // Long bays in both directions; the slab spans to all four edge beams, half each way.
    for (let iz = 0; iz < NZ; iz++) for (let ix = 0; ix < NX - 1; ix++)
      beam(xBeamId(l, ix, iz), l, nodeId(l, ix, iz), nodeId(l, ix + 1, iz), 0, 7.5, iz === 0 || iz === 3 ? 1.9 : 3.0);
    for (let iz = 0; iz < NZ - 1; iz++) for (let ix = 0; ix < NX; ix++)
      beam(zBeamId(l, ix, iz), l, nodeId(l, ix, iz), nodeId(l, ix, iz + 1), 2, GZ[iz + 1] - GZ[iz], (ix === 0 || ix === NX - 1 ? 1 : 2) * (iz === 1 ? 0.8 : 1.8));
  }

  // ---- slab diaphragms, partition walls, core walls ----
  const trusses = [], walls = [];
  const addPair = (n00, n10, n01, n11, props, type) => { trusses.push([n00, n11, type, props], [n10, n01, type, props]); };
  const dist = (a, b) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
  for (let l = 1; l <= STORIES; l++) for (let iz = 0; iz < NZ - 1; iz++) for (let ix = 0; ix < NX - 1; ix++) {
    const a = 7.5, b = GZ[iz + 1] - GZ[iz], dg = Math.hypot(a, b);
    const k = (0.5 * Gm * SLAB_T * dg * dg) / (2 * a * b);
    const vn = (0.17 * Math.sqrt(era.fc / 1e6) * 1e6 + 0.003 * era.fy) * SLAB_T;
    const f = (vn * dg) / 2;
    addPair(nodeId(l, ix, iz), nodeId(l, ix + 1, iz), nodeId(l, ix, iz + 1), nodeId(l, ix + 1, iz + 1),
      { k, Fc: f, Ft: f, ey: 0.006, eu: 0.03, res: 0.1 }, 0);
  }
  const slabTrusses = trusses.length;
  const addWall = (s, n00, n10, n01, n11, len, thick, kind, dir, ix, iz) => {
    // Equivalent compression strut (Mainstone): width 0.175 (lambda h)^-0.4 times the diagonal.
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
    walls.push({ kind: 'partition', dir, story: s, ix, iz, truss: trusses.length });
    addPair(n00, n10, n01, n11, { k: Math.min(kk, k * 1.6), Fc: Math.min(Fc, k * 1.6 * dcr * full), Ft: 0, ey: dcr, eu: dend, res: 0.12, mass: 0 }, 1);
  };
  const vertical = (s, dir, ix, iz) => dir === 'z'
    ? [nodeId(s, ix, iz), nodeId(s, ix, iz + 1), nodeId(s + 1, ix, iz), nodeId(s + 1, ix, iz + 1), GZ[iz + 1] - GZ[iz]]
    : [nodeId(s, ix, iz), nodeId(s, ix + 1, iz), nodeId(s + 1, ix, iz), nodeId(s + 1, ix + 1, iz), 7.5];
  const isCore = (dir, ix, iz) => (dir === 'z' ? (ix === 3 || ix === 4) && iz !== 1 : ix === 3 && (iz === 1 || iz === 2));
  for (let s = 0; s < STORIES; s++) {
    for (let ix = 0; ix < NX; ix++) for (const iz of [0, 2]) {
      if (era.core && isCore('z', ix, iz)) continue;
      const gable = ix === 0 || ix === NX - 1;
      // Guest floors have a wall on every frame line, plus one between frames (shared by both sides).
      const t = s === 0 ? (isCore('z', ix, iz) ? era.wallT : 0) : s === 1 ? (gable || ix % 3 === 0 ? era.gableT : 0) : gable ? era.gableT + era.wallT * 0.5 : era.wallT * 2;
      if (t) addWall(s, ...vertical(s, 'z', ix, iz), t, 'partition', 'z', ix, iz);
    }
    for (const iz of [1, 2]) for (let ix = 0; ix < NX - 1; ix++) {
      if (era.core && isCore('x', ix, iz)) continue;
      const t = s === 0 ? (isCore('x', ix, iz) ? era.wallT * 0.7 : 0) : s === 1 ? (ix % 2 ? era.wallT : 0) : era.wallT;
      if (t) addWall(s, ...vertical(s, 'x', ix, iz), t, 'partition', 'x', ix, iz);
    }
    if (era.core) {
      const add = (dir, ix, iz, factor) => {
        const [n00, n10, n01, n11, len] = vertical(s, dir, ix, iz);
        const full = dist(n00, n11), cos = len / full, sc = cos * (STORY_H[s] / full), Aw = len * era.coreT * factor;
        const kLat = (0.4 * Gm * Aw) / STORY_H[s];
        const Vw = (0.17 * Math.sqrt(era.fc / 1e6) * 1e6 + 0.0035 * era.fy) * Aw;
        walls.push({ kind: 'core', dir, story: s, ix, iz, truss: trusses.length });
        addPair(n00, n10, n01, n11, { k: kLat / (2 * cos * cos), Fc: Vw / (2 * cos), Ft: Vw / (2 * cos), ey: 0.013 * sc, eu: 0.04 * sc, res: 0.25 }, 2);
      };
      for (const ix of [3, 4]) for (const iz of [0, 2]) add('z', ix, iz, 1);
      for (const iz of [1, 2]) add('x', 3, iz, 0.65);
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
  for (let l = 1; l <= STORIES; l++) for (let iz = 0; iz < NZ - 1; iz++) for (let ix = 0; ix < NX - 1; ix++) {
    const q = panelMass[panelId(l, ix, iz)] / 4;
    for (const n of [nodeId(l, ix, iz), nodeId(l, ix + 1, iz), nodeId(l, ix, iz + 1), nodeId(l, ix + 1, iz + 1)]) addMass(n, q);
  }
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
  return { era: eraKey, props: era, nn, ne: NELEM, nt: trusses.length, pos, mass, inertia, fixed, ed, ei, td, ti, slabTrusses, walls,
    elemMass, panelMass, panelSlabMass, colLoad, weight, E };
}
