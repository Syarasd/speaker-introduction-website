// Small geometry kit: collects coloured boxes, cylinders and prisms into one BufferGeometry.
// Each vertex has a colour and a surface code that picks texture and roughness in the shared material.
import * as THREE from 'three';
export const SURF = { PAINT: 0, CONCRETE: 1, WOOD: 2, FABRIC: 3, METAL: 4, GLOSS: 5, PLASTER: 6, DARK: 7, GLOW: 8, CARPET: 9, STONE: 10 };
const C = new THREE.Color();
const rgb = (c) => { if (Array.isArray(c)) return c; C.set(c); return [C.r, C.g, C.b]; };

export class Kit {
  constructor() { this.p = []; this.n = []; this.c = []; this.s = []; this.m = new THREE.Matrix4(); this.nm = new THREE.Matrix3(); this.v = new THREE.Vector3(); this.stack = []; }
  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) { this.stack.push(this.m.clone()); const t = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')); t.setPosition(x, y, z); this.m.multiply(t); this.nm.getNormalMatrix(this.m); return this; }
  pop() { this.m.copy(this.stack.pop()); this.nm.getNormalMatrix(this.m); return this; }
  vert(x, y, z, nx, ny, nz, col, surf) {
    const v = this.v.set(x, y, z).applyMatrix4(this.m); this.p.push(v.x, v.y, v.z);
    v.set(nx, ny, nz).applyMatrix3(this.nm).normalize(); this.n.push(v.x, v.y, v.z); this.c.push(col[0], col[1], col[2]); this.s.push(surf);
  }
  tri(a, b, c, col, surf = 0, na, nb, nc) {
    if (!na) { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; na = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...na) || 1; na = na.map((k) => k / l); nb = nc = na; }
    this.vert(...a, ...na, col, surf); this.vert(...b, ...nb, col, surf); this.vert(...c, ...nc, col, surf);
  }
  quad(a, b, c, d, color, surf = 0) { const k = rgb(color); this.tri(a, b, c, k, surf); this.tri(a, c, d, k, surf); return this; }
  /** Box by centre and size. `shade` darkens given faces: { px, nx, py, ny, pz, nz } multipliers. skip: faces left out. */
  box(cx, cy, cz, w, h, d, color, surf = 0, { skip = '', shade = {} } = {}) {
    const k = rgb(color), x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    const f = (name, a, b, c, e) => { if (skip.includes(name)) return; const s = shade[name] ?? 1, q = s === 1 ? k : k.map((v) => v * s); this.tri(a, b, c, q, surf); this.tri(a, c, e, q, surf); };
    f('px', [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); f('nx', [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    f('py', [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); f('ny', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    f('pz', [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); f('nz', [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    return this;
  }
  /** Box by its minimum corner. */
  at(x, y, z, w, h, d, color, surf, opt) { return this.box(x + w / 2, y + h / 2, z + d / 2, w, h, d, color, surf, opt); }
  /** Box with bevelled edges, for things seen from close by. */
  soft(cx, cy, cz, w, h, d, r, color, surf = 0) {
    const k = rgb(color), X = [-w / 2, w / 2], Y = [-h / 2, h / 2], Z = [-d / 2, d / 2], N = 3;
    // six inset faces, twelve rounded edges, eight corners via a small sphere-swept grid
    const pt = (sx, sy, sz, nx, ny, nz) => [cx + (sx ? X[1] - r : X[0] + r) + nx * r, cy + (sy ? Y[1] - r : Y[0] + r) + ny * r, cz + (sz ? Z[1] - r : Z[0] + r) + nz * r];
    const faces = [[0, 1, 2], [1, 2, 0], [2, 0, 1]];
    for (const [a, b, c] of faces) for (const s of [0, 1]) {
      const g = []; const angs = []; for (let i = 0; i <= N; i++) angs.push((-1 + (2 * i) / N) * (Math.PI / 4));
      const grid = [...angs.map((t) => [0, t]).filter((q) => q[1] <= 0), ...angs.map((t) => [1, t]).filter((q) => q[1] >= 0)];
      const us = [[0, -Math.PI / 4], [0, 0], [1, 0], [1, Math.PI / 4]]; void grid;
      for (const [sb, tb] of us) { const row = []; for (const [sc, tc] of us) { const n = [0, 0, 0]; n[a] = s ? 1 : -1; n[b] = Math.tan(tb); n[c] = Math.tan(tc); const l = Math.hypot(...n); for (let q = 0; q < 3; q++) n[q] /= l; const sg = [0, 0, 0]; sg[a] = s; sg[b] = sb; sg[c] = sc; row.push([pt(...sg, ...n), n]); } g.push(row); }
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const q = s ? [g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]] : [g[i][j], g[i][j + 1], g[i + 1][j + 1], g[i + 1][j]]; this.tri(q[0][0], q[1][0], q[2][0], k, surf, q[0][1], q[1][1], q[2][1]); this.tri(q[0][0], q[2][0], q[3][0], k, surf, q[0][1], q[2][1], q[3][1]); }
    }
    return this;
  }
  /** Cylinder or cone frustum along y from y0 to y1. */
  cyl(cx, y0, cz, r0, y1, r1, color, surf = 0, seg = 12, caps = true) {
    const k = rgb(color), sl = (r0 - r1) / (y1 - y0);
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * 2 * Math.PI, b = ((i + 1) / seg) * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      const A = [cx + ca * r0, y0, cz + sa * r0], B = [cx + cb * r0, y0, cz + sb * r0], D = [cx + ca * r1, y1, cz + sa * r1], E = [cx + cb * r1, y1, cz + sb * r1];
      const na = [ca, sl, sa], nb = [cb, sl, sb]; this.tri(A, D, E, k, surf, na, na, nb); this.tri(A, E, B, k, surf, na, nb, nb);
      if (caps) { if (r1 > 0.001) this.tri([cx, y1, cz], E, D, k, surf); if (r0 > 0.001) this.tri([cx, y0, cz], A, B, k, surf); }
    }
    return this;
  }
  /** Round bar between two points. */
  bar(a, b, r, color, surf = SURF.METAL, seg = 6) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(); if (L < 1e-5) return this;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), m = new THREE.Matrix4().compose(new THREE.Vector3(...a), q, new THREE.Vector3(1, 1, 1));
    this.stack.push(this.m.clone()); this.m.multiply(m); this.nm.getNormalMatrix(this.m); this.cyl(0, 0, 0, r, L, r, color, surf, seg, false); return this.pop();
  }
  /** Sphere (optionally squashed). */
  ball(cx, cy, cz, rx, ry, rz, color, surf = 0, seg = 10) {
    const k = rgb(color); const P = (i, j) => { const t = (i / seg) * Math.PI, u = (j / (seg * 1.5 | 0)) * 2 * Math.PI, n = [Math.sin(t) * Math.cos(u), Math.cos(t), Math.sin(t) * Math.sin(u)]; return [[cx + n[0] * rx, cy + n[1] * ry, cz + n[2] * rz], n]; };
    for (let i = 0; i < seg; i++) for (let j = 0; j < (seg * 1.5 | 0); j++) { const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1); this.tri(a[0], c[0], b[0], k, surf, a[1], c[1], b[1]); this.tri(a[0], d[0], c[0], k, surf, a[1], d[1], c[1]); }
    return this;
  }
  add(other) { this.p.push(...other.p); this.n.push(...other.n); this.c.push(...other.c); this.s.push(...other.s); return this; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('surf', new THREE.Float32BufferAttribute(this.s, 1));
    g.computeBoundingSphere(); return g;
  }
}
