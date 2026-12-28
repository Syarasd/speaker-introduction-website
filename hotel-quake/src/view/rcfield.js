// Reinforced concrete as a solid: a function says where concrete is left, and the surface is meshed from it.
// Everything that is missing is missing because the solver says so (cells of the fibre section, the diagonal
// crack, the joint panel). Positions here are those of the undamaged member: u along it, y and z across.
import { rng } from '../physics/rng.js';
export const COVER = 0.058;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---- broken-face relief: tilted facets at two sizes, stored in a repeating block ----
const N = 64, SIZE = 0.96, M = N - 1;
function facets(k, seed) {
  const r = rng(seed), n = k * k * k, c = new Float32Array(n * 7), out = new Float32Array(N * N * N), s = N / k;
  for (let i = 0; i < n; i++) { for (let q = 0; q < 3; q++) c[i * 7 + q] = r() * s; c[i * 7 + 3] = r() * 2 - 1; for (let q = 4; q < 7; q++) c[i * 7 + q] = r() * 2 - 1; }
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const cx = Math.floor(x / s), cy = Math.floor(y / s), cz = Math.floor(z / s); let best = 1e9, v = 0;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let d = -1; d < 2; d++) { const o = ((((cz + a + k) % k) * k + ((cy + b + k) % k)) * k + ((cx + d + k) % k)) * 7, dx = x - (cx + d) * s - c[o], dy = y - (cy + b) * s - c[o + 1], dz = z - (cz + a) * s - c[o + 2], q = dx * dx + dy * dy + dz * dz; if (q < best) { best = q; v = c[o + 3] * 0.55 + ((c[o + 4] * dx + c[o + 5] * dy + c[o + 6] * dz) / s) * 1.1; } }
    out[(z * N + y) * N + x] = clamp(v, -1.2, 1.2);
  }
  return out;
}
let volA = null, volB = null;
export const prepare = () => { volA ||= facets(8, 11); volB ||= facets(20, 12); };
function sample(v, x, y, z) {
  x = (x / SIZE) * N; y = (y / SIZE) * N; z = (z / SIZE) * N; const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k, i0 = i & M, i1 = (i + 1) & M, j0 = (j & M) * N, j1 = ((j + 1) & M) * N, k0 = (k & M) * N * N, k1 = ((k + 1) & M) * N * N;
  const p = v[k0 + j0 + i0] * (1 - a) + v[k0 + j0 + i1] * a, q = v[k0 + j1 + i0] * (1 - a) + v[k0 + j1 + i1] * a, r = v[k1 + j0 + i0] * (1 - a) + v[k1 + j0 + i1] * a, s = v[k1 + j1 + i0] * (1 - a) + v[k1 + j1 + i1] * a;
  return (p * (1 - b) + q * b) * (1 - c) + (r * (1 - b) + s * b) * c;
}
/** Facets of about 12 cm, and of about 5 cm. */
export const coarse = (x, y, z) => { if (!volA) prepare(); return sample(volA, x, y, z); };
export const fine = (x, y, z) => { if (!volB) prepare(); return sample(volB, x, y, z); };

/** Value of a 6 x 6 section field along one face; k: rows inwards. */
const along = (s, face, k, t) => { const x = clamp(t * 6 - 0.5, 0, 5), i = Math.min(4, Math.floor(x)), f = x - i, at = (q) => (face === 0 ? s[k * 6 + q] : face === 1 ? s[(5 - k) * 6 + q] : face === 2 ? s[q * 6 + k] : s[q * 6 + 5 - k]); return at(i) * (1 - f) + at(i + 1) * f; };

