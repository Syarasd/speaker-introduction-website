// One description of the building. Everything that needs to know its size or shape reads it from here:
// solver, damage, debris, facade, rooms, street and interface.
//
// The sliders give a small set of parameters. describe() turns them into a plan (a grid of cells of which
// some are built), member lists per floor, storey heights and member sizes. setBuilding() makes one
// description the current one; the exported names below are live and follow it.
export const G0 = 9.81, SLAB_T = 0.2, CONCRETE = 2400;
export const FINISH = 345;       // finishes, partitions, services, share of live load, kg/m2
export const FACADE = 850;       // glazing, spandrels, balconies along the outside, kg/m
const r5 = (v) => Math.round(v * 20) / 20, up5 = (v) => Math.ceil(v * 20 - 1e-6) / 20, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const PRESET_BUILDINGS = {
  1970: { base: '1970', shape: 'rect', floors: 18, bays: 7, bayWidth: 7.5, roomDepth: 7, corridor: 3, wing: 3, lobbyH: 5.5, guestH: 3.2, colPct: 100, beamPct: 100, fc: 26, rho: 1.1, ties: 300, lobby: 'open', core: false },
  modern: { base: 'modern', shape: 'rect', floors: 18, bays: 7, bayWidth: 7.5, roomDepth: 7, corridor: 3, wing: 3, lobbyH: 5.5, guestH: 3.2, colPct: 110, beamPct: 100, fc: 45, rho: 2.2, ties: 100, lobby: 'open', core: true },
};
export const LIMITS = { floors: [3, 40, 1], bays: [3, 12, 1], bayWidth: [5, 9, 0.1], roomDepth: [5, 9, 0.1], corridor: [2, 4, 0.1], wing: [1, 6, 1], lobbyH: [3.5, 7, 0.1], guestH: [2.8, 4, 0.1], colPct: [70, 130, 1], beamPct: [70, 130, 1], fc: [20, 60, 1], rho: [0.6, 3, 0.1], ties: [75, 350, 5] };

