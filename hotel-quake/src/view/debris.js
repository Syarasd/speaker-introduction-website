// Draws every rigid body the simulation creates: broken concrete, facade pieces, cars, furniture, roof items.
import * as THREE from 'three';
import { KIND, slabShapes, PANEL_SIZE, rockShapes } from '../physics/shapes.js';
import { SLAB_T } from '../physics/model.js';
import { MAXU } from '../physics/limits.js';
import { Kit, SURF as S } from './kit.js';
import { surfaceMaterial } from './materials.js';
import { carGeometry } from './cars.js';
import { furnitureGeometry } from './furnishings.js';
import { Pieces } from './pieces.js';

const rnd = (seed) => { let s = seed * 12.9898 + 4.1414; return () => { s = Math.sin(s) * 43758.5453; s -= Math.floor(s); return s; }; };
const REBAR = '#6a4a36', AGG = '#aaa69c';

/** Block with rough broken ends along x, unit size, bars sticking out of the break. */
function blockGeo(seed, bars = true, color = '#bdb7a9') {
  const k = new Kit(), r = rnd(seed), ring = [[-0.5, -0.5], [0, -0.5], [0.5, -0.5], [0.5, 0], [0.5, 0.5], [0, 0.5], [-0.5, 0.5], [-0.5, 0]], N = ring.length, xs = [-0.5, -0.17, 0.17, 0.5];
  const c = new THREE.Color(color), a = new THREE.Color(AGG), C = [c.r, c.g, c.b], A = [a.r, a.g, a.b];
  const R = xs.map((x, i) => ring.map(([y, z]) => { const end = i === 0 || i === 3, chip = end && r() < 0.4 ? 0.86 : 1; return [end ? x - Math.sign(x) * r() * 0.16 : x, y * chip, z * chip]; }));
  for (let i = 0; i < 3; i++) for (let j = 0; j < N; j++) { const q = (j + 1) % N; k.tri(R[i][j], R[i + 1][j], R[i + 1][q], C, S.CONCRETE); k.tri(R[i][j], R[i + 1][q], R[i][q], C, S.CONCRETE); }
  for (const [i, s] of [[0, -1], [3, 1]]) { const m = [s * (0.4 - r() * 0.1), (r() - 0.5) * 0.3, (r() - 0.5) * 0.3]; for (let j = 0; j < N; j++) { const q = (j + 1) % N; if (s < 0) k.tri(m, R[i][j], R[i][q], A, S.STONE); else k.tri(m, R[i][q], R[i][j], A, S.STONE); }
    if (bars) for (const [y, z] of [[-0.36, -0.36], [0.36, -0.36], [0.36, 0.36], [-0.36, 0.36], [0, -0.38]]) { const L = 0.1 + r() * 0.2, by = (r() - 0.5) * 0.5, bz = (r() - 0.5) * 0.5, p = [s * 0.36, y, z], q = [s * (0.5 + L * 0.5), y + by * 0.25, z + bz * 0.25]; k.bar(p, q, 0.016, REBAR, S.METAL, 3); k.bar(q, [s * (0.5 + L), y + by, z + bz], 0.016, REBAR, S.METAL, 3); } }
  return k.geometry();
}
function slabGeo(s, seed) {
  const k = new Kit(), r = rnd(seed), h = SLAB_T / 2, top = '#8b7f70', bot = '#d5d1c7', P = [];
  const n = s.poly.length;
  for (let i = 0; i < n; i++) { const a = s.poly[i], b = s.poly[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(L / 0.8)); for (let j = 0; j < m; j++) { const t = j / m, w = j ? (r() - 0.3) * 0.1 : 0.02; const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, l = Math.hypot(x, z) || 1; P.push([x - (x / l) * w, z - (z / l) * w]); } }
  const t = new THREE.Color(top), b = new THREE.Color(bot), g = new THREE.Color(AGG), T = [t.r, t.g, t.b], B = [b.r, b.g, b.b], Gc = [g.r, g.g, g.b];
  for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], u = 0.97; k.tri([0, h, 0], [q[0] * u, h, q[1] * u], [p[0] * u, h, p[1] * u], T, S.CONCRETE); k.tri([0, -h, 0], [p[0], -h, p[1]], [q[0], -h, q[1]], B, S.PLASTER); k.tri([p[0] * u, h, p[1] * u], [q[0] * u, h, q[1] * u], [q[0], -h, q[1]], Gc, S.STONE); k.tri([p[0] * u, h, p[1] * u], [q[0], -h, q[1]], [p[0], -h, p[1]], Gc, S.STONE);
    if (r() < 0.45) { const x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2, l = Math.hypot(x, z) || 1, o = 0.18 + r() * 0.35, y = r() < 0.5 ? -0.05 : 0.05, d = [x / l, z / l], w = (r() - 0.5) * 0.5; const e = [x + d[0] * o * 0.6, y + w * 0.1, z + d[1] * o * 0.6]; k.bar([x - d[0] * 0.05, y, z - d[1] * 0.05], e, 0.009, REBAR, S.METAL, 3); k.bar(e, [x + d[0] * o, y + w * 0.4, z + d[1] * o], 0.009, REBAR, S.METAL, 3); } }
  return k.geometry();
}
function plateGeo(w, d, seed) { const s = { poly: [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]] }; return slabGeo(s, seed); }
function rockGeo(pts, seed) { // hull drawn as a faceted ball through the collision points' radii
  const k = new Kit(), r = rnd(seed), g = new THREE.IcosahedronGeometry(0.5, 1), p = g.attributes.position, c = new THREE.Color(AGG), C = [c.r, c.g, c.b], v = new THREE.Vector3(), map = new Map(); void pts;
  const at = (i) => { v.fromBufferAttribute(p, i); const key = v.toArray().map((q) => q.toFixed(3)).join(); if (!map.has(key)) map.set(key, 0.72 + r() * 0.42); const s = map.get(key); return [v.x * s * 1.1, v.y * s * 0.85, v.z * s]; };
  for (let i = 0; i < p.count; i += 3) k.tri(at(i), at(i + 1), at(i + 2), C, S.STONE); return k.geometry();
}
function wallGeo(L, seed) { const k = new Kit(); k.add(k); const b = new Kit(); const r = rnd(seed); const c = new THREE.Color(L.wall), a = new THREE.Color(AGG), C = [c.r, c.g, c.b], A = [a.r, a.g, a.b], P = []; const edge = (x0, y0, x1, y1, n) => { for (let i = 0; i < n; i++) { const t = i / n; P.push([x0 + (x1 - x0) * t + (i ? (r() - 0.5) * 0.05 : 0), y0 + (y1 - y0) * t + (i ? (r() - 0.5) * 0.12 : 0)]); } }; edge(-0.5, -0.5, 0.5, -0.5, 6); edge(0.5, -0.5, 0.5, 0.5, 3); edge(0.5, 0.5, -0.5, 0.5, 6); edge(-0.5, 0.5, -0.5, -0.5, 3);
  for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; b.tri([0, 0, 0.5], [p[0], p[1], 0.5], [q[0], q[1], 0.5], C, S.PLASTER); b.tri([0, 0, -0.5], [q[0], q[1], -0.5], [p[0], p[1], -0.5], C, S.PLASTER); b.tri([p[0], p[1], 0.5], [p[0], p[1], -0.5], [q[0], q[1], -0.5], A, S.STONE); b.tri([p[0], p[1], 0.5], [q[0], q[1], -0.5], [q[0], q[1], 0.5], A, S.STONE); } return b.geometry(); }