/** A column or beam. dmg: { loss: [36 values per end], ck: crack or null } */
export class MemberField {
  constructor({ h, b, L, seed = 0, over = 0 }) { Object.assign(this, { h, b, L, over }); this.o = [seed * 7.31, seed * 3.77, seed * 5.13]; this.dmg = null; this.part = 0; }
  lo() { return [-this.over, -this.h / 2, -this.b / 2]; }
  hi() { return [this.L + this.over, this.h / 2, this.b / 2]; }
  set(dmg) { this.dmg = dmg; this.any = [0, 1].map((s) => dmg.loss[s].some((v) => v > 0.5)); this.reach = this.b * 1.6; }
  /** Height of the crack plane above the lower end, at a point of the section, for side 0. */
  plane(y, z) { const k = this.dmg.ck; return k.at * this.L - k.tan * (k.ny * y + k.nz * z); }
  /** Positive inside the concrete that is left, about the distance to its surface in metres. */
  at(u, y, z) {
    const hy = this.h / 2, hz = this.b / 2, dy = hy - Math.abs(y), dz = hz - Math.abs(z); let v = Math.min(dy, dz);
    if (dy + dz < 0.028) v = Math.min(v, (dy + dz - 0.014) * 0.7071);                       // bevelled edges, as cast
    const D = this.dmg; if (!D || v < 0) return v;
    const [ox, oy, oz] = this.o;
    for (let s = 0; s < 2; s++) {
      if (!this.any[s]) continue; const r = s ? this.L - u : u; if (r > this.reach) continue;
      const nA = coarse(u + ox, y + oy, z + oz), nB = fine(u + ox, y + oy, z + oz), l = D.loss[s];
      for (let f = 0; f < 4; f++) {
        const dist = f === 0 ? y + hy : f === 1 ? hy - y : f === 2 ? z + hz : hz - z; if (dist > 0.5 * Math.max(this.h, this.b)) continue; const t = f < 2 ? (z + hz) / this.b : (y + hy) / this.h;
        const c = along(l, f, 0, t); if (c < 0.35) continue;
        const ext = this.b * (0.2 + 0.24 * c) * (1 + 0.3 * nA); if (r > ext) continue;
        let deep = COVER * clamp((ext - r) / 0.06, 0, 1) * smooth(0.35, 0.8, c); const cell = (f < 2 ? this.h : this.b) / 4.6;
        for (let k = 1; k < 4; k++) { const q = along(l, f, k, t); if (q < 0.45) break; deep += cell * smooth(0.45, 1.05, q) * clamp(1.25 - r / (this.b * (0.25 + 0.45 * Math.min(q, 1.4))), 0, 1); if (q < 0.95) break; }
        if (deep > 0.004) { const w = Math.min(1, deep / 0.03); v = Math.min(v, dist - deep - w * (0.016 * nB + (deep > COVER * 1.2 ? 0.045 : 0.018) * nA)); }
      }
    }
    // where a blast has crushed the concrete: a bite out of the side it was on, or the whole section
    if (D.bl) for (const q of D.bl) { const du = u - q.u * this.L, R = q.r; if (Math.abs(du) > R * 1.5 + 0.1) continue; const nA = coarse(u * 0.9 + ox + 5, y + oy, z + oz), nB = fine(u + ox, y + oy + 1, z + oz); if (q.part > 0.93) { v = Math.min(v, Math.abs(du) - R * (0.86 + 0.24 * nA) - 0.03 * nB - 0.16 * R * (Math.min(dy, dz) < 0.12 ? 1 - Math.min(dy, dz) / 0.12 : 0)); continue; } const a = Math.hypot(du / R, (y - q.dir[0] * hy) / Math.max(0.1, this.h * q.part), (z - q.dir[1] * hz) / Math.max(0.1, this.b * q.part)); v = Math.min(v, (a - 1) * Math.min(R, this.b * q.part) + 0.075 * nA + 0.022 * nB); }
    const k = D.ck;
    if (k) {
      const c = 1 / Math.sqrt(1 + k.tan * k.tan); let pd = (u - this.plane(y, z)) * c;
      if (Math.abs(pd) < 0.9) {
        const nA = coarse(u * 0.8 + ox + 3, y + oy, z + oz), nB = fine(u + ox, y + oy + 2, z + oz); pd += 0.075 * nA + 0.026 * nB;
        if (this.part) v = Math.min(v, pd * this.part - k.crush * 0.5 * (1 + 0.5 * nB)); else if (k.w > 0.004) v = Math.min(v, Math.abs(pd) - k.w * 0.5);
        const band = k.spall * (1 + 0.45 * nA); if (Math.abs(pd) < band) { const deep = COVER * clamp((band - Math.abs(pd)) / 0.05, 0, 1); for (const dist of [dy, dz]) v = Math.min(v, dist - deep * (1 + 0.22 * nB)); }
        if (k.second > 0.3) { const q = Math.abs((u - k.at * this.L - k.tan * (k.ny * y + k.nz * z)) * c + 0.05 * nA); v = Math.min(v, Math.max(q - 0.012 * k.second, 0.07 * k.second - Math.min(dy, dz))); }
      } else if (this.part) v = Math.min(v, pd * this.part);
    }
    return v;
  }
  volume(v) { return v; }
}