/** Turns slider values into a full description. */
export function describe(params) {
  const p = { ...PRESET_BUILDINGS[params.base || '1970'], ...params };
  for (const k in LIMITS) p[k] = clamp(+p[k], LIMITS[k][0], LIMITS[k][1]);
  const stories = p.floors, bw = p.bayWidth, rd = p.roomDepth, cw = p.corridor, band = [rd, cw, rd];

  // ---- plan: grid lines and which cells are built ----
  const wings = p.shape === 'U' ? 2 : p.shape === 'L' ? 1 : 0;
  const mid = wings ? Math.max(1, p.bays - 2 * wings) : p.bays;      // a wing takes the place of two bays of the main bar
  const sx = [...(wings ? band : []), ...Array(mid).fill(bw), ...(wings === 2 ? band : [])], sz = [...band, ...(wings ? Array(p.wing).fill(bw) : [])];
  const length = sx.reduce((a, b) => a + b, 0), x0 = 26.25 - length / 2;  // the street in front stays where it is
  const acc = (list, s) => list.reduce((a, d) => (a.push(a[a.length - 1] + d), a), [s]);
  const gx = acc(sx, x0), gz = acc(sz, 0), NX = gx.length, NZ = gz.length;
  const left = wings >= 1, right = wings === 2, R0 = NX - 1 - 3;           // first grid column of the right wing
  const inWing = (ix) => (left && ix < 3) || (right && ix >= R0);
  const cell = (ix, iz) => ix >= 0 && iz >= 0 && ix < NX - 1 && iz < NZ - 1 && (iz < 3 || inWing(ix));
  const wingCorridor = (ix) => (left && ix === 1) || (right && ix === R0 + 1);
  const kindOf = (ix, iz) => (iz === 1 && !(left && ix === 0) && !(right && ix === NX - 2)) || (wingCorridor(ix) && iz >= 1) ? 'corridor' : 'room';

  // ---- joints, beams and slab panels of one floor ----
  const jointAt = [], joints = [];
  for (let iz = 0; iz < NZ; iz++) { jointAt.push([]); for (let ix = 0; ix < NX; ix++) { const on = cell(ix, iz) || cell(ix - 1, iz) || cell(ix, iz - 1) || cell(ix - 1, iz - 1); jointAt[iz][ix] = on ? joints.push({ ix, iz, x: gx[ix], z: gz[iz] }) - 1 : -1; } }
  const beams = [], xBeamAt = {}, zBeamAt = {}, key = (ix, iz) => ix + ',' + iz;
  const addBeam = (alongZ, ix, iz) => {
    const cells = alongZ ? [[ix - 1, iz], [ix, iz]] : [[ix, iz - 1], [ix, iz]], on = cells.filter((c) => cell(...c)); if (!on.length) return;
    const b = { id: beams.length, alongZ, ix, iz, a: jointAt[iz][ix], b: alongZ ? jointAt[iz + 1][ix] : jointAt[iz][ix + 1], len: alongZ ? gz[iz + 1] - gz[iz] : gx[ix + 1] - gx[ix], edge: on.length === 1, cells: on };
    beams.push(b); (alongZ ? zBeamAt : xBeamAt)[key(ix, iz)] = b.id;
  };
  for (let iz = 0; iz < NZ; iz++) for (let ix = 0; ix < NX - 1; ix++) addBeam(false, ix, iz);
  for (let iz = 0; iz < NZ - 1; iz++) for (let ix = 0; ix < NX; ix++) addBeam(true, ix, iz);
  const panels = [], panelAt = {};
  for (let iz = 0; iz < NZ - 1; iz++) for (let ix = 0; ix < NX - 1; ix++) if (cell(ix, iz)) {
    panelAt[key(ix, iz)] = panels.length;
    panels.push({ ix, iz, w: gx[ix + 1] - gx[ix], d: gz[iz + 1] - gz[iz], kind: kindOf(ix, iz), wing: iz >= 3, j: [jointAt[iz][ix], jointAt[iz][ix + 1], jointAt[iz + 1][ix], jointAt[iz + 1][ix + 1]],
      edges: { x0: zBeamAt[key(ix, iz)], x1: zBeamAt[key(ix + 1, iz)], z0: xBeamAt[key(ix, iz)], z1: xBeamAt[key(ix, iz + 1)] } });
  }
  // Slabs span both ways. Load share of a panel on the beam along its side of length w (other side d):
  // trapezoid or triangle, expressed as an even width.
  const even = (w, d) => (d <= w ? (d / 2) * (1 - d / (2 * w)) : w / 4);
  const share = (w, d, kind, alongZ) => (alongZ ? (kind === 'room' ? 1.8 / even(7, 7.5) : 0.8 / even(3, 7.5)) : (kind === 'room' ? 1.9 / even(7.5, 7) : 1.1 / even(7.5, 3))) * even(w, d);
  for (const b of beams) b.trib = b.cells.reduce((s, c) => { const q = panels[panelAt[key(...c)]]; return s + share(b.alongZ ? q.d : q.w, b.alongZ ? q.w : q.d, q.kind, b.alongZ); }, 0);

  // ---- heights ----
  const storyH = Array.from({ length: stories }, (_, s) => (s === 0 ? p.lobbyH : s === 1 ? +(p.guestH + 1.3).toFixed(3) : p.guestH)), levelY = acc(storyH, 0), height = levelY[stories];

  // ---- automatic member sizes ----
  const span = Math.max(...sx, ...sz), beamD = Math.max(0.4, r5(r5(span / 9.5) * (p.beamPct / 100))), beamB = Math.max(0.3, r5(0.6 * beamD + 0.02));
  const load = joints.map((j, k) => { let m = 0; for (const q of panels) if (q.j.includes(k)) m += (q.w * q.d / 4) * (SLAB_T * CONCRETE + FINISH); for (const b of beams) if (b.a === k || b.b === k) m += (b.len / 2) * (beamB * (beamD - SLAB_T) * CONCRETE + (b.edge ? FACADE : 0)); return m * 1.12 * G0; });
  const worst = Math.max(...load) * stories, stress = (p.base === 'modern' ? 0.3 : 0.45) * p.fc * 1e6;
  const base = Math.max(0.4, up5(Math.max(0.4, Math.sqrt(worst / stress)) * (p.colPct / 100)));
  const taper = [[0.111, 1], [0.333, 0.941], [0.555, 0.882], [0.777, 0.765], [2, 0.706]];
  const colSizes = storyH.map((_, s) => Math.max(Math.min(0.4, base), r5(base * taper.find(([f]) => s / stories <= f - 1e-9 || f === 2)[1])));

  // ---- concrete core: lift and stair shaft in the middle bay (two shafts in long buildings) ----
  const first = left ? 3 : 0, cores = mid > 8 ? [first + Math.floor((mid - 1) / 4), first + Math.floor((mid * 3 - 1) / 4)] : [first + Math.floor((mid - 1) / 2)];
  const coreT = clamp(r5((0.3 * height) / 61.2), 0.2, 0.7);
  // How far the detailing is from the 1970s (0) towards modern practice (1), judged by the ties.
  const detailing = clamp((300 - p.ties) / 200, -0.25, 1.1);

  // ---- upright faces along beams: outside walls, party walls, corridor walls ----
  const party = [], corridorWalls = [];
  const across = (b) => { const k = (b.alongZ ? [[b.ix - 1, b.iz], [b.ix, b.iz]] : [[b.ix, b.iz - 1], [b.ix, b.iz]]).map((c) => (cell(...c) ? kindOf(...c) : null)); return k; };
  const roomFace = (c, side) => (c[1] >= 3 ? side >= 2 : side < 2 || inWing(c[0])); // does this outside face have rooms behind windows?
  for (const b of beams) {
    const [k1, k2] = across(b); if ((k1 === 'room' && k2 === 'corridor') || (k2 === 'room' && k1 === 'corridor')) corridorWalls.push(b);
    else if (k1 === 'room' && k2 === 'room') party.push({ b, gable: false });
    else if (b.edge && (k1 || k2) === 'room') { const c = b.cells[0], side = b.alongZ ? (k1 ? 3 : 2) : k1 ? 1 : 0; if (!roomFace(c, side)) party.push({ b, gable: true }); }
  }
  party.sort((m, n) => m.b.ix - n.b.ix || m.b.iz - n.b.iz || m.b.alongZ - n.b.alongZ);
  corridorWalls.sort((m, n) => m.alongZ - n.alongZ || m.iz - n.iz || m.ix - n.ix);
  const isCore = (b) => (b.alongZ ? b.iz !== 1 && b.iz < 3 && cores.some((c) => b.ix === c || b.ix === c + 1) : (b.iz === 1 || b.iz === 2) && cores.includes(b.ix));

  // ---- facade modules of one floor ----
  const faces = [];
  for (const b of beams) if (b.edge) {
    const c = b.cells[0], before = b.alongZ ? c[0] < b.ix : c[1] < b.iz, side = b.alongZ ? (before ? 3 : 2) : before ? 1 : 0, kind = kindOf(...c), rooms = roomFace(c, side) && kind === 'room';
    const core = side < 2 && c[1] < 3 && cores.includes(c[0]), parts = rooms || core ? (b.len < 5.8 ? 1 : 2) : 1;
    for (let h = 0; h < parts; h++) faces.push({ side, bay: b.alongZ ? b.iz : b.ix, half: h, u0: h / parts, u1: (h + 1) / parts, width: b.len / parts, span: b.len, a: b.a, b: b.b, cell: panelAt[key(...c)], face: core ? 'core' : rooms ? (side === 0 ? 'balcony' : 'window') : kind === 'corridor' ? 'corridor' : 'gable', at: b.alongZ ? b.ix : b.iz });
  }
  faces.sort((m, n) => m.side - n.side || m.at - n.at || m.bay - n.bay || m.half - n.half);

  const depth = gz[NZ - 1], area = panels.reduce((s, q) => s + q.w * q.d, 0), entranceX = (gx[cores[0]] + gx[cores[0] + 1]) / 2;
  const roomLevel = Math.max(stories > 2 ? 2 : 1, Math.floor(0.8 * stories));
  const roomFaces = faces.filter((m) => m.side === 0 && m.face === 'balcony'), roomFaceFor = roomFaces.find((m) => m.bay > cores[0]) || roomFaces[roomFaces.length - 1];
  return {
    params: p, base: p.base, stories, NX, NZ, gx, gz, x0, x1: gx[NX - 1], length, depth, height, area, perFloor: joints.length, joints, jointAt, beams, xBeamAt, zBeamAt, panels, panelAt, storyH, levelY,
    beamB, beamD, colSizes, cores, coreT, isCore, party, corridorWalls, faces, entranceX, coreW: gx[cores[0] + 1] - gx[cores[0]], detailing, roomLevel, roomFace: roomFaceFor, roomDepth: rd, corridor: cw, outline: outlineOf(panels, gx, gz), shape: p.shape,
  };
}
const outlineOf = (panels, gx, gz) => panels.map((q) => [gx[q.ix], gz[q.iz], gx[q.ix + 1], gz[q.iz + 1]]);
export const inFootprint = (b, x, z, m = 0) => b.outline.some(([a, c, d, e]) => x > a - m && x < d + m && z > c - m && z < e + m);

