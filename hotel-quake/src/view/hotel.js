// The hotel as drawn: every visible part rides on the solver's node positions and rotations.
import * as THREE from 'three';
import { buildModel, STORIES, NCOL, NELEM, NPANEL, STORY_H, SLAB_T, BEAM_B, BEAM_D, PER_FLOOR, colSize, nodeId } from '../physics/model.js';
import { columnPose, beamPose, panelPose, makePose, elemStory, isXBeam, beamHalf, panelNodes, rotAdd } from '../physics/pose.js';
import { MODULES, CORE_BAY } from '../physics/facade.js';
import { ROOM } from '../physics/furniture.js';
import { Kit, SURF as S } from './kit.js';
import { surfaceMaterial, TEX, shared } from './materials.js';

const LOOK = {
  1970: { wall: '#cfc8b8', trim: '#b9b1a0', accent: '#b07a3c', panel: '#8d8a80', frame: '#6d6a63', rail: '#d3cdbf', core: '#c4bba8', gable: '#cbc3b1', solid: true },
  modern: { wall: '#d9dbd8', trim: '#a9aeae', accent: '#5b6a6d', panel: '#7b8586', frame: '#3b4143', rail: '#8a9496', core: '#9a7f63', gable: '#cfd1cd', solid: false },
};
const W = 3.75;