/** The block where beams and column meet. x along the frame, u up, z across. k: 0 sound .. 1 shattered; sink: how far the column has pushed in. */
export class JointField {
  constructor({ bx, bz, h, seed = 0, wall = false }) { Object.assign(this, { bx, bz, h, wall }); this.o = [seed * 4.1 + 0.3, seed * 6.7, seed * 2.9]; this.dmg = null; }
  lo() { return [-this.bx / 2, -this.h / 2, -this.bz / 2]; }
  hi() { return [this.bx / 2, this.h / 2, this.bz / 2]; }
  set(dmg) { this.dmg = dmg; }
  at(x, u, z) {
    const D = this.dmg, up = D ? D.top : 0, dn = D ? D.bottom : 0, dx = this.bx / 2 - Math.abs(x), du = Math.min(this.h / 2 - up - u, u + this.h / 2 - dn), dz = this.bz / 2 - Math.abs(z); let v = Math.min(dx, du, dz); if (dx + dz < 0.028) v = Math.min(v, (dx + dz - 0.014) * 0.7071);
    if (!D || v < 0 || D.k < 0.02) return v;
    const nA = coarse(x + this.o[0], u + this.o[1], z + this.o[2]), nB = fine(x + this.o[0], u + this.o[1], z + this.o[2]), k = D.k, X = x / (this.bx / 2), U = u / (this.h / 2);
    // two diagonal cracks, one for each direction of shaking, open grooves once they work
    const sc = this.wall ? 1.1 : 0.3, a = Math.abs(X - U) * sc + 0.025 * nA * (this.wall ? 4 : 1), b = Math.abs(X + U) * sc + 0.025 * nB * (this.wall ? 4 : 1), w = 0.004 + 0.02 * k, g = Math.min(Math.abs(a), Math.abs(b)); if (k > 0.12) v = Math.min(v, Math.max(g - w, 0.05 + 0.1 * k - dz));
    // the wedges at the corners come off first, then the middle of the faces, then the core behind the bars
    if (this.wall) { // a wall keeps its face between the cracks; the crack lips spall and the toes at its lower corners crush
      const lip = COVER * 0.9 * clamp((0.02 + 0.2 * smooth(0.35, 1, k) * (0.6 + 0.8 * nA) - g) / 0.05, 0, 1) * smooth(0.3, 0.5, k), toe = 1.22 - 0.42 * smooth(0.25, 0.95, k) + 0.1 * nA, m = Math.abs(X) * 0.75 + Math.abs(U) * 0.5, off = clamp((m - toe) / 0.1, 0, 1), deep = Math.max(lip, off * (COVER + 0.12 * smooth(0.5, 1, k))); if (deep > 0.004) { const q = Math.min(1, deep / 0.03); v = Math.min(v, dz - deep - q * (0.012 * nB + 0.02 * nA)); } return v; }
    const corner = (Math.abs(X) + Math.abs(U)) / 2, rad = Math.hypot(X, U), edge = 1.06 - 0.75 * smooth(0.12, 0.7, k) + 0.12 * nA; let deep = COVER * clamp((corner - edge) / 0.08, 0, 1);
    deep = Math.max(deep, COVER * clamp((2.1 * smooth(0.36, 0.95, k) - 0.75 - 0.35 * corner + 0.62 * coarse(x * 0.55 + this.o[2], u * 0.55 + this.o[0], z * 0.55)) / 0.1, 0, 1)); if (k > 0.6) deep += this.bz * 0.32 * smooth(0.6, 1, k) * clamp(1.15 - rad * 0.95 + 0.4 * nA, 0, 1);
    if (deep > 0.004) { const q = Math.min(1, deep / 0.03), r = q * (0.012 * nB + (deep > COVER * 1.2 ? 0.035 : 0.012) * nA); v = Math.min(v, dz - deep - r); if (k > 0.35) v = Math.min(v, dx - deep * 0.8 - r); }
    return v;
  }
}