/** "15th" for storey labels. */
export const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][(n % 100 >> 3) ^ 1 && n % 10 < 4 ? n % 10 : 0]);

/** A random building that depends only on the seed. */
export function randomBuilding(seed) {
  let a = (seed * 2654435761) >>> 0; const r = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const base = r() < 0.55 ? '1970' : 'modern', pick = (k, lo, hi) => { const [mn, mx, st] = LIMITS[k], v = lo + (hi - lo) * r(); return +clamp(Math.round(v / st) * st, mn, mx).toFixed(2); }, m = base === 'modern', s = r();
  const floors = Math.round(3 + 37 * Math.pow(r(), 1.5));
  return { base, shape: s < 0.5 ? 'rect' : s < 0.78 ? 'L' : 'U', floors, bays: pick('bays', 3, 12), bayWidth: pick('bayWidth', 5.5, 8.8), roomDepth: pick('roomDepth', 5.2, 8.6), corridor: pick('corridor', 2, 3.6), wing: pick('wing', 1, 5), lobbyH: pick('lobbyH', 3.6, 6.8), guestH: pick('guestH', 2.9, 3.7),
    colPct: pick('colPct', m ? 95 : 88, m ? 125 : 110), beamPct: pick('beamPct', 90, 115), fc: pick('fc', m ? 35 : 20, m ? 60 : 34), rho: pick('rho', m ? 1.4 : 0.7, m ? 2.8 : 1.6), ties: pick('ties', m ? 75 : 220, m ? 140 : 350), lobby: r() < 0.65 ? 'open' : 'walled', core: m ? r() < 0.8 : r() < 0.15 };
}

