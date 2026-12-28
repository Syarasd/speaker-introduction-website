// Interiors that can be entered: the furnished 15th-floor room with its corridor, and the lobby.
import * as THREE from 'three';
import { ROOM, ROOM_ITEMS } from '../physics/furniture.js';
import { B, PANELS_PER_FLOOR } from '../physics/building.js';
import { makePose, panelPose, panelNodes } from '../physics/pose.js';
import { Kit, SURF as S } from './kit.js';
import { surfaceMaterial } from './materials.js';
import { furnitureGeometry } from './furnishings.js';

export class Rooms {
  constructor() {
    this.group = new THREE.Group(); this.mat = surfaceMaterial({ side: THREE.DoubleSide }); this.plain = surfaceMaterial({});
    this.room = new THREE.Group(); this.room.matrixAutoUpdate = false; this.group.add(this.room); this.shell(); this.lobby();
    this.items = ROOM_ITEMS.map((it) => { const m = new THREE.Mesh(furnitureGeometry(it.type), this.plain); m.castShadow = m.receiveShadow = true; this.room.add(m); return m; });
    this.pose = makePose(); this.nodes = panelNodes((ROOM.level - 1) * PANELS_PER_FLOOR + ROOM.panel); this.m = new THREE.Matrix4(); this.x = new THREE.Vector3(); this.y = new THREE.Vector3(); this.z = new THREE.Vector3();
    this.lights = []; const L = (x, y, z, c, i, d) => { const l = new THREE.PointLight(c, i, d, 1.8); l.position.set(x, y, z); this.room.add(l); this.lights.push(l); return l; }; L(1.9, 2.5, 3.4, '#ffdcae', 7, 8); L(1.2, 2.5, ROOM.d + ROOM.corridor / 2, '#ffe2bd', 9, 9);
    this.swing = [0, 0, 0, 0];
  }
  shell() { // local coordinates of the room: x along the hotel, z from the window to the corridor, floor at y = 0
    const { w, d, h, bathD, bathW, corridor: c } = ROOM, far = d + c, mid = d + c / 2, dh = Math.min(2.41, h + 0.2 - B.beamD), k = new Kit(), wall = '#d9cfbb', warm = '#c9b694', trim = '#7b5a3c';
    k.quad([0, 0.006, d], [w, 0.006, d], [w, 0.006, 0], [0, 0.006, 0], '#8a7a66', S.CARPET); k.quad([-9, 0.006, far], [13, 0.006, far], [13, 0.006, d], [-9, 0.006, d], '#7c4b3c', S.CARPET);
    k.quad([0, h, 0], [w, h, 0], [w, h, d], [0, h, d], '#e9e5da', S.PLASTER); k.quad([-9, h - 0.35, d], [13, h - 0.35, d], [13, h - 0.35, far], [-9, h - 0.35, far], '#e6e1d5', S.PLASTER);
    k.box(-0.01 + 0.03, h / 2, d / 2, 0.05, h, d, warm, S.PLASTER); k.box(w - 0.02, h / 2, d / 2, 0.05, h, d, wall, S.PLASTER);
    k.box(0.06, 0.65, 2.75, 0.06, 1.3, 2.9, trim, S.WOOD); for (let i = 0; i < 6; i++) k.box(0.095, 0.65, 1.5 + i * 0.5, 0.012, 1.3, 0.02, '#5d432c', S.WOOD); k.box(0.07, 1.95, 2.75, 0.03, 0.75, 1.25, '#3f3b36', S.PAINT); k.box(0.09, 1.95, 2.75, 0.012, 0.66, 1.16, '#c7a878', S.FABRIC); k.box(0.097, 1.86, 2.55, 0.012, 0.26, 0.6, '#8f4a30', S.FABRIC); k.box(0.097, 2.05, 3.0, 0.012, 0.2, 0.4, '#48625f', S.FABRIC);
    // window wall seen from inside, curtains on a rail
    k.box(0.45, h / 2, 0.02, 0.9, h, 0.1, wall, S.PLASTER); k.box(w / 2, (dh + h) / 2, 0.02, w, h - dh, 0.12, wall, S.PLASTER); k.bar([0.1, dh + 0.03, 0.28], [w - 0.1, dh + 0.03, 0.28], 0.015, '#a58652'); for (let i = 0; i < 9; i++) { k.box(0.42 + i * 0.075, dh / 2 + 0.02, 0.27 + (i % 2) * 0.05, 0.07, dh, 0.035, '#b7a488', S.FABRIC, { shade: { nz: i % 2 ? 0.8 : 1, pz: i % 2 ? 0.8 : 1 } }); if (i < 6) k.box(w - 0.12 - i * 0.075, dh / 2 + 0.02, 0.27 + (i % 2) * 0.05, 0.07, dh, 0.035, '#b7a488', S.FABRIC, { shade: { pz: i % 2 ? 0.8 : 1 } }); }
    // bathroom block with door, entrance door, wardrobe niche
    k.box(bathW / 2, h / 2, d - bathD / 2, bathW, h, bathD, wall, S.PLASTER); k.box(bathW + 0.012, 1.03, d - 1.3, 0.03, 2.06, 0.82, '#8a6746', S.WOOD); k.box(bathW + 0.035, 1.0, d - 1.62, 0.05, 0.03, 0.12, '#a58652', S.METAL);
    k.box(bathW + 0.05, h / 2, d - 0.03, 0.3, h, 0.1, wall, S.PLASTER); k.box(w - 0.4, h / 2, d - 0.03, 0.8, h, 0.1, wall, S.PLASTER); k.box((bathW + w) / 2 - 0.1, (2.1 + h) / 2, d - 0.03, w - bathW - 0.75, h - 2.1, 0.1, wall, S.PLASTER);
    k.push(bathW + 0.2, 0, d - 0.02, -1.25); k.box(0.42, 1.03, 0, 0.84, 2.06, 0.045, '#7a5638', S.WOOD); k.box(0.74, 1.0, -0.04, 0.12, 0.03, 0.05, '#a58652', S.METAL); k.pop();
    // ceiling light, skirting, socket plates
    k.cyl(1.9, h - 0.12, 3.4, 0.24, h - 0.02, 0.24, '#f2e6c9', S.GLOW, 24); for (const z of [0.5, 2.6, 4.2]) k.box(w - 0.05, 0.05, z, 0.02, 0.1, 1.6, trim, S.WOOD);
    // corridor: walls, doors along both sides, lamps, artwork, end window glow
    k.box(-4.5 + bathW / 2 - 0.45, h / 2, d - 0.03, 8.1 + 0.9 + bathW - 0.0, h, 0.1, '#d3c7b0', S.PLASTER); k.box(w + 4.6, h / 2, d - 0.03, 9.3, h, 0.1, '#d3c7b0', S.PLASTER); k.box(2, h / 2, far, 22, h, 0.1, '#d3c7b0', S.PLASTER); for (const [y, c, t] of [[0.09, trim, 0.18], [0.95, trim, 0.06]]) { k.box(2, y, far - 0.06, 22, t, 0.03, c, S.WOOD); k.box(w + 4.6, y, d + 0.03, 9.3, t, 0.03, c, S.WOOD); k.box(-4.5, y, d + 0.03, 9, t, 0.03, c, S.WOOD); }
    for (let i = -2; i <= 3; i++) { const x = i * w + w - 1.15; k.box(x, 1.05, far - 0.07, 0.98, 2.14, 0.05, '#5d432c', S.WOOD); k.box(x, 1.03, far - 0.1, 0.84, 2.04, 0.04, '#7a5638', S.WOOD); k.box(x + 0.34, 1.0, far - 0.14, 0.12, 0.03, 0.05, '#a58652', S.METAL); k.box(x + 0.72, 1.6, far - 0.07, 0.16, 0.12, 0.02, '#a58652', S.METAL); if (i !== 0) { k.box(x, 1.05, d + 0.04, 0.98, 2.14, 0.05, '#5d432c', S.WOOD); k.box(x, 1.03, d + 0.07, 0.84, 2.04, 0.04, '#7a5638', S.WOOD); } k.cyl(x - 1.6, 1.85, far - 0.1, 0.07, 2.1, 0.1, '#f0dcb2', S.GLOW, 12); k.cyl(x - 1.6, h - 0.42, mid, 0.14, h - 0.36, 0.14, '#f4e9d0', S.GLOW, 18); }
    const m = new THREE.Mesh(k.geometry(), this.mat); m.receiveShadow = true; m.castShadow = false; this.room.add(m);
    // hanging lamp over the corner table: a real pendulum driven by the floor
    const p = new Kit(); p.bar([0, 0, 0], [0, -0.85, 0], 0.006, '#4a4136'); p.cyl(0, -1.12, 0, 0.19, -0.85, 0.09, '#e7cf9b', S.GLOW, 20, false); this.pendant = new THREE.Mesh(p.geometry(), this.mat); this.pendant.position.set(w - 1, h, 0.95); this.room.add(this.pendant);
  }
  lobby() { // fixed parts of the lobby stand on the ground; the loose furniture is part of the rigid-body world
    const k = new Kit(), stone = '#c9beac', { x0, x1, entranceX: ex, roomDepth: rd, corridor: cw } = B, H = B.storyH[0] - 0.5, D = 2 * rd + cw, wide = Math.min(7, B.coreW - 0.5);
    for (const [a, b, c, e] of B.outline) k.quad([Math.max(a, x0 + 0.4), 0.02, Math.min(e, B.depth - 0.4)], [Math.min(c, x1 - 0.4), 0.02, Math.min(e, B.depth - 0.4)], [Math.min(c, x1 - 0.4), 0.02, Math.max(b, 0.4)], [Math.max(a, x0 + 0.4), 0.02, Math.max(b, 0.4)], stone, S.GLOSS);
    for (let x = x0; x < x1; x += 2.5) k.quad([x, 0.023, D - 0.4], [x + 0.03, 0.023, D - 0.4], [x + 0.03, 0.023, 0.4], [x, 0.023, 0.4], '#a3988a', S.PAINT); for (let z = 0.4; z < D; z += 2.5) k.quad([x0 + 0.4, 0.023, z + 0.03], [x1 - 0.4, 0.023, z + 0.03], [x1 - 0.4, 0.023, z], [x0 + 0.4, 0.023, z], '#a3988a', S.PAINT);
    const rug = (a, b) => { a = Math.max(a, x0 + 0.6); b = Math.min(b, x1 - 0.6); const e = Math.min(6.4, rd - 0.6); if (b - a > 1.5) k.quad([a, 0.026, e], [b, 0.026, e], [b, 0.026, 1.3], [a, 0.026, 1.3], '#7c4b3c', S.CARPET); }; rug(ex - 16.25, ex - 7.65); rug(ex + 7.95, ex + 16.75);
    k.push(ex - 26.25, 0, rd - 7); const s = wide / 7;
    k.soft(26.3, 0.56, 6.1, 6.2 * s, 1.12, 0.75, 0.03, '#6b4c33', S.WOOD); k.soft(26.3, 1.14, 6.05, 6.4 * s, 0.06, 0.95, 0.02, '#3c3a38', S.GLOSS); for (let i = 0; i < 14; i++) k.box(26.3 + (i - 6.5) * 0.447 * s, 0.56, 5.715, 0.05, 1.0, 0.03, '#8a6746', S.WOOD); for (const x of [-1.7, 0.1, 1.9]) { k.box(26.3 + x * s, 1.36, 6.2, 0.46, 0.3, 0.03, '#17191a', S.GLOSS); k.box(26.3 + x * s, 1.2, 6.2, 0.12, 0.08, 0.1, '#2a2c2d', S.DARK); }
    k.box(26.3, H / 2 + 0.1, 7.35, wide, H, 0.12, '#7a5638', S.WOOD); for (let i = 0; i < 17; i++) k.box(26.3 + (i - 8) * 0.41 * s, H / 2 + 0.1, 7.28, 0.06, H, 0.05, '#5d432c', S.WOOD); for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++) k.box(26.3 + (i - 4) * 0.52 * s, 1.7 + r * 0.42, 7.25, 0.4 * s, 0.3, 0.06, '#c2a878', S.PAINT);
    for (const x of [-1.9, 1.7]) { k.box(26.3 + x * s, 1.2, 6.86 + cw, 1.5 * s, 2.4, 0.08, '#8d8f8e', S.METAL); k.box(26.3 + x * s, 1.2, 6.81 + cw, 0.02, 2.4, 0.03, '#3a3c3c', S.DARK); } k.pop();
    const m = new THREE.Mesh(k.geometry(), this.mat); m.receiveShadow = true; this.group.add(m); this.lobbyMesh = m;
    this.lobbyLights = [[-12.25, 4], [0, 4.4], [12.25, 4]].map(([x, z]) => { const l = new THREE.PointLight('#ffe1b8', 26, 17, 1.7); l.position.set(Math.max(x0 + 2, Math.min(x1 - 2, ex + x)), Math.min(3.7, H - 1), z * rd / 7); this.group.add(l); return l; });
  }
  update(X, data, alive, dt, G) {
    this.room.visible = alive; const P = panelPose(X, ...this.nodes, this.pose);
    // local origin: the room's corner at the floor, 3.75 m-wide west half of the bay starting at its first joint
    const o = [0, 1, 2].map((k) => P.p[k] - P.ex[k] * (ROOM.span / 2 - ROOM.u) + P.ey[k] * 0.1 - P.ez[k] * ROOM.d / 2); this.m.makeBasis(this.x.fromArray(P.ex), this.y.fromArray(P.ey), this.z.fromArray(P.ez)); this.m.setPosition(o[0], o[1], o[2]); this.room.matrix.copy(this.m); this.room.matrixWorldNeedsUpdate = true;
    if (!alive) return; this.items.forEach((it, i) => { const k = i * 7; it.position.set(data[k], data[k + 1], data[k + 2]); it.quaternion.set(data[k + 3], data[k + 4], data[k + 5], data[k + 6]); });
    void dt; void G;
  }
  setLights(room, lobby) { this.lights.forEach((l) => (l.visible = room)); this.lobbyLights.forEach((l) => (l.visible = lobby)); }
  dispose() { this.group.traverse((o) => { if (o.isMesh && !this.items.includes(o)) o.geometry.dispose(); }); }
}