/** Meshes a field (surface nets). Returns positions, triangles, a rawness per vertex, and the solid cells for counting what fell off. */
export function polygonise(field, a, part = 0) {
  if (!volA) prepare(); field.part = part; const lo = field.lo(), hi = field.hi(), n = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / a - 1e-6) + 5), o = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2 - ((n[k] - 1) * a) / 2), [nx, ny, nz] = n, val = new Float32Array(nx * ny * nz);
  for (let i = 0, q = 0; i < nx; i++) { const x = o[0] + i * a; for (let j = 0; j < ny; j++) { const y = o[1] + j * a; for (let k = 0; k < nz; k++, q++) { const e = Math.min(x - lo[0], hi[0] - x), z = o[2] + k * a; val[q] = Math.min(field.at(x, y, z), e); } } }
  const id = new Int32Array(nx * ny * nz).fill(-1), pos = [], sx = ny * nz, sy = nz, tri = [];
  for (let i = 0; i < nx - 1; i++) for (let j = 0; j < ny - 1; j++) for (let k = 0; k < nz - 1; k++) {
    const q = i * sx + j * sy + k, c = [val[q], val[q + 1], val[q + sy], val[q + sy + 1], val[q + sx], val[q + sx + 1], val[q + sx + sy], val[q + sx + sy + 1]]; let m = 0; for (let t = 0; t < 8; t++) if (c[t] > 0) m++; if (m === 0 || m === 8) continue;
    let X = 0, Y = 0, Z = 0, w = 0; const cut = (p, r, ax) => { const A = c[p], B = c[r]; if (A > 0 === B > 0) return; const f = A / (A - B); X += (p >> 2) + (ax === 0 ? f : 0); Y += ((p >> 1) & 1) + (ax === 1 ? f : 0); Z += (p & 1) + (ax === 2 ? f : 0); w++; };
    cut(0, 4, 0); cut(1, 5, 0); cut(2, 6, 0); cut(3, 7, 0); cut(0, 2, 1); cut(1, 3, 1); cut(4, 6, 1); cut(5, 7, 1); cut(0, 1, 2); cut(2, 3, 2); cut(4, 5, 2); cut(6, 7, 2);
    id[q] = pos.length / 3; pos.push(o[0] + (i + X / w) * a, o[1] + (j + Y / w) * a, o[2] + (k + Z / w) * a);
  }
  const quad = (p, r, s, t, flip) => { if (p < 0 || r < 0 || s < 0 || t < 0) return; if (flip) tri.push(p, s, r, p, t, s); else tri.push(p, r, s, p, s, t); };
  for (let i = 1; i < nx - 1; i++) for (let j = 1; j < ny - 1; j++) for (let k = 1; k < nz - 1; k++) {
    const q = i * sx + j * sy + k, v = val[q] > 0;
    if (v !== val[q + sx] > 0) quad(id[q - sy - 1], id[q - 1], id[q], id[q - sy], !v);
    if (v !== val[q + sy] > 0) quad(id[q - sx - 1], id[q - sx], id[q], id[q - 1], !v);
    if (v !== val[q + 1] > 0) quad(id[q - sx - sy], id[q - sy], id[q], id[q - sx], !v);
  }
  let vol = 0; for (let i = 0; i < tri.length; i += 3) { const p = tri[i] * 3, q = tri[i + 1] * 3, r = tri[i + 2] * 3; vol += (pos[p] * (pos[q + 1] * pos[r + 2] - pos[q + 2] * pos[r + 1]) - pos[p + 1] * (pos[q] * pos[r + 2] - pos[q + 2] * pos[r]) + pos[p + 2] * (pos[q] * pos[r + 1] - pos[q + 1] * pos[r])) / 6; }
  return { pos: Float32Array.from(pos), tri: Uint32Array.from(tri), val, n, o, a, vol };
}
/** Cells that were solid in `before` and are not any more, as pieces of concrete: position and volume. */
export function lostPieces(before, after, seed = 1, sizes = 0.075) {
  if (!before || before.val.length !== after.val.length) return []; const [nx, ny, nz] = after.n, { a, o } = after, g = new Map(), r = rng(seed);
  for (let i = 0, q = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++, q++) {
    const part = clamp(before.val[q] / after.a + 0.5, 0, 1) - clamp(after.val[q] / after.a + 0.5, 0, 1); if (part < 0.05) continue;
    // neighbouring cells of one facet leave together
    const x = o[0] + i * a, y = o[1] + j * a, z = o[2] + k * a, big = coarse(x, y, z) > 0.25 ? sizes * 1.9 : sizes, key = `${Math.floor((x + 0.02 * fine(x, y, z)) / big)},${Math.floor(y / big)},${Math.floor(z / big)},${big}`; let e = g.get(key); if (!e) g.set(key, (e = [0, 0, 0, 0])); e[0] += x * part; e[1] += y * part; e[2] += z * part; e[3] += part;
  }
  let sum = 0; for (const e of g.values()) sum += e[3]; const each = sum > 0 ? Math.max(0, before.vol - after.vol) / sum : 0;      // together exactly what the solid has lost
  return [...g.values()].map((e) => ({ p: [e[0] / e[3], e[1] / e[3], e[2] / e[3]], v: e[3] * each, r: r() }));
}