function roomModule(L, variant) {
  const k = new Kit(), g = new Kit(), h = 3.2;
  const wz = 0.02;
  // lintel over the window, hiding the edge beam; solid panel beside the sliding door
  k.at(0.06, 2.42, wz - 0.12, W - 0.12, 0.78, 0.26, L.wall, S.PLASTER, { shade: { ny: 0.6 } });
  k.at(0.06, 0, wz - 0.1, 0.8, 2.42, 0.16, L.accent, S.PLASTER);
  // sliding door frame
  const x0 = 0.86, x1 = W - 0.08, f = 0.06;
  k.at(x0, 0, wz - 0.06, f, 2.42, 0.1, L.frame, S.METAL); k.at(x1 - f, 0, wz - 0.06, f, 2.42, 0.1, L.frame, S.METAL); k.at((x0 + x1) / 2 - 0.04, 0, wz - 0.05, 0.08, 2.42, 0.1, L.frame, S.METAL);
  k.at(x0, 0, wz - 0.06, x1 - x0, 0.07, 0.1, L.frame, S.METAL); k.at(x0, 2.35, wz - 0.06, x1 - x0, 0.07, 0.1, L.frame, S.METAL);
  g.quad([x0 + f, 0.07, wz], [x1 - f, 0.07, wz], [x1 - f, 2.36, wz], [x0 + f, 2.36, wz], '#ffffff', 5);
  // party fins between balconies and the balcony itself
  k.at(-0.075, -0.2, 0.05, 0.15, h, 1.28, L.wall, S.PLASTER, { shade: { ny: 0.55 } });
  k.at(0.0, -0.2, 0.1, W, 0.2, 1.36, L.trim, S.CONCRETE, { shade: { ny: 0.62 } });
  if (L.solid) {
    k.at(0.0, 0, 1.36, W, 0.62, 0.1, variant === 1 ? L.accent : L.rail, S.PLASTER); k.bar([0.02, 0.98, 1.41], [W - 0.02, 0.98, 1.41], 0.026, L.frame); for (let i = 0; i <= 4; i++) k.bar([0.1 + i * 0.885, 0.62, 1.41], [0.1 + i * 0.885, 0.98, 1.41], 0.014, L.frame, S.METAL, 4);
    if (variant !== 2) { k.at(0.16, 0.05, 0.16, 0.62, 0.52, 0.28, '#c9c6bb', S.PAINT); k.at(0.2, 0.09, 0.445, 0.46, 0.44, 0.01, '#5a5a56', S.DARK); }
  } else {
    k.bar([0.02, 1.05, 1.41], [W - 0.02, 1.05, 1.41], 0.024, L.rail); for (let i = 0; i <= 2; i++) k.at(0.06 + i * 1.79, 0, 1.38, 0.045, 1.05, 0.05, L.rail, S.METAL); k.at(0.02, 0.04, 1.39, W - 0.04, 0.05, 0.03, L.rail, S.METAL);
    g.quad([0.1, 0.1, 1.405], [W - 0.1, 0.1, 1.405], [W - 0.1, 1.0, 1.405], [0.1, 1.0, 1.405], '#cfdcd8', 5);
  }
  if (variant === 0) { // chair and small table
    k.at(2.5, 0.38, 0.75, 0.42, 0.04, 0.42, '#6d5a43', S.WOOD); k.at(2.5, 0.42, 0.75, 0.42, 0.42, 0.04, '#6d5a43', S.WOOD); for (const [a, b] of [[2.52, 0.77], [2.88, 0.77], [2.52, 1.13], [2.88, 1.13]]) k.bar([a, 0, b], [a, 0.4, b], 0.014, '#4d4a44', S.METAL, 4);
    k.cyl(1.9, 0.5, 0.85, 0.26, 0.53, 0.26, '#77736a', S.PAINT, 10); k.bar([1.9, 0, 0.85], [1.9, 0.5, 0.85], 0.022, '#4d4a44', S.METAL, 5);
  }
  // curtains just inside the glass, drawn to different degrees
  const cur = [['#d8cfbd', 0.55, 0.45], ['#c9bfa9', 1.2, 0.35], ['#a8927a', 0.4, 0.9]][variant], pleat = (a, w) => { const n = Math.max(3, Math.round(w / 0.11)); for (let i = 0; i < n; i++) k.at(a + (i * w) / n, 0.04, -0.3 - (i % 2) * 0.035, w / n - 0.012, 2.33, 0.03, cur[0], S.FABRIC, { shade: { pz: i % 2 ? 0.8 : 1 } }); };
  pleat(x0 + 0.02, cur[1]); pleat(x1 - cur[2] - 0.02, cur[2]);
  return [k, g];
}
function windowModule(L) {
  const k = new Kit(), g = new Kit(), h = 3.2, x0 = 0.8, x1 = 2.95, y0 = 0.85, y1 = 2.35, z = 0.16;
  k.at(0, 0, z - 0.14, x0, h, 0.14, L.wall, S.PLASTER); k.at(x1, 0, z - 0.14, W - x1, h, 0.14, L.wall, S.PLASTER); k.at(x0, 0, z - 0.14, x1 - x0, y0, 0.14, L.wall, S.PLASTER); k.at(x0, y1, z - 0.14, x1 - x0, h - y1, 0.14, L.wall, S.PLASTER);
  k.at(x0 - 0.06, y0 - 0.06, z - 0.06, x1 - x0 + 0.12, 0.06, 0.16, L.trim, S.CONCRETE);
  for (const [a, b, c, d] of [[x0, y0, 0.05, y1 - y0], [x1 - 0.05, y0, 0.05, y1 - y0], [(x0 + x1) / 2 - 0.03, y0, 0.06, y1 - y0], [x0, y0, x1 - x0, 0.05], [x0, y1 - 0.05, x1 - x0, 0.05]]) k.at(a, b, z - 0.12, c, d, 0.06, L.frame, S.METAL);
  k.at(0, h - 0.22, z - 0.1, W, 0.2, 0.14, L.trim, S.CONCRETE);
  g.quad([x0, y0, z - 0.09], [x1, y0, z - 0.09], [x1, y1, z - 0.09], [x0, y1, z - 0.09], '#ffffff', 5);
  for (let i = 0; i < 8; i++) k.at(x0 - 0.05 + i * 0.09, y0 - 0.1, z - 0.32 - (i % 2) * 0.03, 0.08, y1 - y0 + 0.15, 0.03, '#d2c9b8', S.FABRIC);
  k.at(3.1, 0.35, z, 0.6, 0.5, 0.28, '#c2bfb4', S.PAINT);
  return [k, g];
}
function hallModule(L) { // second floor, 4.5 m: restaurant and meeting rooms behind ribbon windows
  const k = new Kit(), g = new Kit(), h = 4.5, z = 0.16;
  k.at(0, 0, z - 0.16, W, 0.7, 0.2, L.panel, S.CONCRETE); k.at(0, 3.35, z - 0.16, W, h - 3.35, 0.24, L.wall, S.PLASTER); k.at(0, 3.3, z - 0.1, W, 0.08, 0.4, L.trim, S.CONCRETE);
  for (let i = 0; i <= 3; i++) k.at(i * 1.25 - (i === 3 ? 0.06 : i ? 0.03 : 0), 0.7, z - 0.1, 0.06, 2.65, 0.14, L.frame, S.METAL); k.at(0, 0.7, z - 0.1, W, 0.06, 0.12, L.frame, S.METAL); k.at(0, 2.6, z - 0.1, W, 0.05, 0.12, L.frame, S.METAL);
  g.quad([0, 0.74, z - 0.03], [W, 0.74, z - 0.03], [W, 3.34, z - 0.03], [0, 3.34, z - 0.03], '#ffffff', 5); return [k, g];
}
function lobbyModule(L) {
  const k = new Kit(), g = new Kit(), h = 5.5, z = 0.1;
  k.at(0, 4.5, z - 0.14, W, 1.0, 0.36, L.trim, S.CONCRETE, { shade: { ny: 0.6 } }); k.at(0, 0, z - 0.1, W, 0.18, 0.2, '#6f6c66', S.STONE);
  for (let i = 0; i <= 2; i++) k.at(i * 1.875 - (i === 2 ? 0.07 : i ? 0.035 : 0), 0.18, z - 0.08, 0.07, 4.32, 0.14, L.frame, S.METAL); k.at(0, 2.75, z - 0.08, W, 0.07, 0.12, L.frame, S.METAL);
  g.quad([0, 0.18, z - 0.02], [W, 0.18, z - 0.02], [W, 4.5, z - 0.02], [0, 4.5, z - 0.02], '#ffffff', 5); void h; return [k, g];
}
function coreModule(L, story, front) {
  const k = new Kit(), g = new Kit(), h = STORY_H[story], z = 0.18;
  if (story === 0 && front) { // entrance: portal and sliding doors, standing open
    k.at(0, 4.2, z - 0.2, W, 1.3, 0.5, L.core, S.CONCRETE); k.at(0, 0, z - 0.2, 0.5, 4.2, 0.45, '#5c4a38', S.WOOD); k.at(W - 0.5, 0, z - 0.2, 0.5, 4.2, 0.45, '#5c4a38', S.WOOD);
    for (const a of [0.5, 1.2, 2.5, 3.18]) k.at(a, 0, z - 0.05, 0.06, 4.2, 0.08, L.frame, S.METAL); k.at(0.5, 2.6, z - 0.05, W - 1, 0.07, 0.08, L.frame, S.METAL);
    return [k, g];
  }
  k.at(0, 0, z - 0.18, W, h, 0.2, L.core, S.CONCRETE);
  for (let i = 0; i < 5; i++) k.at(0.24 + i * 0.75, 0, z + 0.02, 0.24, h, 0.2, L.core, S.CONCRETE, { shade: { px: 0.8, nx: 0.8 } });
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
function roomInside() {
  const k = new Kit();
  k.at(0.15, 0.08, -3.7, 2.0, 0.42, 1.6, '#d9d4ca', S.FABRIC); k.at(0.1, 0.35, -3.72, 0.55, 0.22, 1.64, '#efece4', S.FABRIC); k.at(1.3, 0.34, -3.73, 0.8, 0.2, 1.66, '#7a4f3b', S.FABRIC); k.at(0.02, 0.1, -3.9, 0.07, 1.05, 2.0, '#6b4c33', S.WOOD);
  k.at(3.2, 0, -3.5, 0.45, 0.7, 1.4, '#7a5a3d', S.WOOD); k.at(3.45, 0.75, -3.35, 0.06, 0.6, 1.05, '#141516', S.GLOSS); k.at(0.15, 0, -4.35, 0.4, 0.5, 0.4, '#6b4c33', S.WOOD); k.cyl(0.35, 0.66, -4.15, 0.15, 0.92, 0.1, '#e9d6ac', S.GLOW, 8); k.cyl(0.35, 0.5, -4.15, 0.05, 0.66, 0.02, '#8a7a5c', S.METAL, 6);
  return k.geometry();
}
/** Parapet segment on top of the roof edge, 7.5 m. */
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
    this.mesh = new THREE.InstancedMesh(geo, mat, count); this.mesh.frustumCulled = false; this.mesh.castShadow = shadow; this.mesh.receiveShadow = receive; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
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
  constructor(era) {
    this.group = new THREE.Group(); this.era = era; const L = LOOK[era]; this.look = L;
    this.model = buildModel(era);
    const old = era === '1970';
    this.matS = surfaceMaterial({ instanced: true, damage: true, old }); this.matF = surfaceMaterial({ instanced: true, damage: true, old: false });
    this.structure = new THREE.Group(); this.skin = new THREE.Group(); this.inside = new THREE.Group(); this.group.add(this.structure, this.skin, this.inside);

    // structure
    this.cols = new Parts(this.structure, unitGeo(L.trim, S.CONCRETE), this.matS, NCOL * 2, { damage: true });
    this.breaks = [0, 1, 2].map((v) => new Parts(this.structure, breakGeo(v + 3), this.matS, NCOL * 2, { damage: true }));
    this.beams = new Parts(this.structure, unitGeo('#b5afa2', S.CONCRETE), this.matS, NELEM - NCOL, { damage: true });
    const seeds = (p) => { for (let i = 0; i < p.dmg.count; i++) p.dmg.array[i * 4 + 3] = ((i * 0.618) % 1); }; [this.cols, this.beams, ...this.breaks].forEach(seeds);
    this.coreWalls = this.model.walls.map((w, i) => ({ ...w, i })).filter((w) => w.kind === 'core');
    if (this.coreWalls.length) { this.coreParts = new Parts(this.structure, unitGeo('#c9c3b6', S.CONCRETE), this.matS, this.coreWalls.length, { damage: true }); seeds(this.coreParts); }
    this.buildSlabs();
    this.pose = makePose(); this.panelNodes = Array.from({ length: NPANEL }, (_, p) => panelNodes(p));

    // facade: one instanced mesh per kind of module, glass drawn separately
    this.glassMat = this.makeGlass();
    this.kinds = {};
    const add = (key, [k, g], inside) => { const e = (this.kinds[key] = { list: [], k, g, inside }); return e; };
    add('room0', roomModule(L, 0)); add('room1', roomModule(L, 1)); add('room2', roomModule(L, 2)); add('window', windowModule(L)); add('hall', hallModule(L)); add('lobby', lobbyModule(L));
    add('core0f', coreModule(L, 0, true)); add('core0b', coreModule(L, 0, false)); add('core1', coreModule(L, 1)); add('core2', coreModule(L, 2));
    for (const [n, h] of [['a', 5.5], ['b', 4.5], ['c', 3.2]]) { add('gable' + n, gableModule(L, 7, h, false)); add('corr' + n, gableModule(L, 3, h, true)); }
    for (const m of MODULES) {
      const st = m.story === 0 ? 'a' : m.story === 1 ? 'b' : 'c';
      const key = m.kind === 'room' ? 'room' + ((m.id * 7 + (m.story * 5)) % 11 < 4 ? 0 : (m.id * 13) % 5 < 2 ? 1 : 2) : m.kind === 'core' ? (m.story === 0 ? (m.side === 0 ? 'core0f' : 'core0b') : m.story === 1 ? 'core1' : 'core2') : m.kind === 'corridor' ? 'corr' + st : m.kind.startsWith('gable') ? 'gable' + st : m.kind;
      this.kinds[key].list.push(m);
    }
    for (const key in this.kinds) {
      const e = this.kinds[key], n = e.list.length; if (!n) continue;
      e.body = new Parts(this.skin, e.k.geometry(), this.matF, n, { damage: true });
      if (e.g.p.length) { const geo = e.g.geometry(); e.state = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); for (let i = 0; i < n; i++) e.state.array[i * 2 + 1] = (e.list[i].id * 0.377) % 1; geo.setAttribute('aGlass', e.state); e.glass = new Parts(this.skin, geo, this.glassMat, n, { shadow: false, matrixFrom: e.body }); e.glass.mesh.renderOrder = 3; }
      e.list.forEach((m, i) => { e.body.dmg.array[i * 4 + 3] = (m.id * 0.217) % 1; });
    }
    // rooms seen through the glass
    const rooms = MODULES.filter((m) => (m.kind === 'room' || m.kind === 'window') && !(m.story === ROOM.level && m.side === 0 && m.bay === ROOM.bay && m.half === 0));
    this.rooms = rooms; this.roomParts = new Parts(this.inside, roomInside(), surfaceMaterial({ instanced: true }), rooms.length, { shadow: false });
    // partition walls: those the solver knows, and the ones between two rooms of the same bay
    const wallMat = surfaceMaterial({ instanced: true, damage: true }); this.wallMat = wallMat;
    this.walls = this.model.walls; this.extraWalls = []; for (let s = 2; s < STORIES; s++) for (let ix = 0; ix < 7; ix++) for (const iz of [0, 2]) if (ix !== CORE_BAY && !(s === ROOM.level && ix === ROOM.bay && iz === 0)) this.extraWalls.push({ story: s, ix, iz });
    this.wallParts = new Parts(this.inside, unitGeo('#d8d2c6', S.PLASTER), wallMat, this.walls.length + this.extraWalls.length, { damage: true, shadow: false }); seeds(this.wallParts);
    this.heaps = new Parts(this.inside, heapGeo(), surfaceMaterial({ instanced: false }), this.walls.length + this.extraWalls.length, { shadow: false });
    // parapet along the roof edge
    this.parX = new Parts(this.skin, parapetGeo(L, 7.5), this.matF, 14, { damage: true }); this.parZ = [7, 3].map((w) => new Parts(this.skin, parapetGeo(L, w), this.matF, w === 7 ? 4 : 2, { damage: true }));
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
    for (let p = 0; p < NPANEL; p++) for (let v = 0; v < per; v++) { const i = p * per + v, face = Math.floor(v / 6), lv = Math.floor(p / 21) + 1, corridor = Math.floor((p % 21) / 7) === 1; const c = face === 0 ? (lv === STORIES ? roof : lv > 1 && !corridor ? top.clone().set('#7d6a55') : top.clone().set('#5d6470')) : face === 1 ? bot : edge; col.set([c.r, c.g, c.b], i * 3); sf[i] = face === 0 ? (lv === STORIES ? S.CONCRETE : S.CARPET) : face === 1 ? S.PLASTER : S.CONCRETE; this.sd[i * 4 + 3] = (p * 0.37) % 1; }
    g.setAttribute('position', new THREE.BufferAttribute(this.sp, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.sn, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('surf', new THREE.BufferAttribute(sf, 1)); g.setAttribute('aDmg', new THREE.BufferAttribute(this.sd, 4).setUsage(THREE.DynamicDrawUsage));
    this.slabMat = surfaceMaterial({ damage: true }); this.slabs = new THREE.Mesh(g, this.slabMat); this.slabs.frustumCulled = false; this.slabs.castShadow = this.slabs.receiveShadow = true; this.structure.add(this.slabs);
  }
  updateSlabs(X, panel, crack) {
    const P = this.sp, N = this.sn, D = this.sd, per = 36, c = [];
    for (let p = 0; p < NPANEL; p++) {
      const o = p * per * 3;
      if (panel[p] === 2) { if (P[o] !== 0 || P[o + 3] !== 0) P.fill(0, o, o + per * 3); continue; }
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
  update(X, Q, f) {
    const P = this.pose, gone = f.gone, EI = this.model.ei;
    this.breaks.forEach((b) => b.begin());
    // columns, drawn as an upper and a lower half so that a crushed one can come apart in the middle
    for (let e = 0; e < NCOL; e++) {
      const a = EI[e * 6], b = EI[e * 6 + 1], s = colSize(Math.floor(e / PER_FLOOR)), st = f.state[e], cr = f.crush[e] / 250, k = e * 2, v = e % 3;
      const flex = f.damage[e] / 250, sh = f.shear[e] / 250;
      if (st === 2 || cr > 0.35) {
        // stubs left on each joint; the length shrinks as the shaft crushes
        const h = STORY_H[Math.floor(e / PER_FLOOR)] - BEAM_D, open = st === 2 ? 1 : (cr - 0.35) / 0.65;
        let L = 1e9; if (st !== 2) { columnPose(X, Q, a, b, P); L = P.len; } else L = 0.75 + 0.5 * ((e * 0.618) % 1);
        for (let i = 0; i < 2; i++) {
          const n = i ? b : a; if (gone[n]) { this.cols.hide(k + i); continue; }
          const y = this.axis(Q, n, 0, 1, 0, 0), x = this.axis(Q, n, 1, 0, 0, 1), z = this.axis(Q, n, 0, 0, 1, 2), sg = i ? -1 : 1;
          const len = Math.max(0.12, st === 2 ? L * 0.5 : (L / 2) * (1 - 0.28 * open)), o = [X[n * 3], X[n * 3 + 1], X[n * 3 + 2]]; if (i) for (let q = 0; q < 3; q++) o[q] -= y[q] * BEAM_D;
          const w = s * (1 - 0.12 * open);
          this.cols.set(k + i, x, w, y, len, z, w, o[0] + y[0] * sg * len / 2, o[1] + y[1] * sg * len / 2, o[2] + y[2] * sg * len / 2); this.cols.damage(k + i, flex, Math.max(sh, 0.8), 0.3 + 0.22 * ((e * 0.37) % 1));
          { const q = v, bi = this.breaks[q].next(); const yy = [y[0] * sg, y[1] * sg, y[2] * sg], zz = [z[0] * sg, z[1] * sg, z[2] * sg]; this.breaks[q].set(bi, x, s, yy, 1, zz, s, o[0] + yy[0] * len, o[1] + yy[1] * len, o[2] + yy[2] * len); this.breaks[q].damage(bi, flex, sh, 1); }
          void h;
        }
      } else {
        if (gone[a] || gone[b]) { this.cols.hide(k); this.cols.hide(k + 1); continue; }
        columnPose(X, Q, a, b, P); const h = P.len / 2, y = P.ey;
        for (let i = 0; i < 2; i++) { const t = i ? h / 2 : -h / 2; this.cols.set(k + i, P.ex, s, y, h + 0.002, P.ez, s, P.p[0] + y[0] * t, P.p[1] + y[1] * t, P.p[2] + y[2] * t); this.cols.damage(k + i, flex, sh, cr); }
      }
    }
    this.cols.flush(); this.breaks.forEach((b) => b.end());
    for (let e = NCOL; e < NELEM; e++) {
      const i = e - NCOL, a = EI[e * 6], b = EI[e * 6 + 1];
      if (f.state[e] === 2 || gone[a] || gone[b]) { this.beams.hide(i); continue; }
      beamPose(X, Q, a, b, !isXBeam(e), beamHalf(e), P);
      this.beams.set(i, P.ex, P.len, P.ey, BEAM_D - SLAB_T, P.ez, BEAM_B, P.p[0], P.p[1], P.p[2]); this.beams.damage(i, f.damage[e] / 250, 0, 0);
    }
    this.beams.flush();
    this.updateSlabs(X, f.panel, f.crack);
    if (this.coreParts) this.updateCore(X, f);
    if (this.skin.visible) this.updateFacade(X, f);
    if (this.inside.visible) this.updateInside(X, f);
  }
  axis(Q, n, x, y, z, slot) { const v = this.tmp[slot]; v[0] = v[1] = v[2] = 0; rotAdd(Q, n * 4, x, y, z, v); return v; }

  /** Frame of a facade module: x along the wall, y up, z outwards; sheared with the bay it sits in. */
  moduleFrame(X, m, out) {
    const [a, b, c, d] = m.nodes, flip = m.side === 0 || m.side === 3, A = a * 3, B = b * 3, Cc = c * 3, D = d * 3, w = m.side < 2 ? 7.5 : m.width;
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
    const R = STORIES; for (let ix = 0; ix < 7; ix++) { roof(this.parX, ix, nodeId(R, ix + 1, 0), nodeId(R, ix, 0), 7.5); roof(this.parX, ix + 7, nodeId(R, ix, 3), nodeId(R, ix + 1, 3), 7.5); }
    [[0, 0, 0], [2, 0, 1]].forEach(([iz, w, j]) => { roof(this.parZ[w], j * 2, nodeId(R, 0, iz), nodeId(R, 0, iz + 1), 7); roof(this.parZ[w], j * 2 + 1, nodeId(R, 7, iz + 1), nodeId(R, 7, iz), 7); }); roof(this.parZ[1], 0, nodeId(R, 0, 1), nodeId(R, 0, 2), 3); roof(this.parZ[1], 1, nodeId(R, 7, 2), nodeId(R, 7, 1), 3);
    this.parX.flush(); this.parZ.forEach((p) => p.flush());
  }
  /** Concrete core walls belong to the structure, so the damage cutaway shows them too. */
  updateCore(X, f) {
    const { ex, ey, ez } = this.pose, C = this.coreParts;
    this.coreWalls.forEach((w, j) => {
      const z = w.dir === 'z', a = nodeId(w.story, w.ix, w.iz), b = z ? nodeId(w.story, w.ix, w.iz + 1) : nodeId(w.story, w.ix + 1, w.iz), c = a + PER_FLOOR, d = b + PER_FLOOR, st = f.walls[w.i], len = z ? 7 : 7.5, h = STORY_H[w.story];
      if (f.gone[a] || f.gone[b] || f.gone[c] || f.gone[d] || st >= 250) return C.hide(j);
      for (let k = 0; k < 3; k++) { ex[k] = (X[b * 3 + k] - X[a * 3 + k] + X[d * 3 + k] - X[c * 3 + k]) / (2 * len); ey[k] = (X[c * 3 + k] - X[a * 3 + k] + X[d * 3 + k] - X[b * 3 + k]) / (2 * h); }
      ez[0] = ex[1] * ey[2] - ex[2] * ey[1]; ez[1] = ex[2] * ey[0] - ex[0] * ey[2]; ez[2] = ex[0] * ey[1] - ex[1] * ey[0]; const l = 1 / (Math.hypot(...ez) || 1); for (let k = 0; k < 3; k++) ez[k] *= l;
      const H = h - SLAB_T; C.set(j, ex, len - 0.7, ey, H, ez, 0.3, (X[a * 3] + X[b * 3]) / 2 + ey[0] * H / 2, (X[a * 3 + 1] + X[b * 3 + 1]) / 2 + ey[1] * H / 2, (X[a * 3 + 2] + X[b * 3 + 2]) / 2 + ey[2] * H / 2); C.damage(j, Math.min(1, st / 230), st / 300, 0);
    });
    C.flush();
  }
  updateInside(X, f) {
    const P = this.pose;
    this.rooms.forEach((m, i) => { const s = f.module[m.id]; if (s >= 3 || m.nodes.some((n) => f.gone[n])) return this.roomParts.hide(i); this.moduleFrame(X, m, P); this.roomParts.set(i, P.ex, 1, P.ey, 1, P.ez, 1, P.p[0] - P.ez[0] * 0.3, P.p[1] - P.ez[1] * 0.3, P.p[2] - P.ez[2] * 0.3); }); this.roomParts.flush();
    const put = (i, n00, n10, n01, n11, len, story, t, state, trim) => {
      if (f.gone[n00] || f.gone[n10] || f.gone[n01] || f.gone[n11]) return this.wallParts.hide(i);
      const { ex, ey, ez, p } = P, h = STORY_H[story], A = n00 * 3, B = n10 * 3, Cc = n01 * 3, D = n11 * 3, out = state >= 250;
      for (let k = 0; k < 3; k++) { ex[k] = (X[B + k] - X[A + k] + X[D + k] - X[Cc + k]) / (2 * len); ey[k] = (X[Cc + k] - X[A + k] + X[D + k] - X[B + k]) / (2 * h); }
      ez[0] = ex[1] * ey[2] - ex[2] * ey[1]; ez[1] = ex[2] * ey[0] - ex[0] * ey[2]; ez[2] = ex[0] * ey[1] - ex[1] * ey[0]; const l = 1 / (Math.hypot(...ez) || 1); for (let k = 0; k < 3; k++) ez[k] *= l;
      if (out) { this.wallParts.hide(i); return this.heaps.set(this.heaps.next(), ex, len - trim, ey, 1, ez, 1, (X[A] + X[B]) / 2, (X[A + 1] + X[B + 1]) / 2, (X[A + 2] + X[B + 2]) / 2); }
      const H = h - SLAB_T, th = t; for (let k = 0; k < 3; k++) p[k] = (X[A + k] + X[B + k]) / 2 + ey[k] * H / 2;
      this.wallParts.set(i, ex, len - trim, ey, H, ez, th, p[0], p[1], p[2]); this.wallParts.damage(i, Math.min(1, state / 200), state / 260, 0);
    };
    this.heaps.begin(); const id = nodeId; let i = 0;
    for (const w of this.walls) { if (w.kind === 'core') { this.wallParts.hide(i++); continue; } const z = w.dir === 'z', { story: s, ix, iz } = w; const len = z ? (iz === 1 ? 3 : 7) : 7.5; if (z) put(i, id(s, ix, iz), id(s, ix, iz + 1), id(s + 1, ix, iz), id(s + 1, ix, iz + 1), len, s, w.kind === 'core' ? 0.3 : 0.15, f.walls[i], 0.7); else put(i, id(s, ix, iz), id(s, ix + 1, iz), id(s + 1, ix, iz), id(s + 1, ix + 1, iz), len, s, w.kind === 'core' ? 0.3 : 0.12, f.walls[i], 0.7); i++; }
    for (const w of this.extraWalls) { // between two rooms of one bay: hangs between the middles of the beams
      const { story: s, ix, iz } = w, c = [id(s, ix, iz), id(s, ix, iz + 1), id(s + 1, ix, iz), id(s + 1, ix, iz + 1)], d = [id(s, ix + 1, iz), id(s, ix + 1, iz + 1), id(s + 1, ix + 1, iz), id(s + 1, ix + 1, iz + 1)];
      if ([...c, ...d].some((n) => f.gone[n]) || f.panel[(s - 1) * 21 + iz * 7 + ix] === 2 || f.panel[s * 21 + iz * 7 + ix] === 2) { this.wallParts.hide(i++); continue; }
      const m = this.mid ||= new Float32Array(12); for (let q = 0; q < 4; q++) for (let k = 0; k < 3; k++) m[q * 3 + k] = (X[c[q] * 3 + k] + X[d[q] * 3 + k]) / 2;
      const { ex, ey, ez, p } = P; for (let k = 0; k < 3; k++) { ex[k] = (m[3 + k] - m[k] + m[9 + k] - m[6 + k]) / 14; ey[k] = (m[6 + k] - m[k] + m[9 + k] - m[3 + k]) / (2 * STORY_H[s]); }
      ez[0] = ex[1] * ey[2] - ex[2] * ey[1]; ez[1] = ex[2] * ey[0] - ex[0] * ey[2]; ez[2] = ex[0] * ey[1] - ex[1] * ey[0]; const l = 1 / (Math.hypot(...ez) || 1); for (let k = 0; k < 3; k++) ez[k] *= l;
      const pk = f.peak[s], H = 3.0; for (let k = 0; k < 3; k++) p[k] = (m[k] + m[3 + k]) / 2;
      if (pk > 0.017) { this.wallParts.hide(i); this.heaps.set(this.heaps.next(), ex, 6.6, ey, 1, ez, 1, p[0], p[1], p[2]); } else { this.wallParts.set(i, ex, 6.6, ey, H, ez, 0.13, p[0] + ey[0] * H / 2, p[1] + ey[1] * H / 2, p[2] + ey[2] * H / 2); this.wallParts.damage(i, Math.min(1, Math.max(0, pk - 0.002) * 90), 0, 0); } i++;
    }
    this.wallParts.flush(); this.heaps.end();
  }
  setCutaway(on) { shared.uCut.value = on ? 1 : 0; this.skin.visible = this.inside.visible = !on; this.slabMat.transparent = on; this.slabMat.opacity = on ? 0.2 : 1; this.slabMat.depthWrite = !on; this.slabs.castShadow = !on; this.slabMat.needsUpdate = true; }
  dispose() { this.group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); } }); }
}
export { UNIT, LOOK };
