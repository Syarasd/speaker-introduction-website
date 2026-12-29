// The hotel as drawn: every visible part rides on the solver's node positions and rotations.
import * as THREE from 'three';
import { buildModel, B, STORIES, NCOL, NELEM, NPANEL, STORY_H, SLAB_T, BEAM_B, BEAM_D, PER_FLOOR, PANELS_PER_FLOOR, colSize, panelInfo, panelLevel } from '../physics/model.js';
import { columnPose, beamPose, panelPose, makePose, elemStory, isXBeam, beamHalf, panelNodes, rotAdd } from '../physics/pose.js';
import { MODULES } from '../physics/facade.js';
import { ROOM } from '../physics/furniture.js';
import { Kit, SURF as S } from './kit.js';
import { surfaceMaterial, TEX, shared } from './materials.js';
import { Members } from './members.js';
import { Floors } from './pieces.js';
import { STAIR } from '../physics/stairs.js';
import { shortList, leanMesh } from './lean.js';

const LOOK = {
  1970: { wall: '#cfc8b8', trim: '#b9b1a0', accent: '#b07a3c', panel: '#8d8a80', frame: '#6d6a63', rail: '#d3cdbf', core: '#c4bba8', gable: '#cbc3b1', solid: true },
  modern: { wall: '#d9dbd8', trim: '#a9aeae', accent: '#5b6a6d', panel: '#7b8586', frame: '#3b4143', rail: '#8a9496', core: '#9a7f63', gable: '#cfd1cd', solid: false },
};