function balconyGeo(L) { const k = new Kit(); k.box(0, 0, 0, 1, 1, 1, L.trim, S.CONCRETE); if (L.solid) k.box(0, 2.4, -0.46, 1, 3.8, 0.075, L.rail, S.PLASTER); else { k.bar([-0.49, 6.6, -0.46], [0.49, 6.6, -0.46], 0.02, L.rail); for (const x of [-0.48, 0, 0.48]) k.bar([x, 0.4, -0.46], [x, 6.6, -0.46], 0.008, L.rail); } return k.geometry(); }

export function fixtureGeometry(kind, size) {
  const k = new Kit(), [w, h, d] = size;
  if (kind === KIND.SIGN) {
    k.box(0, -h / 2 + 0.1, 0, w, 0.12, 0.12, '#55524c', S.METAL); k.box(0, h / 2 - 0.5, 0.12, w, 0.08, 0.08, '#55524c', S.METAL);
    for (let i = 0; i <= 8; i++) { const x = -w / 2 + (i * w) / 8; k.bar([x, -h / 2 - 0.95, 0.1], [x, h / 2 - 0.4, 0.12], 0.045, '#55524c'); k.bar([x, -h / 2 - 0.95, 1.4], [x, h / 2 - 0.6, 0.14], 0.035, '#55524c'); }
    letters(k, 'HOTEL PALOMA', -w / 2 + 0.4, -h / 2 + 0.45, -0.16, w - 0.8, 2.3, 0.24, '#8e2f1f');
  } else if (kind === KIND.CANOPY) {
    k.box(0, 0, 0, w, h, d, '#d8d3c6', S.PLASTER); k.box(0, 0, -d / 2 - 0.03, w + 0.06, h + 0.1, 0.06, '#5a4a38', S.WOOD); k.box(0, -h / 2 - 0.02, 0, w - 0.4, 0.04, d - 0.4, '#e9e4d8', S.PAINT);
    for (const x of [-w / 2 + 0.5, w / 2 - 0.5]) { k.box(x, -h / 2 - 1.79, -d / 2 + 0.55, 0.3, 3.58, 0.3, '#c9c3b6', S.CONCRETE); k.box(x, -h / 2 - 3.45, -d / 2 + 0.55, 0.42, 0.25, 0.42, '#8b8780', S.STONE); }
    letters(k, 'PALOMA', -2.1, 0.22, -d / 2 - 0.12, 4.2, 0.72, 0.09, '#8e2f1f');
  } else { // roof plant
    const big = w > 5; k.box(0, 0, 0, w, h, d, big ? '#c9c2b3' : '#b9bbb8', big ? S.PLASTER : S.METAL);
    if (big) { k.box(0, h / 2 + 0.06, 0, w + 0.3, 0.12, d + 0.3, '#a8a295', S.CONCRETE); k.box(-w / 2 + 1.2, -0.45, -d / 2 - 0.02, 1, h - 0.95, 0.06, '#6f6a60', S.PAINT); for (let i = 0; i < 6; i++) k.box(1.2, -0.3 + i * 0.16, -d / 2 - 0.02, 1.6, 0.05, 0.08, '#77746c', S.METAL); }
    else { for (let i = 0; i < 5; i++) k.box(0, -h * 0.3 + i * h * 0.14, -d / 2 - 0.012, w * 0.86, h * 0.05, 0.03, '#6d706e', S.METAL); k.cyl(0, h / 2, 0, Math.min(w, d) * 0.34, h / 2 + 0.12, Math.min(w, d) * 0.34, '#7b7e7b', S.METAL, 14); }
  }
  return k.geometry();
}
/** Block letters built from strokes: readable signage without a font file. Drawn on the -z face, reading right for a viewer at -z. */
const GLYPH = { H: ['0012', '1012', '0111'], O: ['0002', '1012', '0010', '0212'], T: ['5052', '0212'], E: ['0002', '0010', '0111', '0212'], L: ['0002', '0010'], P: ['0002', '0212', '0111', '1112'], A: ['0002', '1012', '0212', '0111'], M: ['0002', '1012', '0251', '5112'] };
function letters(k, text, x0, y0, z, width, h, depth, color) {
  const n = text.length, cw = width / (n - 0.25), w = cw * 0.68, t = h * 0.15, X = (c) => (c === '5' ? 0.5 : +c);
  [...text].forEach((ch, i) => { const g = GLYPH[ch]; if (!g) return; const ox = x0 + width - (i * cw) - w; // mirrored in x, because the viewer looks along +z
    for (const s of g) { const [a, b, c, d] = [X(s[0]), +s[1] / 2, X(s[2]), +s[3] / 2], xa = ox + (1 - a) * w, xb = ox + (1 - c) * w, ya = y0 + b * h, yb = y0 + d * h, L = Math.hypot(xb - xa, yb - ya), an = Math.atan2(yb - ya, xb - xa); k.push((xa + xb) / 2, (ya + yb) / 2, z, 0, 0, an); k.box(0, 0, 0, L + t, t, depth, color, S.PAINT); k.pop(); } });
}

