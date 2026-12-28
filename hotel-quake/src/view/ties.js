// Bars that still hold two lumps together, or a lump to a joint of the building: bent wherever the two have turned.
const rot = (q, v) => { const [x, y, z, w] = q, a = 2 * (y * v[2] - z * v[1]), b = 2 * (z * v[0] - x * v[2]), c = 2 * (x * v[1] - y * v[0]); return [v[0] + w * a + y * c - z * b, v[1] + w * b + z * a - x * c, v[2] + w * c + x * b - y * a]; }, add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, P = new Float32Array(24), R = new Float32Array(8);
/** ties: Map of { body, other, node, la, lb, bars, d }; pose(uid) and joint(n) give { p, q } or null; most: bars drawn at once, the nearest first. */
export class TieBars {
  constructor() { this.n = 0; this.list = []; }
  draw(rods, ties, pose, joint, eye, most = 700, far = 60) {
    if (this.n++ % 10 === 0) { this.list = []; for (const t of ties.values()) { const b = pose(t.body); if (!b) continue; const d = Math.hypot(b.p[0] - eye.x, b.p[1] - eye.y, b.p[2] - eye.z); if (d < far) this.list.push([d, t]); } this.list.sort((a, b) => a[0] - b[0]); }
    let left = most; for (const [dist, t] of this.list) {
      if (left <= 0) break; const b = pose(t.body), o = t.node >= 0 ? joint(t.node) : pose(t.other); if (!b || !o || !ties.has(t.id)) continue; const wb = rot(b.q, t.la), wo = rot(o.q, t.lb), at = add(b.p, wb), to = add(o.p, wo), db = norm(wb), da = norm(wo), member = t.d > 0.012, n = Math.min(member ? 8 : 6, t.bars, dist > 30 ? 3 : 8); R.fill(t.d / 2);
      const side = norm(Math.abs(da[1]) < 0.9 ? [da[2], 0, -da[0]] : [1, 0, 0]), up = [side[1] * da[2] - side[2] * da[1], side[2] * da[0] - side[0] * da[2], side[0] * da[1] - side[1] * da[0]], in0 = Math.min(0.25, Math.hypot(...wo) * 0.6), in1 = Math.min(0.25, Math.hypot(...wb) * 0.6), a = [to[0] - da[0] * in0, to[1] - da[1] * in0, to[2] - da[2] * in0], c = [at[0] - db[0] * in1, at[1] - db[1] * in1, at[2] - db[2] * in1], gap = Math.hypot(at[0] - to[0], at[1] - to[1], at[2] - to[2]); if (gap > 2.4) continue; /* no bar is that long between two lumps: in a replay one of them is not there yet */
      for (let i = 0; i < n; i++) { let s, h; if (member) { s = (i % 4 < 2 ? 1 : -1) * 0.17 * (i < 4 ? 1 : 0.1); h = (i % 2 ? 1 : -1) * (i < 4 ? 0.24 : 0.25); } else { s = (n > 1 ? i / (n - 1) - 0.5 : 0) * 0.17 * t.bars; h = 0; } const belly = 0.05 + 0.25 * gap + 0.04 * ((i * 7) % 5) / 5;
        for (let k = 0; k < 8; k++) { const f = k / 7, e = f * f * (3 - 2 * f), m = 4 * f * (1 - f); for (let v = 0; v < 3; v++) P[k * 3 + v] = a[v] * (1 - e) + c[v] * e + (da[v] * in0 * (1 - f) + db[v] * in1 * f) * 0.7 * m * 0.5 + side[v] * s * (1 - 0.12 * m) + up[v] * h * (1 - 0.35 * m) + up[v] * belly * 0.3 * m * ((i % 3) - 1); } rods.rod(P, R, 8, t.d, dist < 12 ? 6 : 4); left--; }
    }
  }
}