function roomModule(L, variant, W, h) {
  const k = new Kit(), g = new Kit(), dh = Math.min(2.42, h - BEAM_D + 0.02);
  const wz = 0.02;
  // lintel over the window, hiding the edge beam; solid panel beside the sliding door
  k.at(0.06, dh, wz - 0.12, W - 0.12, h - dh, 0.26, L.wall, S.PLASTER, { shade: { ny: 0.6 } });
  k.at(0.06, 0, wz - 0.1, 0.8, dh, 0.16, L.accent, S.PLASTER);
  // sliding door frame
  const x0 = 0.86, x1 = W - 0.08, f = 0.06;
  k.at(x0, 0, wz - 0.06, f, dh, 0.1, L.frame, S.METAL); k.at(x1 - f, 0, wz - 0.06, f, dh, 0.1, L.frame, S.METAL); k.at((x0 + x1) / 2 - 0.04, 0, wz - 0.05, 0.08, dh, 0.1, L.frame, S.METAL);
  k.at(x0, 0, wz - 0.06, x1 - x0, 0.07, 0.1, L.frame, S.METAL); k.at(x0, dh - 0.07, wz - 0.06, x1 - x0, 0.07, 0.1, L.frame, S.METAL);
  g.quad([x0 + f, 0.07, wz], [x1 - f, 0.07, wz], [x1 - f, dh - 0.06, wz], [x0 + f, dh - 0.06, wz], '#ffffff', 5);
  // party fins between balconies and the balcony itself
  k.at(-0.075, -0.2, 0.05, 0.15, h, 1.28, L.wall, S.PLASTER, { shade: { ny: 0.55 } });
  k.at(0.0, -0.2, 0.1, W, 0.2, 1.36, L.trim, S.CONCRETE, { shade: { ny: 0.62 } });
  if (L.solid) {
    k.at(0.0, 0, 1.36, W, 0.62, 0.1, variant === 1 ? L.accent : L.rail, S.PLASTER); k.bar([0.02, 0.98, 1.41], [W - 0.02, 0.98, 1.41], 0.026, L.frame); for (let i = 0; i <= 4; i++) k.bar([0.1 + i * (W - 0.2) / 4, 0.62, 1.41], [0.1 + i * (W - 0.2) / 4, 0.98, 1.41], 0.014, L.frame, S.METAL, 4);
    if (variant !== 2) { k.at(0.16, 0.05, 0.16, 0.62, 0.52, 0.28, '#c9c6bb', S.PAINT); k.at(0.2, 0.09, 0.445, 0.46, 0.44, 0.01, '#5a5a56', S.DARK); }
  } else {
    k.bar([0.02, 1.05, 1.41], [W - 0.02, 1.05, 1.41], 0.024, L.rail); for (let i = 0; i <= 2; i++) k.at(0.06 + i * (W - 0.17) / 2, 0, 1.38, 0.045, 1.05, 0.05, L.rail, S.METAL); k.at(0.02, 0.04, 1.39, W - 0.04, 0.05, 0.03, L.rail, S.METAL);
    g.quad([0.1, 0.1, 1.405], [W - 0.1, 0.1, 1.405], [W - 0.1, 1.0, 1.405], [0.1, 1.0, 1.405], '#cfdcd8', 5);
  }
  if (variant === 0 && W > 3.2) { // chair and small table
    k.at(2.5, 0.38, 0.75, 0.42, 0.04, 0.42, '#6d5a43', S.WOOD); k.at(2.5, 0.42, 0.75, 0.42, 0.42, 0.04, '#6d5a43', S.WOOD); for (const [a, b] of [[2.52, 0.77], [2.88, 0.77], [2.52, 1.13], [2.88, 1.13]]) k.bar([a, 0, b], [a, 0.4, b], 0.014, '#4d4a44', S.METAL, 4);
    k.cyl(1.9, 0.5, 0.85, 0.26, 0.53, 0.26, '#77736a', S.PAINT, 10); k.bar([1.9, 0, 0.85], [1.9, 0.5, 0.85], 0.022, '#4d4a44', S.METAL, 5);
  }
  // curtains just inside the glass, drawn to different degrees
  const cur = [['#d8cfbd', 0.55, 0.45], ['#c9bfa9', 1.2, 0.35], ['#a8927a', 0.4, 0.9]][variant], pleat = (a, w) => { const n = Math.max(3, Math.round(w / 0.11)); for (let i = 0; i < n; i++) k.at(a + (i * w) / n, 0.04, -0.3 - (i % 2) * 0.035, w / n - 0.012, dh - 0.09, 0.03, cur[0], S.FABRIC, { shade: { pz: i % 2 ? 0.8 : 1 } }); };
  pleat(x0 + 0.02, cur[1]); pleat(x1 - cur[2] - 0.02, cur[2]);
  return [k, g];
}
function windowModule(L, W, h) {
  const k = new Kit(), g = new Kit(), x0 = (0.8 / 3.75) * W, x1 = (2.95 / 3.75) * W, y0 = 0.85, y1 = Math.min(2.35, h - BEAM_D - 0.05), z = 0.16;
  k.at(0, 0, z - 0.14, x0, h, 0.14, L.wall, S.PLASTER); k.at(x1, 0, z - 0.14, W - x1, h, 0.14, L.wall, S.PLASTER); k.at(x0, 0, z - 0.14, x1 - x0, y0, 0.14, L.wall, S.PLASTER); k.at(x0, y1, z - 0.14, x1 - x0, h - y1, 0.14, L.wall, S.PLASTER);
  k.at(x0 - 0.06, y0 - 0.06, z - 0.06, x1 - x0 + 0.12, 0.06, 0.16, L.trim, S.CONCRETE);
  for (const [a, b, c, d] of [[x0, y0, 0.05, y1 - y0], [x1 - 0.05, y0, 0.05, y1 - y0], [(x0 + x1) / 2 - 0.03, y0, 0.06, y1 - y0], [x0, y0, x1 - x0, 0.05], [x0, y1 - 0.05, x1 - x0, 0.05]]) k.at(a, b, z - 0.12, c, d, 0.06, L.frame, S.METAL);
  k.at(0, h - 0.22, z - 0.1, W, 0.2, 0.14, L.trim, S.CONCRETE);
  g.quad([x0, y0, z - 0.09], [x1, y0, z - 0.09], [x1, y1, z - 0.09], [x0, y1, z - 0.09], '#ffffff', 5);
  for (let i = 0; i < 8; i++) k.at(x0 - 0.05 + i * 0.09, y0 - 0.1, z - 0.32 - (i % 2) * 0.03, 0.08, y1 - y0 + 0.15, 0.03, '#d2c9b8', S.FABRIC);
  k.at(x1 + 0.12, 0.35, z, 0.6, 0.5, 0.28, '#c2bfb4', S.PAINT);
  return [k, g];
}
function hallModule(L, W, h) { // second floor: restaurant and meeting rooms behind ribbon windows
  const k = new Kit(), g = new Kit(), z = 0.16, y1 = h - 1.15, n = Math.max(2, Math.round(W / 1.25)), q = W / n;
  k.at(0, 0, z - 0.16, W, 0.7, 0.2, L.panel, S.CONCRETE); k.at(0, y1, z - 0.16, W, h - y1, 0.24, L.wall, S.PLASTER); k.at(0, y1 - 0.05, z - 0.1, W, 0.08, 0.4, L.trim, S.CONCRETE);
  for (let i = 0; i <= n; i++) k.at(i * q - (i === n ? 0.06 : i ? 0.03 : 0), 0.7, z - 0.1, 0.06, y1 - 0.7, 0.14, L.frame, S.METAL); k.at(0, 0.7, z - 0.1, W, 0.06, 0.12, L.frame, S.METAL); k.at(0, y1 - 0.75, z - 0.1, W, 0.05, 0.12, L.frame, S.METAL);
  g.quad([0, 0.74, z - 0.03], [W, 0.74, z - 0.03], [W, y1, z - 0.03], [0, y1, z - 0.03], '#ffffff', 5); return [k, g];
}
function lobbyModule(L, W, h) {
  const k = new Kit(), g = new Kit(), z = 0.1, y1 = h - 1;
  k.at(0, y1, z - 0.14, W, 1.0, 0.36, L.trim, S.CONCRETE, { shade: { ny: 0.6 } }); k.at(0, 0, z - 0.1, W, 0.18, 0.2, '#6f6c66', S.STONE);
  for (let i = 0; i <= 2; i++) k.at(i * W / 2 - (i === 2 ? 0.07 : i ? 0.035 : 0), 0.18, z - 0.08, 0.07, y1 - 0.18, 0.14, L.frame, S.METAL); k.at(0, y1 * 0.61, z - 0.08, W, 0.07, 0.12, L.frame, S.METAL);
  g.quad([0, 0.18, z - 0.02], [W, 0.18, z - 0.02], [W, y1, z - 0.02], [0, y1, z - 0.02], '#ffffff', 5); return [k, g];
}
function coreModule(L, W, h, entrance) {
  const k = new Kit(), g = new Kit(), z = 0.18, y1 = h - 1.3;
  if (entrance) { // entrance: portal and sliding doors, standing open
    k.at(0, y1, z - 0.2, W, 1.3, 0.5, L.core, S.CONCRETE); k.at(0, 0, z - 0.2, 0.5, y1, 0.45, '#5c4a38', S.WOOD); k.at(W - 0.5, 0, z - 0.2, 0.5, y1, 0.45, '#5c4a38', S.WOOD);
    for (const a of [0.5, 0.5 + (W - 1) * 0.255, 0.5 + (W - 1) * 0.727, W - 0.57]) k.at(a, 0, z - 0.05, 0.06, y1, 0.08, L.frame, S.METAL); k.at(0.5, Math.min(2.6, y1 - 0.3), z - 0.05, W - 1, 0.07, 0.08, L.frame, S.METAL);
    return [k, g];
  }
  k.at(0, 0, z - 0.18, W, h, 0.2, L.core, S.CONCRETE);
  for (let i = 0; i < 5; i++) k.at(0.064 * W + i * 0.2 * W, 0, z + 0.02, 0.064 * W, h, 0.2, L.core, S.CONCRETE, { shade: { px: 0.8, nx: 0.8 } });
  return [k, g];
}
function gableModule(L, w, h, mid) {
  const k = new Kit(), g = new Kit(), z = 0.2;
  if (mid) { const x0 = 0.75, x1 = w - 0.75, y0 = h > 4 ? 0.4 : 0.7, y1 = h > 4 ? h - 1.4 : 2.35; k.at(0, 0, z - 0.16, x0, h, 0.16, L.gable, S.PLASTER); k.at(x1, 0, z - 0.16, w - x1, h, 0.16, L.gable, S.PLASTER); k.at(x0, 0, z - 0.16, x1 - x0, y0, 0.16, L.gable, S.PLASTER); k.at(x0, y1, z - 0.16, x1 - x0, h - y1, 0.16, L.gable, S.PLASTER);
    for (const a of [x0, (x0 + x1) / 2 - 0.03, x1 - 0.06]) k.at(a, y0, z - 0.12, 0.06, y1 - y0, 0.08, L.frame, S.METAL); g.quad([x0, y0, z - 0.08], [x1, y0, z - 0.08], [x1, y1, z - 0.08], [x0, y1, z - 0.08], '#ffffff', 5);
  } else { k.at(0, 0, z - 0.16, w, h, 0.16, L.gable, S.PLASTER); k.at(w / 2 - 0.02, 0, z, 0.04, h, 0.012, L.trim, S.DARK); }
  k.at(0, h - 0.2, z - 0.02, w, 0.18, 0.05, L.trim, S.CONCRETE); return [k, g];
}
/** Plain furniture seen through the windows: bed, headboard, dresser, lamp. x along, z inward (negative). */
function roomInside(w) {
  const k = new Kit(), e = w - 3.75;
  k.at(0.15, 0.08, -3.7, 2.0, 0.42, 1.6, '#d9d4ca', S.FABRIC); k.at(0.1, 0.35, -3.72, 0.55, 0.22, 1.64, '#efece4', S.FABRIC); k.at(1.3, 0.34, -3.73, 0.8, 0.2, 1.66, '#7a4f3b', S.FABRIC); k.at(0.02, 0.1, -3.9, 0.07, 1.05, 2.0, '#6b4c33', S.WOOD);
  k.at(3.2 + e, 0, -3.5, 0.45, 0.7, 1.4, '#7a5a3d', S.WOOD); k.at(3.45 + e, 0.75, -3.35, 0.06, 0.6, 1.05, '#141516', S.GLOSS); k.at(0.15, 0, -4.35, 0.4, 0.5, 0.4, '#6b4c33', S.WOOD); k.cyl(0.35, 0.66, -4.15, 0.15, 0.92, 0.1, '#e9d6ac', S.GLOW, 8); k.cyl(0.35, 0.5, -4.15, 0.05, 0.66, 0.02, '#8a7a5c', S.METAL, 6);
  return k.geometry();
}
/** Parapet segment on top of the roof edge. */
const parapetGeo = (L, w) => { const k = new Kit(); k.at(0, 0, 0.02, w, 1.05, 0.18, L.wall, S.PLASTER); k.at(0, 1.05, -0.02, w, 0.07, 0.26, L.trim, S.CONCRETE); return k.geometry(); };