// ---- the current building; these names are live and change together ----
export let B, STORIES, PER_FLOOR, NCOL, BEAMS_PER_FLOOR, NELEM, PANELS_PER_FLOOR, NPANEL, STORY_H, LEVEL_Y, BEAM_B, BEAM_D, NN;
const followers = [];
export function setBuilding(params) {
  B = params.perFloor ? params : describe(params); STORIES = B.stories; PER_FLOOR = B.perFloor; NCOL = STORIES * PER_FLOOR; BEAMS_PER_FLOOR = B.beams.length; NELEM = NCOL + STORIES * BEAMS_PER_FLOOR;
  PANELS_PER_FLOOR = B.panels.length; NPANEL = STORIES * PANELS_PER_FLOOR; STORY_H = B.storyH; LEVEL_Y = B.levelY; BEAM_B = B.beamB; BEAM_D = B.beamD; NN = (STORIES + 1) * PER_FLOOR;
  for (const f of followers) f(B); return B;
}
/** Runs now and again whenever the building changes. */
export function onBuilding(f) { followers.push(f); if (B) f(B); }
export const colSize = (s) => B.colSizes[Math.max(0, Math.min(STORIES - 1, s))];
export const beamId = (level, k) => NCOL + (level - 1) * BEAMS_PER_FLOOR + k;
export const elemStory = (e) => (e < NCOL ? Math.floor(e / PER_FLOOR) : Math.floor((e - NCOL) / BEAMS_PER_FLOOR) + 1); // column: storey index; beam: level
export const beamInfo = (e) => B.beams[(e - NCOL) % BEAMS_PER_FLOOR];
export const isXBeam = (e) => e >= NCOL && !beamInfo(e).alongZ;
export const panelLevel = (p) => Math.floor(p / PANELS_PER_FLOOR) + 1, panelInfo = (p) => B.panels[p % PANELS_PER_FLOOR];
export const panelNodes = (p) => { const l = panelLevel(p) * PER_FLOOR; return panelInfo(p).j.map((j) => l + j); };
/** Slab panel of a floor under a point in plan, or the nearest one. */
export const panelUnder = (level, x, z) => { let best = 0, bd = 1e9; B.panels.forEach((q, i) => { const dx = Math.max(B.gx[q.ix] - x, 0, x - B.gx[q.ix + 1]), dz = Math.max(B.gz[q.iz] - z, 0, z - B.gz[q.iz + 1]), d = dx + dz; if (d < bd - 1e-9) { bd = d; best = i; } }); return (level - 1) * PANELS_PER_FLOOR + best; };
setBuilding(PRESET_BUILDINGS[1970]);
