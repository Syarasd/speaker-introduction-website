// The bent line of a member. Used by the solver side to cut pieces and by the drawing to show them, so both agree.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// ---- the bent axis --------------------------------------------------------------------------------
const NS = 57;
/**
 * The line of a member between its two joints, with section axes, from the solver's end positions, end rotations,
 * hinge rotations and slip. Two versions: held at the lower end and at the upper end; across a crack they differ
 * by exactly the slip and the drop, elsewhere they are the same line.
 */
export class Curve {
  constructor() { this.lo = new Float64Array(NS * 12); this.up = new Float64Array(NS * 12); this.u = new Float64Array(NS); }
  /** p0, p1: end points; Y0, Y1: section y axis at both ends; th, p: rotations against the chord [y: 0,1 | z: 2,3]; g: slip angle [y, z] */
  set({ L, p0, p1, Y0, Y1, th, p, g, Lp, split }) {
    this.L = L; let cx = p1[0] - p0[0], cy = p1[1] - p0[1], cz = p1[2] - p0[2]; const len = Math.hypot(cx, cy, cz) || 1e-6; cx /= len; cy /= len; cz /= len;
    let yx = Y0[0] + Y1[0], yy = Y0[1] + Y1[1], yz = Y0[2] + Y1[2]; const d = yx * cx + yy * cy + yz * cz; yx -= d * cx; yy -= d * cy; yz -= d * cz; const q = 1 / (Math.hypot(yx, yy, yz) || 1); yx *= q; yy *= q; yz *= q; const zx = cy * yz - cz * yy, zy = cz * yx - cx * yz, zz = cx * yy - cy * yx;
    const u = this.u, R = [new Float64Array(NS), new Float64Array(NS)], reach = 2 * Lp;
    for (let i = 0; i < NS; i++) { const t = i / (NS - 1); u[i] = L * (t < 0.5 ? 0.5 * Math.pow(2 * t, 1.6) : 1 - 0.5 * Math.pow(2 - 2 * t, 1.6)); }
    for (let a = 0; a < 2; a++) { const t1 = th[a * 2], t2 = th[a * 2 + 1], h1 = p[a * 2], h2 = p[a * 2 + 1], e1 = t1 - h1 - g[a], e2 = t2 - h2 - g[a];
      for (let i = 0; i < NS; i++) { const x = u[i] / L, k1 = clamp(1 - u[i] / reach, 0, 1), k2 = clamp(1 - (L - u[i]) / reach, 0, 1); R[a][i] = g[a] + e1 * (1 - 4 * x + 3 * x * x) + e2 * (3 * x * x - 2 * x) + h1 * k1 * k1 * (3 - 2 * k1) + h2 * k2 * k2 * (3 - 2 * k2); } }
    // directions along the member, then the line itself from either end
    const dir = new Float64Array(NS * 3), step = (len - 0) / L, squeeze = split ? 1 : step;
    for (let i = 0; i < NS; i++) { const a = R[0][i], b = -R[1][i], n = 1 / Math.sqrt(1 + a * a + b * b); dir[i * 3] = (cx + a * yx + b * zx) * n; dir[i * 3 + 1] = (cy + a * yy + b * zy) * n; dir[i * 3 + 2] = (cz + a * yz + b * zz) * n; }
    const run = (o, from) => { let x = from ? p1[0] : p0[0], y = from ? p1[1] : p0[1], z = from ? p1[2] : p0[2]; for (let n = 0; n < NS; n++) { const i = from ? NS - 1 - n : n; if (n) { const j = from ? i + 1 : i - 1, h = (u[i] - u[j]) * squeeze * 0.5; x += (dir[i * 3] + dir[j * 3]) * h; y += (dir[i * 3 + 1] + dir[j * 3 + 1]) * h; z += (dir[i * 3 + 2] + dir[j * 3 + 2]) * h; }
      const tx = dir[i * 3], ty = dir[i * 3 + 1], tz = dir[i * 3 + 2]; let ax = yx, ay = yy, az = yz; const s = ax * tx + ay * ty + az * tz; ax -= s * tx; ay -= s * ty; az -= s * tz; const m = 1 / Math.hypot(ax, ay, az); ax *= m; ay *= m; az *= m; const k = i * 12; o[k] = x; o[k + 1] = y; o[k + 2] = z; o[k + 3] = tx; o[k + 4] = ty; o[k + 5] = tz; o[k + 6] = ax; o[k + 7] = ay; o[k + 8] = az; o[k + 9] = ty * az - tz * ay; o[k + 10] = tz * ax - tx * az; o[k + 11] = tx * ay - ty * ax; } };
    run(this.lo, 0); run(this.up, 1);
    if (!split) for (let i = 0; i < NS; i++) { const w = u[i] / L; for (let k = 0; k < 3; k++) { const v = this.lo[i * 12 + k] * (1 - w) + this.up[i * 12 + k] * w; this.lo[i * 12 + k] = this.up[i * 12 + k] = v; } }
  }
  /** World position of the point (u, y, z). part: -1 below the crack, +1 above it. */
  at(u, y, z, part, o, k = 0) {
    const a = part > 0 ? this.up : this.lo, U = this.u, L = this.L; let i, f, ext = 0; if (u <= 0) { i = 0; f = 0; ext = u; } else if (u >= L) { i = NS - 2; f = 1; ext = u - L; } else { const t = u / L; const x = t < 0.5 ? 0.5 * Math.pow(2 * t, 0.625) : 1 - 0.5 * Math.pow(2 - 2 * t, 0.625); i = Math.min(NS - 2, Math.floor(x * (NS - 1))); while (i > 0 && U[i] > u) i--; while (i < NS - 2 && U[i + 1] < u) i++; f = (u - U[i]) / (U[i + 1] - U[i]); }
    const p = i * 12, q = p + 12, e = 1 - f; for (let n = 0; n < 3; n++) o[k + n] = a[p + n] * e + a[q + n] * f + ext * (a[p + 3 + n] * e + a[q + 3 + n] * f) + y * (a[p + 6 + n] * e + a[q + 6 + n] * f) + z * (a[p + 9 + n] * e + a[q + 9 + n] * f);
  }
  /** Turns a direction of the member (along, y, z) into the world at height u. */
  dir(u, x, y, z, part, o, k = 0) { const a = part > 0 ? this.up : this.lo, U = this.u; let i = 0, j = NS - 1; while (j - i > 1) { const m = (i + j) >> 1; if (U[m] > u) j = m; else i = m; } const p = i * 12; for (let n = 0; n < 3; n++) o[k + n] = x * a[p + 3 + n] + y * a[p + 6 + n] + z * a[p + 9 + n]; }
}