const UNIT = (() => { const k = new Kit(); k.box(0, 0, 0, 1, 1, 1, '#ffffff', S.CONCRETE); return k; })();
const unitGeo = (color, surf) => { const k = new Kit(); k.box(0, 0, 0, 1, 1, 1, color, surf); return k.geometry(); };
/** Rough break: a clump of bent bars and broken concrete at the end of a column stub (y up from the break). */
export function breakGeo(seed, r = 0.34) {
  const k = new Kit(); let s = seed * 99.7; const rnd = () => ((s = Math.sin(s) * 43758.5453), (s -= Math.floor(s)), s);
  for (let i = 0; i < 9; i++) { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * r, w = 0.12 + rnd() * 0.2; k.push(Math.cos(a) * d, w * 0.2, Math.sin(a) * d, rnd() * 3, rnd(), rnd()); k.box(0, 0, 0, w * 1.3, w, w * 1.1, '#a9a59b', S.STONE); k.pop(); }
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.28, x = Math.cos(a) * r * 0.92, z = Math.sin(a) * r * 0.92, q = 0.25 + rnd() * 0.35, o = 0.12 + rnd() * 0.3; const p1 = [x, -0.1, z], p2 = [x * (1 + o * 0.6), q * 0.55, z * (1 + o * 0.6)], p3 = [x * (1 + o * 1.6) + (rnd() - 0.5) * 0.2, q, z * (1 + o * 1.6) + (rnd() - 0.5) * 0.2]; k.bar(p1, p2, 0.014, '#5e4433', S.METAL, 4); k.bar(p2, p3, 0.014, '#5e4433', S.METAL, 4); }
  return k.geometry();
}

/** What is left of a partition wall that has dropped out: a line of broken blocks, 1 m long, scaled to the wall. */
function heapGeo() { const k = new Kit(); let s = 5.3; const r = () => ((s = Math.sin(s * 91.7) * 43758.5453), (s -= Math.floor(s)), s); for (let i = 0; i < 30; i++) { const w = 0.012 + r() * 0.026, z = (r() + r() - 1) * 0.62, h = 0.05 + r() * 0.13; k.push(r() - 0.5, h * 0.5 + Math.max(0, 0.2 - Math.abs(z)) * r() * 0.8, z, r() * 3, (r() - 0.5) * 0.9, (r() - 0.5) * 0.6); k.box(0, 0, 0, w * 1.3, h, 0.1 + r() * 0.2, r() < 0.5 ? '#a5775c' : '#c9c2b4', r() < 0.5 ? S.STONE : S.PLASTER); k.pop(); } return k.geometry(); }

