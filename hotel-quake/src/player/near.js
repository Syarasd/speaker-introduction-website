// The inside of the hotel around the player: walls with doors, furnished rooms, the staircase. Only the storeys next to the
// player are built, from a fixed stock of parts.
import * as THREE from 'three';
import { B, STORIES, PER_FLOOR, PANELS_PER_FLOOR, SLAB_T } from '../physics/building.js';
import { STAIR } from '../physics/stairs.js';
import { ROOM, ROOM_ITEMS, FURNITURE } from '../physics/furniture.js';
import { Kit, SURF as S } from '../view/kit.js';
import { surfaceMaterial } from '../view/materials.js';
import { furnitureGeometry } from '../view/furnishings.js';
import { DOOR_H } from './world.js';
const M = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), P = new THREE.Vector3(), C = new THREE.Color();
class Stock { // many copies of one shape
  constructor(group, geo, mat, max) { this.mesh = new THREE.InstancedMesh(geo, mat, max); this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = true; this.mesh.count = 0; this.max = max; group.add(this.mesh); }
  start() { this.n = 0; } put(m, c) { if (this.n >= this.max) return; this.mesh.setMatrixAt(this.n, m); if (c) this.mesh.setColorAt(this.n, C.set(c)); this.n++; }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; }
}
const unitBox = (color, surf) => { const k = new Kit(); k.box(0, 0, 0, 1, 1, 1, color, surf); return k.geometry(); };
export class Near {
  constructor(app) {
    this.app = app; this.group = new THREE.Group(); this.group.visible = false; app.world.add(this.group); const plain = surfaceMaterial({ instanced: true }); this.wall = new Stock(this.group, unitBox('#ffffff', S.PLASTER), plain, 1500); this.wood = new Stock(this.group, unitBox('#7a5638', S.WOOD), plain, 700); this.trim = new Stock(this.group, unitBox('#6a4a30', S.WOOD), plain, 1500);
    this.door = new Stock(this.group, (() => { const k = new Kit(); k.box(0.44, 1.03, 0, 0.88, 2.06, 0.045, '#7a5638', S.WOOD); k.box(0.44, 1.03, 0.026, 0.62, 0.8, 0.01, '#8a6746', S.WOOD); for (const s of [-1, 1]) k.box(0.79, 1.0, s * 0.045, 0.12, 0.025, 0.05, '#a58652', S.METAL); return k.geometry(); })(), plain, 160);
    this.items = new Map(); this.items.max = 90; this.plainMat = plain; this.stairs = new Map(); this.spilled = new Set(); this.stairMat = surfaceMaterial({}); this.solid = [];
  }
  stock(type) { let s = this.items.get(type); if (!s) { const g = furnitureGeometry(type); s = new Stock(this.group, g, this.plainMat, 90); this.items.set(type, s); } return s; }
  /** One storey's stairs as a single shape, in the undisturbed building. */
  stair(s) {
    let m = this.stairs.get(s); if (m || !STAIR) return m; const T = STAIR.stories[s], k = new Kit(), st = '#a9a499', ed = '#6d6a63', w = STAIR.wide; for (const f of T.flights) { const n = Math.max(6, Math.round((f.y1 - f.y0) / 0.175)), d = (f.z1 - f.z0) / n, h = (f.y1 - f.y0) / n, x = STAIR.cx + f.side * (w / 2 + 0.04); for (let i = 0; i < n; i++) { k.box(x, f.y0 + h * (i + 0.5), f.z0 + d * (i + 0.5), w, h, Math.abs(d) + 0.02, st, S.CONCRETE); k.box(x, f.y0 + h * (i + 1) - 0.01, f.z0 + d * (i + 0.04), w, 0.02, 0.05, ed, S.METAL); } const L = Math.hypot(f.z1 - f.z0, f.y1 - f.y0); k.push(x, (f.y0 + f.y1) / 2 - 0.13, (f.z0 + f.z1) / 2, 0, -Math.atan2(f.y1 - f.y0, f.z1 - f.z0)); k.box(0, 0, 0, w, 0.16, L, st, S.CONCRETE); k.pop(); k.bar([STAIR.cx + f.side * 0.03, f.y0 + 0.95, f.z0], [STAIR.cx + f.side * 0.03, f.y1 + 0.95, f.z1], 0.022, '#4d5254', S.METAL, 6); for (let i = 0; i <= 5; i++) { const t = i / 5; k.bar([STAIR.cx + f.side * 0.03, f.y0 + (f.y1 - f.y0) * t, f.z0 + (f.z1 - f.z0) * t], [STAIR.cx + f.side * 0.03, f.y0 + (f.y1 - f.y0) * t + 0.95, f.z0 + (f.z1 - f.z0) * t], 0.012, '#4d5254', S.METAL, 4); } }
    for (let i = 1; i < T.n; i++) { const y = (i * T.H) / T.n, z0 = i % 2 ? STAIR.zb : STAIR.zs - STAIR.strip * 0.96, z1 = i % 2 ? STAIR.ze : STAIR.zs; k.box(STAIR.cx, y - 0.09, (z0 + z1) / 2, STAIR.x1 - STAIR.x0, 0.18, z1 - z0, st, S.CONCRETE); }
    m = new THREE.Mesh(k.geometry(), this.stairMat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); this.stairs.set(s, m); return m;
  }
  /** Draws the storeys around the player. */
  update(world, eye, on) {
    this.group.visible = on; const H = this.app.hotel; if (!on) { if (H.skip) { H.skip = null; H.skipStory = null; } return; } const s0 = world.storyAt(eye[1] - 0.8), out = eye[2] < -6 || eye[2] > B.depth + 6 || eye[0] < B.x0 - 6 || eye[0] > B.x1 + 6, list = out ? [0] : [s0, s0 - 1, s0 + 1].filter((s) => s >= 0 && s < STORIES);
    const all = [this.wall, this.wood, this.trim, this.door, ...this.items.values()]; for (const k of all) k.start(); H.skip ||= new Set(); H.skip.clear(); H.skipStory = new Set(out ? [] : list); const f = world.f; this.solid.length = 0;
    for (const s of list) for (const w of world.strips(s)) { if (w.id[0] === 'm') continue; if (w.id[0] === 'w') H.skip.add(w.ref.i); else H.skip.add('x' + H.extraWalls.indexOf(H.extraWalls.find((q) => q.story === s && q.cell === w.ref.cell && q.c === w.ref.c))); this.strip(w, eye, s); }
    // furniture of the rooms on the player's own storey
    if (!out && s0 > 0) B.panels.forEach((q, i) => { const p = (s0 - 1) * PANELS_PER_FLOOR + i; if (q.kind !== 'room' || !world.alive(p) || this.spilled.has(p) || (STAIR && i === STAIR.panel) || p === (ROOM.level - 1) * PANELS_PER_FLOOR + ROOM.panel) return; this.room(world, p, q, eye); });
    for (const k of this.items.values()) if (k.n === undefined) k.start(); for (const k of [this.wall, this.wood, this.trim, this.door, ...this.items.values()]) k.end();
    for (const [s, m] of this.stairs) m.visible = false; if (STAIR) for (const s of new Set([s0 - 1, s0, s0 + 1, ...(out ? [0] : [])])) { if (s < 0 || s >= STORIES) continue; const sh = world.stairShift(s), m = this.stair(s); if (!sh) { m.visible = false; continue; } const d = sh(0.5); m.visible = true; m.position.set(d[0], STAIR.stories[s].y + d[1], d[2]); } void f;
  }
  strip(w, eye, s) {
    const ex = [w.b[0] - w.a[0], w.b[1] - w.a[1], w.b[2] - w.a[2]], L = Math.hypot(...ex), H = w.y1 - w.y0; if (L < 0.5 || H < 0.5) return; X.set(ex[0] / L, ex[1] / L, ex[2] / L); Z.crossVectors(X, Y.set(0, 1, 0)).normalize(); Y.crossVectors(Z, X); const t = w.t * 2, col = w.ref?.core ? '#cfc6b4' : w.ref?.corridor ? '#d3c7b0' : '#d9cfbb', put = (stock, u0, u1, y0, y1, th, c, off = 0) => { const lu = u1 - u0, lh = y1 - y0; if (lu < 0.02 || lh < 0.02) return; P.set(w.a[0], w.a[1], w.a[2]).addScaledVector(X, (u0 + u1) / 2).addScaledVector(Y, (y0 + y1) / 2).addScaledVector(Z, off); M.makeBasis(X.clone().multiplyScalar(lu), Y.clone().multiplyScalar(lh), Z.clone().multiplyScalar(th)).setPosition(P); stock.put(M, c); };
    let u = 0.32; const end = L - 0.32; for (const d of [...w.doors].sort((a, b) => a.at - b.at)) { const c = d.at * L, a = c - d.w / 2, b = c + d.w / 2; put(this.wall, u, a, 0, H, t, col); put(this.trim, u, a, 0, 0.1, t + 0.03, '#ffffff'); put(this.wall, a, b, d.h, H, t, col); for (const x of [a, b]) put(this.wood, x - 0.035, x + 0.035, 0, d.h, t + 0.05, '#ffffff'); put(this.wood, a, b, d.h - 0.06, d.h, t + 0.05, '#ffffff'); u = b;
      if (d.h === DOOR_H && !d.open) { P.set(w.a[0], w.a[1], w.a[2]).addScaledVector(X, a + 0.04); const dist = Math.hypot(P.x - eye[0], P.z - eye[2]), an = -(0.25 + 1.45 * Math.max(0, Math.min(1, (3.2 - dist) / 1.6))) * (w.ref.i % 2 ? 1 : -1), cx = X.clone().multiplyScalar(Math.cos(an)).addScaledVector(Z, Math.sin(an)), cz = new THREE.Vector3().crossVectors(cx, Y); M.makeBasis(cx, Y, cz).setPosition(P); this.door.put(M); } }
    put(this.wall, u, end, 0, H, t, col); put(this.trim, u, end, 0, 0.1, t + 0.03, '#ffffff'); void s;
  }
  room(world, p, q, eye) {
    const X0 = this.app.Xi, n = world.nodesOf(p), at = (i, k) => X0[n[i] * 3 + k]; const cx = (at(0, 0) + at(3, 0)) / 2, cz = (at(0, 2) + at(3, 2)) / 2; if (Math.hypot(cx - eye[0], cz - eye[2]) > 17) return; const across = q.wing, W = across ? q.d : q.w, D = across ? q.w : q.d, two = W >= 5.8; const o = [at(0, 0), at(0, 1), at(0, 2)], ux = [0, 1, 2].map((k) => (at(1, k) - at(0, k)) / q.w), uz = [0, 1, 2].map((k) => (at(2, k) - at(0, k)) / q.d);
    // x runs along the corridor, z from the window to the corridor
    const flip = across ? q.ix % 3 !== 0 : q.iz === 2; for (let half = 0; half < (two ? 2 : 1); half++) { const w = W / (two ? 2 : 1), mirror = half === 1; for (const it of ROOM_ITEMS) { if (it.z > ROOM.d - 0.2 || it.x < 0 || it.x > ROOM.w) continue; const F = FURNITURE[it.type]; if (['bottle', 'book', 'phone', 'vase', 'bin'].includes(F.name)) continue; let lx = Math.min(w - 0.25, it.x > 2.2 ? it.x + w - ROOM.w : it.x), lz = Math.min(D - 0.3, it.z), yaw = it.yaw || 0; if (mirror) { lx = w - lx; yaw = -yaw; } lx += half * w; if (flip) { lz = D - lz; yaw = Math.PI - yaw; } const a = across ? lz : lx, b = across ? lx : lz; if (across) yaw = Math.PI / 2 - yaw; const c = Math.cos(yaw), s = Math.sin(yaw); X.set(ux[0] * c - uz[0] * s, ux[1] * c - uz[1] * s, ux[2] * c - uz[2] * s); Z.set(ux[0] * s + uz[0] * c, ux[1] * s + uz[1] * c, ux[2] * s + uz[2] * c); Y.crossVectors(Z, X); P.set(o[0] + ux[0] * a + uz[0] * b, o[1] + ux[1] * a + uz[1] * b + (it.y || 0) + F.size[1] / 2, o[2] + ux[2] * a + uz[2] * b); M.makeBasis(X, Y, Z).setPosition(P); const k = this.stock(it.type); if (k.n === undefined) k.start(); k.put(M, '#ffffff'); if (F.size[1] > 0.25 && F.mass > 6) { const m = Math.hypot(X.x, X.z) || 1; this.solid.push({ p, name: F.name, x: P.x, y: P.y, z: P.z, c: X.x / m, s: X.z / m, hx: F.size[0] / 2, hy: F.size[1] / 2, hz: F.size[2] / 2 }); } } }
  }
  dispose() { this.group.removeFromParent(); this.group.traverse((o) => o.geometry?.dispose()); }
}
void PER_FLOOR; void SLAB_T;
