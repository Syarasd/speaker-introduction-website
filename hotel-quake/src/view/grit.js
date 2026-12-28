// Small broken concrete: thousands of angular pieces that fall, bounce, roll down the heap and come to rest on it.
// The heap itself is a height map, so a piece lands on what fell before it. Slopes steeper than about 35 degrees slide.
import * as THREE from 'three';
import { rng } from '../physics/rng.js';
const TALUS = Math.tan((35 * Math.PI) / 180);

/** Broken concrete has flat faces and sharp edges: a box cut by random planes. */
export function chipGeometry(seed, cuts = 0) {
  const r = rng(seed), planes = []; const n = cuts || 7 + Math.floor(r() * 4); for (let i = 0; i < n; i++) { const z = r() * 2 - 1, a = r() * 6.283, s = Math.sqrt(1 - z * z); planes.push([s * Math.cos(a), z, s * Math.sin(a), 0.55 + 0.45 * r()]); } for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) planes.push([x, y, z, 1]);
  const pos = [], nor = []; for (const p of planes) { // clip a large square lying in this plane by all others
    const up = Math.abs(p[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; let ux = up[1] * p[2] - up[2] * p[1], uy = up[2] * p[0] - up[0] * p[2], uz = up[0] * p[1] - up[1] * p[0]; const l = 1 / Math.hypot(ux, uy, uz); ux *= l; uy *= l; uz *= l; const v = [p[1] * uz - p[2] * uy, p[2] * ux - p[0] * uz, p[0] * uy - p[1] * ux];
    let poly = [[-4, -4], [4, -4], [4, 4], [-4, 4]].map(([a, b]) => [p[0] * p[3] + a * ux + b * v[0], p[1] * p[3] + a * uy + b * v[1], p[2] * p[3] + a * uz + b * v[2]]);
    for (const q of planes) { if (q === p || !poly.length) continue; const d = (t) => t[0] * q[0] + t[1] * q[1] + t[2] * q[2] - q[3], out = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], da = d(a), db = d(b); if (da <= 0) out.push(a); if (da <= 0 !== db <= 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); } } poly = out; }
    for (let i = 1; i < poly.length - 1; i++) for (const t of [poly[0], poly[i], poly[i + 1]]) { pos.push(...t); nor.push(p[0], p[1], p[2]); } }
  let vol = 0; for (let i = 0; i < pos.length; i += 9) vol += (pos[i] * (pos[i + 4] * pos[i + 8] - pos[i + 5] * pos[i + 7]) - pos[i + 1] * (pos[i + 3] * pos[i + 8] - pos[i + 5] * pos[i + 6]) + pos[i + 2] * (pos[i + 3] * pos[i + 7] - pos[i + 4] * pos[i + 6])) / 6;
  const k = Math.cbrt(1 / Math.abs(vol)); for (let i = 0; i < pos.length; i++) pos[i] *= k; // unit volume
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}