class Pool {
  constructor(group, geo, mat, cap, damage) { this.group = group; this.cap = cap; this.n = 0; const g = geo; if (damage) { this.dmg = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); g.setAttribute('aDmg', this.dmg); } this.mesh = new THREE.InstancedMesh(g, mat, cap); this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(this.mesh); }
  take(seed) { if (this.n >= this.cap) return -1; const i = this.n++; this.mesh.count = this.n; this.mesh.instanceMatrix.array.fill(0, i * 16, i * 16 + 16); if (this.dmg) { this.dmg.array.set([0.55 + 0.3 * ((seed * 0.317) % 1), 0.3, 0.25 + 0.35 * ((seed * 0.713) % 1), (seed * 0.137) % 1], i * 4); this.dmg.needsUpdate = true; } return i; }
}

export class Bodies {
  constructor(look, carMat, app) {
    this.group = new THREE.Group(); this.look = look; const M = surfaceMaterial({ instanced: true, damage: true, old: look.solid }); this.mat = M; this.plain = surfaceMaterial({}); this.carMat = carMat;
    this.pools = {}; this.slot = new Array(MAXU).fill(null); this.cur = new Float32Array(MAXU * 7); this.prev = new Float32Array(MAXU * 7); this.count = 0; this.cars = []; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(); this.birth = new Float32Array(MAXU).fill(1e9); this.live = new Set();
    this.pieces = new Pieces(app); this.group.add(this.pieces.group); this.death = new Map(); this.t0 = 0; this.t1 = 0;
    this.make = { block: (v) => new Pool(this.group, blockGeo(v + 1), M, 900, true), beam: (v) => new Pool(this.group, blockGeo(v + 11, true, '#b5afa2'), M, 500, true), slab: (i) => new Pool(this.group, slabGeo(slabShapes[i], i + 1), M, 140, true), plate: (t) => new Pool(this.group, plateGeo(PANEL_SIZE[t][0] - 0.1, PANEL_SIZE[t][1] - 0.1, 70 + t), M, 200, true), rock: (v) => new Pool(this.group, rockGeo(rockShapes[v], v + 40), M, 260, true), wall: (v) => new Pool(this.group, wallGeo(look, v + 21), M, 700, true), balcony: () => new Pool(this.group, balconyGeo(look), M, 420, true) };
  }
  pool(key, v) { const k = key + v; return (this.pools[k] ||= this.make[key](v)); }
  spawn(ev) {
    const { id, kind, shape, size, seed } = ev; let P = null, scale = size, turn = false; const v3 = seed % 3;
    if (kind === KIND.BLOCK) P = this.pool('block', v3); else if (kind === KIND.BEAM) P = this.pool('beam', v3);
    else if (kind === KIND.COLUMN) { P = this.pool('block', v3); scale = [size[1], size[0], size[2]]; turn = true; }
    else if (kind === KIND.SLAB) { P = shape >= 0 ? this.pool('slab', shape) : this.pool('plate', PANEL_SIZE.reduce((k, [w, d], i) => (Math.abs(w - 0.1 - size[0]) + Math.abs(d - 0.1 - size[2]) < 0.02 ? i : k), 0)); scale = [1, 1, 1]; }
    else if (kind === KIND.ROCK) P = this.pool('rock', shape % 6); else if (kind === KIND.WALL) P = this.pool('wall', v3); else if (kind === KIND.BALCONY) P = this.pool('balcony', 0);
    const s = { id, kind, scale, turn, pool: P, index: P ? P.take(seed) : -1, mesh: null };
    if (kind === KIND.PIECE) { s.piece = true; this.pieces.add(ev, this.look); }
    else if (!P) {
      const geo = kind === KIND.CAR ? carGeometry(shape, this.cars.length) : kind === KIND.FURN ? furnitureGeometry(shape) : fixtureGeometry(kind, size);
      s.mesh = new THREE.Mesh(geo, kind === KIND.CAR ? this.carMat : this.plain); s.mesh.castShadow = s.mesh.receiveShadow = true; s.mesh.visible = false; s.size = size; if (kind === KIND.CAR) this.cars.push(s); this.group.add(s.mesh);
    }
    this.slot[id] = s; this.birth[id] = ev.t; this.live.add(id); this.count = Math.max(this.count, id + 1);
    const o = id * 7, q = ev.q || [0, 0, 0, 1]; this.cur.set([ev.x, ev.y, ev.z, ...q], o); this.prev.set([ev.x, ev.y, ev.z, ...q], o); if (ev.q) (this.seen ||= new Set()).add(id);
  }
  /** New snapshot: remember where moving bodies were and where they are now. */
  advance(moved) {
    for (const id of this.live) { const o = id * 7; for (let k = 0; k < 7; k++) this.prev[o + k] = this.cur[o + k]; }
    for (let i = 0; i < moved.length; i += 8) { const id = moved[i], o = id * 7, fresh = !this.seen?.has(id); for (let k = 0; k < 7; k++) this.cur[o + k] = moved[i + 1 + k]; if (fresh) { (this.seen ||= new Set()).add(id); for (let k = 0; k < 7; k++) this.prev[o + k] = this.cur[o + k]; } this.live.add(id); }
  }
  draw(alpha, crushed, time, rockX = 0, rockZ = 0) {
    time += 1e-4; // births are stored with fewer digits than the time
    const { m, q, p, s, prev: A, cur: B } = this, dirty = new Set();
    for (const id of this.live) {
      const S0 = this.slot[id]; if (!S0) continue; const o = id * 7; let still = true;
      const shown = this.birth[id] <= time + 0.02 && !(this.death.get(id) <= time) && B[o + 1] > -40;
      let f = Math.min(1, Math.max(0, alpha)); if (S0.piece && this.birth[id] > this.t0 && this.birth[id] <= time) f = Math.min(1, Math.max(0, (time - this.birth[id]) / Math.max(1e-4, this.t1 - this.birth[id]))); const ends = B[o + 1] < -40 && A[o + 1] > -40 && this.death.get(id) > time; if (ends) f = 0; const dq = A[o + 3] * B[o + 3] + A[o + 4] * B[o + 4] + A[o + 5] * B[o + 5] + A[o + 6] * B[o + 6], g = dq < 0 ? -f : f;
      p.set(A[o] + (B[o] - A[o]) * f, A[o + 1] + (B[o + 1] - A[o + 1]) * f, A[o + 2] + (B[o + 2] - A[o + 2]) * f);
      q.set(A[o + 3] * (1 - f) + B[o + 3] * g, A[o + 4] * (1 - f) + B[o + 4] * g, A[o + 5] * (1 - f) + B[o + 5] * g, A[o + 6] * (1 - f) + B[o + 6] * g).normalize();
      if (S0.piece) { const on = this.birth[id] <= time && !(this.death.get(id) <= time) && (ends || B[o + 1] > -40); if (on !== S0.on) { S0.on = on; this.pieces.show(id, on); } if (on) { POSE[0] = p.x; POSE[1] = p.y; POSE[2] = p.z; POSE[3] = q.x; POSE[4] = q.y; POSE[5] = q.z; POSE[6] = q.w; (S0.P ||= new Float32Array(7)).set(POSE); this.pieces.set(id, POSE, 0); } let same = true; for (let k = 0; k < 7; k++) if (Math.abs(A[o + k] - B[o + k]) > 1e-6) { same = false; break; } if (same && this.birth[id] <= time && !(this.death.get(id) > time)) this.live.delete(id); continue; }
      if (S0.mesh) { S0.shown = shown; S0.mesh.visible = shown && !S0.small; S0.mesh.position.copy(p); S0.mesh.quaternion.copy(q); continue; }
      if (S0.index < 0) continue;
      if (S0.turn) q.multiply(TURN);
      s.fromArray(S0.scale); if (!shown) s.setScalar(0); m.compose(p, q, s); m.toArray(S0.pool.mesh.instanceMatrix.array, S0.index * 16); dirty.add(S0.pool);
      for (let k = 0; k < 7; k++) if (Math.abs(A[o + k] - B[o + k]) > 1e-6) { still = false; break; }
      if (still && this.birth[id] <= time) this.live.delete(id);
    }
    for (const P of dirty) P.mesh.instanceMatrix.needsUpdate = true;
    this.cars.forEach((c, i) => { const k = crushed[i] / 250; c.mesh.scale.set(1 + k * 0.05, 1 - k * 0.62, 1 + k * 0.08); if (k > 0) c.mesh.position.y -= k * 0.31 * c.size[1]; else { const o = c.id * 7, B = this.cur; c.mesh.position.set(B[o], B[o + 1], B[o + 2]); c.mesh.quaternion.set(B[o + 3], B[o + 4], B[o + 5], B[o + 6]); q.set(-rockZ * 0.55, 0, rockX * 0.4, 1).normalize(); c.mesh.quaternion.premultiply(q); c.mesh.position.x += rockX * 0.3; c.mesh.position.z += rockZ * 0.3; } });
  }
  reset() { for (const k in this.pools) { const P = this.pools[k]; P.n = 0; P.mesh.count = 0; } for (const s of this.slot) if (s?.mesh) this.group.remove(s.mesh); this.slot.fill(null); this.live.clear(); this.seen = new Set(); this.cars = []; this.count = 0; this.birth.fill(1e9); this.death.clear(); }
  /** Pose of a piece as last drawn. */
  at(id) { const S = this.slot[id]; if (!S || (S.piece && !S.on)) return null; const o = S.P ? 0 : id * 7, B = S.P || this.cur; return { p: [B[o], B[o + 1], B[o + 2]], q: [B[o + 3], B[o + 4], B[o + 5], B[o + 6]] }; }
}
const POSE = new Float32Array(7);
const TURN = new THREE.Quaternion(0, 0, Math.SQRT1_2, Math.SQRT1_2);