function normals(m) { const n = new Float32Array(m.pos.length), p = m.pos, t = m.tri; for (let i = 0; i < t.length; i += 3) { const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const q of [a, b, c]) { n[q] += x; n[q + 1] += y; n[q + 2] += z; } } for (let i = 0; i < n.length; i += 3) { const l = 1 / (Math.hypot(n[i], n[i + 1], n[i + 2]) || 1); n[i] *= l; n[i + 1] *= l; n[i + 2] *= l; } return n; }
/** Broken faces get a rough grain, cast faces stay flat. half: half sizes of the sound member (0: no face that way). */
function dress(m, half) {
  const p = m.pos, count = p.length / 3, cs = Math.max(1, m.a / 0.025) * 1.12, rawAt = () => { const r = new Float32Array(count); for (let q = 0; q < count; q++) { let d = 1e9; for (let k = 0; k < 3; k++) if (half[k]) d = Math.min(d, half[k] - Math.abs(p[q * 3 + k])); r[q] = smooth(0.014 * cs, 0.022 * cs, d); } return r; }, h = (i) => { const v = Math.sin(i * 12.9898) * 43758.5453; return v - Math.floor(v) - 0.5; };
  const w = rawAt(); for (let i = 0; i < count; i++) if (w[i] > 0.5) for (let k = 0; k < 3; k++) p[i * 3 + k] += h(i * 3 + k) * m.a * 0.75; const nor = normals(m); for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) if (half[k] && half[k] - Math.abs(p[i * 3 + k]) < 0.16 * m.a) { nor[i * 3] = nor[i * 3 + 1] = nor[i * 3 + 2] = 0; nor[i * 3 + k] = Math.sign(p[i * 3 + k]); break; }
  return { ...m, nor, raw: rawAt() };
}
/** Works out the surfaces of one member or joint block from a description that can be sent to another thread. */
export function work(job, field = null) { const f = field || new (job.kind === 'member' ? MemberField : JointField)(job.make); f.set(job.dmg); return job.parts.map((s) => dress(polygonise(f, job.cell, s), job.half)); }