export class Grit {
  /** area: { x0, z0, w, d, cell } of the height map; floor(x, z): height of the ground there */
  constructor({ material, max = 24000, area, floor = () => 0, kinds = 12, push = null }) {
    this.max = max; this.area = area; this.floor = floor; this.push = push; this.nx = Math.ceil(area.w / area.cell); this.nz = Math.ceil(area.d / area.cell); this.H = new Float32Array(this.nx * this.nz); this.n = 0; this.volume = 0; this.fallen = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.q = new Float32Array(max * 4); this.w = new Float32Array(max * 3); this.s = new Float32Array(max * 3); this.vol = new Float32Array(max); this.live = []; this.r = rng(4321);
    this.group = new THREE.Group(); const per = Math.ceil(max / kinds) + 1; this.mesh = Array.from({ length: kinds }, (_, i) => { const m = new THREE.InstancedMesh(chipGeometry(100 + i * 17), material, per); m.count = 0; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); return m; }); this.kinds = kinds; this.m = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.P = new THREE.Vector3(); this.S = new THREE.Vector3();
  }
  clear() { this.n = 0; this.live = []; this.H.fill(0); this.volume = 0; for (const m of this.mesh) m.count = 0; }
  cellOf(x, z) { const a = this.area, i = Math.floor((x - a.x0) / a.cell), j = Math.floor((z - a.z0) / a.cell); return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i; }
  height(x, z) { const c = this.cellOf(x, z); return this.floor(x, z) + (c < 0 ? 0 : this.H[c]); }
  add(x, y, z, vol, vx = 0, vy = 0, vz = 0) {
    this.volume += vol; if (this.n >= this.max) { const c = this.cellOf(x, z); if (c >= 0) this.H[c] += (vol * 1.5) / this.area.cell ** 2; return; }
    const i = this.n++, r = this.r, k = Math.cbrt(vol), a = 0.75 + 0.55 * r(), b = 0.75 + 0.55 * r(), c = 1 / (a * b); this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.w.set([(r() - 0.5) * 9, (r() - 0.5) * 9, (r() - 0.5) * 9], i * 3); this.Q.set(r() - 0.5, r() - 0.5, r() - 0.5, r() - 0.5).normalize(); this.q.set([this.Q.x, this.Q.y, this.Q.z, this.Q.w], i * 4); this.s.set([a * k, c * k, b * k], i * 3); this.vol[i] = vol; this.live.push(i); this.mesh[i % this.kinds].count = Math.floor(i / this.kinds) + 1; this.write(i);
  }
  write(i) { const o = i * 3, q = i * 4; this.m.compose(this.P.set(this.p[o], this.p[o + 1], this.p[o + 2]), this.Q.set(this.q[q], this.q[q + 1], this.q[q + 2], this.q[q + 3]), this.S.set(this.s[o], this.s[o + 1], this.s[o + 2])); const m = this.mesh[i % this.kinds]; m.setMatrixAt(Math.floor(i / this.kinds), this.m); m.instanceMatrix.needsUpdate = true; }
  step(dt) {
    if (!this.live.length) return; const { p, v, w, q, s, area: A, H } = this, stay = []; dt = Math.min(dt, 0.02);
    for (const i of this.live) {
      const o = i * 3; v[o + 1] -= 9.81 * dt; p[o] += v[o] * dt; p[o + 1] += v[o + 1] * dt; p[o + 2] += v[o + 2] * dt; if (this.push) this.push(p, v, o);
      const low = Math.min(s[o], s[o + 1], s[o + 2]) * 0.42, c = this.cellOf(p[o], p[o + 2]), g = this.floor(p[o], p[o + 2]) + (c < 0 ? 0 : H[c]); let rest = false;
      if (p[o + 1] < g + low) {
        p[o + 1] = g + low; let gx = 0, gz = 0; if (c > this.nx && c < H.length - this.nx - 1) { gx = (H[c + 1] - H[c - 1]) / (2 * A.cell); gz = (H[c + this.nx] - H[c - this.nx]) / (2 * A.cell); } const steep = Math.hypot(gx, gz);
        if (v[o + 1] < -0.6) { v[o + 1] *= -0.22; const k = 0.62; v[o] = v[o] * k + (this.r() - 0.5) * 0.5 * Math.abs(v[o + 1]) - gx * 0.3; v[o + 2] = v[o + 2] * k + (this.r() - 0.5) * 0.5 * Math.abs(v[o + 1]) - gz * 0.3; for (let k2 = 0; k2 < 3; k2++) w[o + k2] = (this.r() - 0.5) * 14 * Math.hypot(v[o], v[o + 2]); }
        else { v[o + 1] = 0; if (steep > TALUS) { v[o] -= gx * 6 * dt; v[o + 2] -= gz * 6 * dt; } const k = Math.exp(-dt * (steep > TALUS ? 1.5 : 9)); v[o] *= k; v[o + 2] *= k; w[o] *= k; w[o + 1] *= k; w[o + 2] *= k; rest = Math.hypot(v[o], v[o + 2]) < 0.06; }
      }
      const a = i * 4, h = dt * 0.5, x = q[a], y = q[a + 1], z = q[a + 2], t = q[a + 3], wx = w[o] * h, wy = w[o + 1] * h, wz = w[o + 2] * h; q[a] += t * wx + wy * z - wz * y; q[a + 1] += t * wy + wz * x - wx * z; q[a + 2] += t * wz + wx * y - wy * x; q[a + 3] -= wx * x + wy * y + wz * z; const n = 1 / Math.hypot(q[a], q[a + 1], q[a + 2], q[a + 3]); for (let k = 0; k < 4; k++) q[a + k] *= n;
      if (rest) { if (c >= 0) { H[c] += (this.vol[i] * 1.5) / (A.cell * A.cell); this.slide(c); } v[o] = v[o + 1] = v[o + 2] = 0; } else stay.push(i); this.write(i);
    }
    this.live = stay;
  }
  /** Passes height on to lower neighbours until no slope is steeper than loose rubble can hold. */
  slide(c) { const { H, nx } = this, lim = TALUS * this.area.cell; for (let k = 0; k < 12; k++) { let best = 0, to = -1; for (const d of [1, -1, nx, -nx]) { const j = c + d; if (j < 0 || j >= H.length) continue; const e = H[c] - H[j]; if (e > best) { best = e; to = j; } } if (best <= lim) return; const m = (best - lim) * 0.5; H[c] -= m; H[to] += m; c = to; } }
}