class Parts { // an instanced part with optional damage attribute
  constructor(group, geo, mat, count, { damage = false, shadow = true, receive = true, matrixFrom = null } = {}) {
    if (damage) { this.dmg = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4); this.dmg.setUsage(THREE.DynamicDrawUsage); geo = geo.clone(); geo.setAttribute('aDmg', this.dmg); }
    const long = (geo.index ? geo.index.count : geo.attributes.position.count) / 3; let list = null; if (long > 40) { if (!damage) geo = geo.clone(); list = shortList(geo, shadow ? 0.93 : 0.8, shadow ? 70 : 34); }
    this.mesh = new THREE.InstancedMesh(geo, mat, count); if (list) this.lean = leanMesh(this.mesh, list); this.mesh.frustumCulled = false; this.mesh.castShadow = shadow; this.mesh.receiveShadow = receive; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (matrixFrom) this.mesh.instanceMatrix = matrixFrom.mesh.instanceMatrix;
    this.a = this.mesh.instanceMatrix.array; group.add(this.mesh);
  }
  hide(i) { this.a.fill(0, i * 16, i * 16 + 16); }
  /** columns of the matrix: ex*sx, ey*sy, ez*sz, p */
  set(i, ex, sx, ey, sy, ez, sz, x, y, z) { const a = this.a, o = i * 16; a[o] = ex[0] * sx; a[o + 1] = ex[1] * sx; a[o + 2] = ex[2] * sx; a[o + 3] = 0; a[o + 4] = ey[0] * sy; a[o + 5] = ey[1] * sy; a[o + 6] = ey[2] * sy; a[o + 7] = 0; a[o + 8] = ez[0] * sz; a[o + 9] = ez[1] * sz; a[o + 10] = ez[2] * sz; a[o + 11] = 0; a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1; }
  /** Compact mode: only the instances really present are drawn. */
  begin() { this.used = 0; } next() { return this.used++; } end() { this.mesh.count = this.used; if (this.used) this.flush(); }
  damage(i, a, b, c) { const d = this.dmg.array, o = i * 4; d[o] = a; d[o + 1] = b; d[o + 2] = c; }
  flush() { this.mesh.instanceMatrix.needsUpdate = true; if (this.dmg) this.dmg.needsUpdate = true; }
}

export class Hotel {
  /** Draws the current building (see building.js). */
  constructor() {
    const era = B.base; this.group = new THREE.Group(); this.era = era; const L = LOOK[era]; this.look = L;
    this.model = buildModel();
    const old = era === '1970';
    this.matS = surfaceMaterial({ instanced: true, damage: true, old }); this.matF = surfaceMaterial({ instanced: true, damage: true, old: false });
    this.structure = new THREE.Group(); this.skin = new THREE.Group(); this.inside = new THREE.Group(); this.group.add(this.structure, this.skin, this.inside);

    // structure
this.members = new Members(this.structure, this.model, L.solid);
    const seeds = (p) => { for (let i = 0; i < p.dmg.count; i++) p.dmg.array[i * 4 + 3] = ((i * 0.618) % 1); };
    this.coreWalls = this.model.walls.map((w, i) => ({ ...w, i })).filter((w) => w.kind === 'core');
    if (this.coreWalls.length) { this.coreParts = new Parts(this.structure, unitGeo('#c9c3b6', S.CONCRETE), this.matS, this.coreWalls.length, { damage: true }); seeds(this.coreParts); }
    this.members.walls = this.coreWalls.map((w) => ({ ...w, h: STORY_H[w.story] - SLAB_T })); this.floors = new Floors(this.structure, this.members.mats.floor); this.buildSlabs();
    this.pose = makePose(); this.panelNodes = Array.from({ length: NPANEL }, (_, p) => panelNodes(p));

    // facade: one instanced mesh per kind of module, glass drawn separately
    this.glassMat = this.makeGlass();
    this.kinds = {};
    const make = (m) => { const w = m.width, h = m.height; switch (m.kind) {
      case 'room': { const v = (m.id * 7 + m.story * 5) % 11 < 4 ? 0 : (m.id * 13) % 5 < 2 ? 1 : 2; return ['room' + v, () => roomModule(L, v, w, h)]; }
      case 'window': return ['window', () => windowModule(L, w, h)]; case 'hall': return ['hall', () => hallModule(L, w, h)]; case 'lobby': return ['lobby', () => lobbyModule(L, w, h)];
      case 'core': { const e = m.story === 0 && m.side === 0; return [e ? 'entrance' : 'core', () => coreModule(L, w, h, e)]; }
      default: return [m.kind === 'corridor' ? 'corridor' : 'gable', () => gableModule(L, w, h, m.kind === 'corridor')]; } };
    for (const m of MODULES) { const [name, geo] = make(m), key = `${name} ${m.width.toFixed(2)} ${m.height.toFixed(2)}`; let e = this.kinds[key]; if (!e) { const [k, g] = geo(); e = this.kinds[key] = { list: [], k, g }; } e.list.push(m); }
    for (const key in this.kinds) {
      const e = this.kinds[key], n = e.list.length;
      e.body = new Parts(this.skin, e.k.geometry(), this.matF, n, { damage: true });
      if (e.g.p.length) { const geo = e.g.geometry(); e.state = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); for (let i = 0; i < n; i++) e.state.array[i * 2 + 1] = (e.list[i].id * 0.377) % 1; geo.setAttribute('aGlass', e.state); e.glass = new Parts(this.skin, geo, this.glassMat, n, { shadow: false, matrixFrom: e.body }); e.glass.mesh.renderOrder = 3; }
      e.list.forEach((m, i) => { e.body.dmg.array[i * 4 + 3] = (m.id * 0.217) % 1; });
    }
    // rooms seen through the glass
    const mine = (story, cell, side, half) => story === ROOM.level && cell === ROOM.panel && side === 0 && (half === null || half === ROOM.face.half);
    const rooms = MODULES.filter((m) => (m.kind === 'room' || m.kind === 'window') && !mine(m.story, m.cell, m.side, m.half)), roomMat = surfaceMaterial({ instanced: true });
    this.rooms = [...new Set(rooms.map((m) => m.width))].map((w) => { const list = rooms.filter((m) => m.width === w); return { list, parts: new Parts(this.inside, roomInside(w), roomMat, list.length, { shadow: false }) }; });
    // partition walls: those the solver knows, and the ones between two rooms of the same bay
    const wallMat = surfaceMaterial({ instanced: true, damage: true }); this.wallMat = wallMat;
    this.walls = this.model.walls; this.extraWalls = [];
    for (let s = 2; s < STORIES; s++) for (const f of B.faces) if (f.half === 1 && (f.face === 'balcony' || f.face === 'window') && !mine(s, f.cell, f.side, null)) { const [a, b, c, d] = B.panels[f.cell].j, up = (j) => s * PER_FLOOR + j, along = f.side < 2, p = along ? [a, c] : [a, b], q = along ? [b, d] : [c, d]; this.extraWalls.push({ story: s, cell: f.cell, c: [up(p[0]), up(p[1]), up(p[0]) + PER_FLOOR, up(p[1]) + PER_FLOOR], d: [up(q[0]), up(q[1]), up(q[0]) + PER_FLOOR, up(q[1]) + PER_FLOOR], len: along ? B.panels[f.cell].d : B.panels[f.cell].w }); }
    this.wallParts = new Parts(this.inside, unitGeo('#d8d2c6', S.PLASTER), wallMat, this.walls.length + this.extraWalls.length, { damage: true, shadow: false }); seeds(this.wallParts);
    this.heaps = new Parts(this.inside, heapGeo(), surfaceMaterial({ instanced: false }), this.walls.length + this.extraWalls.length, { shadow: false });
    // parapet along the roof edge
    const rim = []; for (const f of B.faces) if (f.half === 0) rim.push({ len: f.span, from: STORIES * PER_FLOOR + (f.side === 0 || f.side === 3 ? f.b : f.a), to: STORIES * PER_FLOOR + (f.side === 0 || f.side === 3 ? f.a : f.b) });
    this.parapets = [...new Set(rim.map((r) => r.len))].map((len) => { const list = rim.filter((r) => r.len === len); return { len, list, parts: new Parts(this.skin, parapetGeo(L, len), this.matF, list.length, { damage: true }) }; });
    this.tmp = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
  }

  makeGlass() {
    const m = new THREE.MeshStandardMaterial({ color: '#28353a', roughness: 0.05, metalness: 0.35, transparent: true, opacity: 0.5, envMapIntensity: 1.5, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => {
      s.uniforms.tCrack = { value: TEX.cracks };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aGlass; varying vec2 vGlass; varying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vGlass = aGlass; vP = position; if (aGlass.x > 1.5) transformed = vec3(0.0);')
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n objectNormal = normalize(objectNormal + 0.012 * vec3(sin(aGlass.y * 91.0), cos(aGlass.y * 57.0), 0.0));');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tCrack; varying vec2 vGlass; varying vec3 vP;').replace('#include <color_fragment>', `#include <color_fragment>
        if (vGlass.x > 0.5) { vec2 c = vec2(1.0 + 1.8 * vGlass.y, 0.7 + 1.2 * fract(vGlass.y * 7.0)); vec2 d = vP.xy - c; float r = length(d) + 0.001, a = atan(d.y, d.x);
          float w = texture2D(tCrack, vec2(r * 0.21, vGlass.y)).b, ray = abs(fract(a * 2.4 + w * 0.6 + vGlass.y) - 0.5) * r, ring = abs(fract(r * 1.6 + 0.25 * texture2D(tCrack, vec2(a * 0.16, 0.3)).b) - 0.5);
          float l = max(1.0 - smoothstep(0.004, 0.016, ray), (1.0 - smoothstep(0.004, 0.02, ring)) * step(0.45, fract(a * 1.3 + floor(r * 1.6) * 0.37)));
          diffuseColor = mix(diffuseColor, vec4(0.86, 0.9, 0.9, 0.95), l * 0.85); }`);
    };
    return m;
  }

  // slabs are real deformed plates, so they are rebuilt from their corner joints every frame
  buildSlabs() {
    const per = 36, g = new THREE.BufferGeometry(); this.sp = new Float32Array(NPANEL * per * 3); this.sn = new Float32Array(NPANEL * per * 3);
    const col = new Float32Array(NPANEL * per * 3), sf = new Float32Array(NPANEL * per), top = new THREE.Color('#8f8a80'), bot = new THREE.Color('#d9d5cb'), edge = new THREE.Color('#bdb6a8'), roof = new THREE.Color('#8b8a86');
    this.sd = new Float32Array(NPANEL * per * 4);
    for (let p = 0; p < NPANEL; p++) for (let v = 0; v < per; v++) { const i = p * per + v, face = Math.floor(v / 6), lv = panelLevel(p), corridor = panelInfo(p).kind === 'corridor'; const c = face === 0 ? (lv === STORIES ? roof : lv > 1 && !corridor ? top.clone().set('#7d6a55') : top.clone().set('#5d6470')) : face === 1 ? bot : edge; col.set([c.r, c.g, c.b], i * 3); sf[i] = face === 0 ? (lv === STORIES ? S.CONCRETE : S.CARPET) : face === 1 ? S.PLASTER : S.CONCRETE; this.sd[i * 4 + 3] = (p * 0.37) % 1; }
    g.setAttribute('position', new THREE.BufferAttribute(this.sp, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.sn, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('surf', new THREE.BufferAttribute(sf, 1)); g.setAttribute('aDmg', new THREE.BufferAttribute(this.sd, 4).setUsage(THREE.DynamicDrawUsage));
    this.slabMat = surfaceMaterial({ damage: true }); this.slabs = new THREE.Mesh(g, this.slabMat); this.slabs.frustumCulled = false; this.slabs.castShadow = this.slabs.receiveShadow = true; this.structure.add(this.slabs);
  }
  /** The floor around the stairs, in four strips. */
  wellStrips(X, p, gone) {
    if (!this.well) { this.well = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#8d8374', roughness: 0.9, map: TEX.concrete }), STORIES * 4); this.well.count = STORIES * 4; this.well.frustumCulled = false; this.well.castShadow = this.well.receiveShadow = true; this.structure.add(this.well); this.wm = new THREE.Matrix4(); }
    const i0 = (panelLevel(p) - 1) * 4, q = panelInfo(p), n = this.panelNodes[p], at = (i, k) => X[n[i] * 3 + k], x0 = B.gx[q.ix], z0 = B.gz[q.iz], a = [STAIR.x0 - x0, STAIR.x1 - x0, STAIR.zs - z0, STAIR.ze - z0], R = [[0, q.w, 0, a[2]], [0, a[0], a[2], a[3]], [a[1], q.w, a[2], a[3]], [0, q.w, a[3], q.d]]; const ux = [0, 1, 2].map((k) => (at(1, k) - at(0, k) + at(3, k) - at(2, k)) / 2 / q.w), uz = [0, 1, 2].map((k) => (at(2, k) - at(0, k) + at(3, k) - at(1, k)) / 2 / q.d), up = [uz[1] * ux[2] - uz[2] * ux[1], uz[2] * ux[0] - uz[0] * ux[2], uz[0] * ux[1] - uz[1] * ux[0]];
    R.forEach(([u0, u1, v0, v1], i) => { const w = u1 - u0, d = v1 - v0, m = this.wm; if (gone || w < 0.02 || d < 0.02) m.makeScale(0, 0, 0); else { const u = (u0 + u1) / 2, v = (v0 + v1) / 2, c = [0, 1, 2].map((k) => at(0, k) + ux[k] * u + uz[k] * v - up[k] * SLAB_T / 2); m.set(ux[0] * w, up[0] * SLAB_T, uz[0] * d, c[0], ux[1] * w, up[1] * SLAB_T, uz[1] * d, c[1], ux[2] * w, up[2] * SLAB_T, uz[2] * d, c[2], 0, 0, 0, 1); } this.well.setMatrixAt(i0 + i, m); }); this.well.instanceMatrix.needsUpdate = true;
  }
  updateSlabs(X, panel, crack) {
    const P = this.sp, N = this.sn, D = this.sd, per = 36, c = [];
    for (let p = 0; p < NPANEL; p++) {
      const o = p * per * 3;
      const well = STAIR && p % PANELS_PER_FLOOR === STAIR.panel; if (well) this.wellStrips(X, p, panel[p] === 2);
      if (panel[p] === 2 || well || this.floors.near.has(p)) { if (P[o] !== 0 || P[o + 3] !== 0) P.fill(0, o, o + per * 3); continue; }
      const q = this.panelNodes[p], [a, b, d, e] = q; // a (x0,z0) b (x1,z0) d (x0,z1) e (x1,z1)
      let ux = X[b * 3] - X[a * 3] + X[e * 3] - X[d * 3], uy = X[b * 3 + 1] - X[a * 3 + 1] + X[e * 3 + 1] - X[d * 3 + 1], uz = X[b * 3 + 2] - X[a * 3 + 2] + X[e * 3 + 2] - X[d * 3 + 2];
      let vx = X[d * 3] - X[a * 3] + X[e * 3] - X[b * 3], vy = X[d * 3 + 1] - X[a * 3 + 1] + X[e * 3 + 1] - X[b * 3 + 1], vz = X[d * 3 + 2] - X[a * 3 + 2] + X[e * 3 + 2] - X[b * 3 + 2];
      let nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux; const l = 1 / (Math.hypot(nx, ny, nz) || 1); nx *= l; ny *= l; nz *= l;
      const lu = 1 / (Math.hypot(ux, uy, uz) || 1), lv = 1 / (Math.hypot(vx, vy, vz) || 1); ux *= lu; uy *= lu; uz *= lu; vx *= lv; vy *= lv; vz *= lv;
      for (let i = 0; i < 4; i++) { const n = q[i] * 3, t = SLAB_T; c[i] = [X[n], X[n + 1], X[n + 2]]; c[i + 4] = [X[n] - nx * t, X[n + 1] - ny * t, X[n + 2] - nz * t]; }
      const F = [[0, 2, 3, 1, nx, ny, nz], [4, 5, 7, 6, -nx, -ny, -nz], [0, 1, 5, 4, -vx, -vy, -vz], [2, 6, 7, 3, vx, vy, vz], [0, 4, 6, 2, -ux, -uy, -uz], [1, 3, 7, 5, ux, uy, uz]];
      let w = o;
      for (const f of F) for (const i of [f[0], f[1], f[2], f[0], f[2], f[3]]) { const s = c[i]; P[w] = s[0]; P[w + 1] = s[1]; P[w + 2] = s[2]; N[w] = f[4]; N[w + 1] = f[5]; N[w + 2] = f[6]; w += 3; }
      const k = crack[p] / 250; if (D[p * per * 4] !== k) for (let v = 0; v < per; v++) D[(p * per + v) * 4] = k;
    }
    const at = this.slabs.geometry.attributes; at.position.needsUpdate = at.normal.needsUpdate = at.aDmg.needsUpdate = true;
  }

  /** Draws state `f`: X and Q are interpolated node arrays, the byte arrays come from the newest snapshot. */
  update(X, Q, f, camera, bodyPose) {
    { const bare = this.leanAt < 21; /* under a tight limit frame and floors cast the shadow, not every balcony */ if (bare !== this.wasBare) { this.wasBare = bare; this.skin.traverse((m) => { if (m.isInstancedMesh) { m.userData.casts ??= m.castShadow; m.castShadow = m.userData.casts && !bare; } }); } }
    { const c = camera.position, dx = Math.max(B.x0 - c.x, 0, c.x - B.x1), dz = Math.max(-c.z, 0, c.z - B.depth), d = Math.hypot(dx, dz), far = d > (this.leanAt ?? 62) * (this.wasFar ? 0.92 : 1); if (this.wasFar !== far) { this.wasFar = far; this.members.lean.low(this.wasFar); for (const r of this.rooms) r.parts.lean?.low(this.wasFar); } }
    const P = this.pose, gone = f.gone, EI = this.model.ei;
void P; void gone; void EI; this.members.wallState = f.walls; this.members.update(X, Q, f, camera, bodyPose); this.floors.update(X, f, camera, this.panelNodes);
    this.updateSlabs(X, f.panel, f.crack);
    if (this.coreParts) this.updateCore(X, f);
    if (this.skin.visible) this.updateFacade(X, f);
    if (this.inside.visible) this.updateInside(X, f);
  }
  axis(Q, n, x, y, z, slot) { const v = this.tmp[slot]; v[0] = v[1] = v[2] = 0; rotAdd(Q, n * 4, x, y, z, v); return v; }

  /** Frame of a facade module: x along the wall, y up, z outwards; sheared with the bay it sits in. */
  moduleFrame(X, m, out) {
    const [a, b, c, d] = m.nodes, flip = m.side === 0 || m.side === 3, A = a * 3, B = b * 3, Cc = c * 3, D = d * 3, w = m.span;
    const { ex, ey, ez, p } = out, u = flip ? m.u1 : m.u0;
    for (let k = 0; k < 3; k++) { ex[k] = ((X[B + k] - X[A + k] + X[D + k] - X[Cc + k]) / (2 * w)) * (flip ? -1 : 1); const lo = X[A + k] + (X[B + k] - X[A + k]) * u, hi = X[Cc + k] + (X[D + k] - X[Cc + k]) * u; ey[k] = (hi - lo) / m.height; p[k] = lo; }
    ez[0] = ex[1] * ey[2] - ex[2] * ey[1]; ez[1] = ex[2] * ey[0] - ex[0] * ey[2]; ez[2] = ex[0] * ey[1] - ex[1] * ey[0]; const l = 1 / (Math.hypot(ez[0], ez[1], ez[2]) || 1); ez[0] *= l; ez[1] *= l; ez[2] *= l;
    for (let k = 0; k < 3; k++) p[k] += ez[k] * 0.3;
  }
  updateFacade(X, f) {
    const P = this.pose;
    for (const key in this.kinds) {
      const e = this.kinds[key]; if (!e.body) continue;
      for (let i = 0; i < e.list.length; i++) {
        const m = e.list[i], s = f.module[m.id];
        if (s === 3 || m.nodes.some((n) => f.gone[n])) { e.body.hide(i); continue; }
        this.moduleFrame(X, m, P); e.body.set(i, P.ex, 1, P.ey, 1, P.ez, 1, P.p[0], P.p[1], P.p[2]);
        const d = Math.min(1, f.drift[m.story] * 16) * (m.kind === 'gable' || m.kind === 'core' ? 1 : 0.7), old = e.body.dmg.array[i * 4]; e.body.damage(i, Math.max(old * (f.time0 ? 0 : 1), f.peak[m.story] > 0.003 ? Math.min(0.9, f.peak[m.story] * 22) : 0, 0 * d), 0, s === 4 ? 0.9 : 0);
        if (e.state) e.state.array[i * 2] = s >= 4 ? 2 : s;
      }
      e.body.flush(); if (e.state) e.state.needsUpdate = true;
    }
    // parapets
    const roof = (part, i, a, b, w) => { if (f.gone[a] || f.gone[b]) return part.hide(i); const A = a * 3, B = b * 3, ex = P.ex, ey = P.ey, ez = P.ez; for (let k = 0; k < 3; k++) ex[k] = (X[B + k] - X[A + k]) / w; ey[0] = ey[2] = 0; ey[1] = 1; const dt = ex[1]; ey[0] -= dt * ex[0]; ey[1] -= dt * ex[1]; ey[2] -= dt * ex[2]; ez[0] = ex[1] * ey[2] - ex[2] * ey[1]; ez[1] = ex[2] * ey[0] - ex[0] * ey[2]; ez[2] = ex[0] * ey[1] - ex[1] * ey[0]; part.set(i, ex, 1, ey, 1, ez, 1, X[A] + ez[0] * 0.3, X[A + 1] + ez[1] * 0.3, X[A + 2] + ez[2] * 0.3); };
    for (const { len, list, parts } of this.parapets) { list.forEach((r, i) => roof(parts, i, r.from, r.to, len)); parts.flush(); }
  }
  /** Concrete core walls belong to the structure, so the damage cutaway shows them too. */
  updateCore(X, f) {
    const { ex, ey, ez } = this.pose, C = this.coreParts;
    this.coreWalls.forEach((w, j) => {
      const [a, b, c, d] = w.nodes, st = f.walls[w.i], len = w.len, h = STORY_H[w.story]; if (this.skip?.has(w.i)) return C.hide(j);
      if (f.gone[a] || f.gone[b] || f.gone[c] || f.gone[d] || st >= 250) return C.hide(j);
      for (let k = 0; k < 3; k++) { ex[k] = (X[b * 3 + k] - X[a * 3 + k] + X[d * 3 + k] - X[c * 3 + k]) / (2 * len); ey[k] = (X[c * 3 + k] - X[a * 3 + k] + X[d * 3 + k] - X[b * 3 + k]) / (2 * h); }
      ez[0] = ex[1] * ey[2] - ex[2] * ey[1]; ez[1] = ex[2] * ey[0] - ex[0] * ey[2]; ez[2] = ex[0] * ey[1] - ex[1] * ey[0]; const l = 1 / (Math.hypot(...ez) || 1); for (let k = 0; k < 3; k++) ez[k] *= l;
      const H = h - SLAB_T; C.set(j, ex, len - 0.7, ey, H, ez, w.thick, (X[a * 3] + X[b * 3]) / 2 + ey[0] * H / 2, (X[a * 3 + 1] + X[b * 3 + 1]) / 2 + ey[1] * H / 2, (X[a * 3 + 2] + X[b * 3 + 2]) / 2 + ey[2] * H / 2); if (this.members.wall(j, ex, ey, ez, [0, 1, 2].map((k) => (X[a * 3 + k] + X[b * 3 + k]) / 2 + ey[k] * H / 2), st / 250)) return C.hide(j); C.damage(j, 0, Math.min(1, st / 190), st > 200 ? 0.35 : 0);
    });
    C.flush();
  }
  updateInside(X, f) {
    const P = this.pose;
    for (const { list, parts } of this.rooms) { list.forEach((m, i) => { const s = f.module[m.id]; if (s >= 3 || this.skipStory?.has(m.story) || m.nodes.some((n) => f.gone[n])) return parts.hide(i); this.moduleFrame(X, m, P); parts.set(i, P.ex, 1, P.ey, 1, P.ez, 1, P.p[0] - P.ez[0] * 0.3, P.p[1] - P.ez[1] * 0.3, P.p[2] - P.ez[2] * 0.3); }); parts.flush(); }
    const put = (i, n00, n10, n01, n11, len, story, t, state, trim) => {
      if (this.skip?.has(i)) return this.wallParts.hide(i);
      if (f.gone[n00] || f.gone[n10] || f.gone[n01] || f.gone[n11]) return this.wallParts.hide(i);
      const { ex, ey, ez, p } = P, h = STORY_H[story], A = n00 * 3, B = n10 * 3, Cc = n01 * 3, D = n11 * 3, out = state >= 250;
      for (let k = 0; k < 3; k++) { ex[k] = (X[B + k] - X[A + k] + X[D + k] - X[Cc + k]) / (2 * len); ey[k] = (X[Cc + k] - X[A + k] + X[D + k] - X[B + k]) / (2 * h); }
      ez[0] = ex[1] * ey[2] - ex[2] * ey[1]; ez[1] = ex[2] * ey[0] - ex[0] * ey[2]; ez[2] = ex[0] * ey[1] - ex[1] * ey[0]; const l = 1 / (Math.hypot(...ez) || 1); for (let k = 0; k < 3; k++) ez[k] *= l;
      if (out) { this.wallParts.hide(i); return this.heaps.set(this.heaps.next(), ex, len - trim, ey, 1, ez, 1, (X[A] + X[B]) / 2, (X[A + 1] + X[B + 1]) / 2, (X[A + 2] + X[B + 2]) / 2); }
      const H = h - SLAB_T, th = t; for (let k = 0; k < 3; k++) p[k] = (X[A + k] + X[B + k]) / 2 + ey[k] * H / 2;
      this.wallParts.set(i, ex, len - trim, ey, H, ez, th, p[0], p[1], p[2]); this.wallParts.damage(i, Math.min(1, state / 200), state / 260, 0);
    };
    this.heaps.begin(); let i = 0;
    for (const w of this.walls) { if (w.kind === 'core') { this.wallParts.hide(i++); continue; } put(i, ...w.nodes, w.len, w.story, w.dir === 'z' ? 0.15 : 0.12, f.walls[i], 0.7); i++; }
    for (const w of this.extraWalls) { // between two rooms of one bay: hangs between the middles of the beams
      const { story: s, c, d, cell } = w; if (this.skip?.has('x' + this.extraWalls.indexOf(w))) { this.wallParts.hide(i++); continue; }
      if ([...c, ...d].some((n) => f.gone[n]) || f.panel[(s - 1) * PANELS_PER_FLOOR + cell] === 2 || f.panel[s * PANELS_PER_FLOOR + cell] === 2) { this.wallParts.hide(i++); continue; }
      const m = this.mid ||= new Float32Array(12); for (let q = 0; q < 4; q++) for (let k = 0; k < 3; k++) m[q * 3 + k] = (X[c[q] * 3 + k] + X[d[q] * 3 + k]) / 2;
      const { ex, ey, ez, p } = P; for (let k = 0; k < 3; k++) { ex[k] = (m[3 + k] - m[k] + m[9 + k] - m[6 + k]) / (2 * w.len); ey[k] = (m[6 + k] - m[k] + m[9 + k] - m[3 + k]) / (2 * STORY_H[s]); }
      ez[0] = ex[1] * ey[2] - ex[2] * ey[1]; ez[1] = ex[2] * ey[0] - ex[0] * ey[2]; ez[2] = ex[0] * ey[1] - ex[1] * ey[0]; const l = 1 / (Math.hypot(...ez) || 1); for (let k = 0; k < 3; k++) ez[k] *= l;
      const pk = f.peak[s], H = STORY_H[s] - 0.2; for (let k = 0; k < 3; k++) p[k] = (m[k] + m[3 + k]) / 2;
      if (pk > 0.017) { this.wallParts.hide(i); this.heaps.set(this.heaps.next(), ex, w.len - 0.4, ey, 1, ez, 1, p[0], p[1], p[2]); } else { this.wallParts.set(i, ex, w.len - 0.4, ey, H, ez, 0.13, p[0] + ey[0] * H / 2, p[1] + ey[1] * H / 2, p[2] + ey[2] * H / 2); this.wallParts.damage(i, Math.min(1, Math.max(0, pk - 0.002) * 90), 0, 0); } i++;
    }
    this.wallParts.flush(); this.heaps.end();
  }
  setCutaway(on) { shared.uCut.value = on ? 1 : 0; this.skin.visible = this.inside.visible = !on; this.slabMat.transparent = on; this.slabMat.opacity = on ? 0.2 : 1; this.slabMat.depthWrite = !on; this.slabs.castShadow = !on; this.slabMat.needsUpdate = true; }
  dispose() { this.group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); } }); }
}
export { UNIT, LOOK };
