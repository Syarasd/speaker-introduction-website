// Parked cars, lofted from side profiles. Origin at the centre of the collision box, length along x.
import * as THREE from 'three';
import { Kit, SURF as S } from './kit.js';
import { CAR_SIZE, CARS } from '../physics/street.js';
const COLORS = ['#7d8489', '#c9ccca', '#23313f', '#6e1f1c', '#e4e2dc', '#2b2d2e', '#4b5a4f', '#8a8d8c', '#334a63', '#b8b3a6', '#5d2620'];
// profile points along the length: [x, belt height, half width at belt], cabin: [x, roof height, half width]
const BODY = [
  { hood: [[-0.5, 0.42, 0.78], [-0.485, 0.6, 0.9], [-0.42, 0.66, 0.97], [-0.2, 0.68, 1], [0.15, 0.68, 1], [0.36, 0.63, 0.98], [0.47, 0.55, 0.9], [0.5, 0.4, 0.76]], cab: [[-0.36, 0.68], [-0.2, 0.97], [0.03, 1.0], [0.24, 0.66]] },
  { hood: [[-0.5, 0.45, 0.8], [-0.49, 0.66, 0.92], [-0.42, 0.7, 0.98], [-0.2, 0.7, 1], [0.15, 0.69, 1], [0.36, 0.63, 0.97], [0.47, 0.54, 0.88], [0.5, 0.4, 0.74]], cab: [[-0.47, 0.7], [-0.36, 0.97], [0.02, 1.0], [0.26, 0.66]] },
  { hood: [[-0.5, 0.42, 0.82], [-0.49, 0.62, 0.94], [-0.42, 0.66, 0.99], [-0.2, 0.67, 1], [0.15, 0.66, 1], [0.37, 0.63, 0.98], [0.475, 0.56, 0.92], [0.5, 0.38, 0.8]], cab: [[-0.47, 0.66], [-0.4, 0.97], [0.04, 1.0], [0.24, 0.65]] },
  { hood: [[-0.5, 0.42, 0.78], [-0.485, 0.6, 0.9], [-0.42, 0.66, 0.97], [-0.2, 0.68, 1], [0.15, 0.68, 1], [0.36, 0.63, 0.98], [0.47, 0.55, 0.9], [0.5, 0.4, 0.76]], cab: [[-0.38, 0.68], [-0.22, 0.96], [0.03, 0.99], [0.24, 0.66]] },
];
export function carGeometry(type, index) {
  const [L, H, W] = CAR_SIZE[type], B = BODY[type], taxi = type === 3, k = new Kit(), col = taxi ? '#d9a21b' : COLORS[CARS[index % CARS.length].color % COLORS.length], c = new THREE.Color(col), C = [c.r, c.g, c.b], g0 = 0.19;
  const Y = (h) => -H / 2 + h * H, hw = W / 2;
  // lower body: cross-section rings with a shoulder, lofted along x
  const ring = ([x, h, w]) => { const q = hw * w, y0 = Y(g0 / H), y1 = Y(h), m = y0 + (y1 - y0) * 0.55; return [[-q * 0.9, y0], [-q, m - 0.08], [-q, m + 0.1], [-q * 0.94, y1 - 0.02], [-q * 0.8, y1 + 0.012], [q * 0.8, y1 + 0.012], [q * 0.94, y1 - 0.02], [q, m + 0.1], [q, m - 0.08], [q * 0.9, y0]].map(([z, y]) => [x * L, y, z]); };
  const R = B.hood.map(ring), n = R[0].length, N = R.map((r, i) => r.map((p, j) => { const a = R[Math.max(0, i - 1)][j], b = R[Math.min(R.length - 1, i + 1)][j], d = r[Math.max(0, j - 1)], e = r[Math.min(n - 1, j + 1)]; const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [e[0] - d[0], e[1] - d[1], e[2] - d[2]]; const m = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]], l = Math.hypot(...m) || 1; return m.map((q) => q / l); }));
  for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < n - 1; j++) { k.tri(R[i][j], R[i + 1][j + 1], R[i + 1][j], C, S.GLOSS, N[i][j], N[i + 1][j + 1], N[i + 1][j]); k.tri(R[i][j], R[i][j + 1], R[i + 1][j + 1], C, S.GLOSS, N[i][j], N[i][j + 1], N[i + 1][j + 1]); }
  for (const [r, s] of [[R[0], -1], [R[R.length - 1], 1]]) for (let j = 1; j < n - 1; j++) s < 0 ? k.tri(r[0], r[j + 1], r[j], C, S.GLOSS) : k.tri(r[0], r[j], r[j + 1], C, S.GLOSS);
  // cabin: glass sides, painted roof and pillars
  const cab = B.cab.map(([x, h], i) => { const w = i === 0 || i === 3 ? 0.86 : 0.7; return [x * L, Y(h), hw * w]; }), glass = '#12181b';
  const [a, b, d, e] = cab, P = (p, s) => [p[0], p[1], p[2] * s];
  k.quad(P(b, -1), P(b, 1), P(d, 1), P(d, -1), col, S.GLOSS); k.quad(P(a, 1), P(b, 1), P(b, -1), P(a, -1), glass, S.GLOSS); k.quad(P(d, 1), P(e, 1), P(e, -1), P(d, -1), glass, S.GLOSS);
  k.quad(P(a, 1), P(e, 1), P(d, 1), P(b, 1), glass, S.GLOSS); k.quad(P(a, -1), P(b, -1), P(d, -1), P(e, -1), glass, S.GLOSS);
  const pillar = (p, q, s, w = 0.05) => k.bar([p[0], p[1], p[2] * s * 1.004], [q[0], q[1], q[2] * s * 1.004], w * 0.6, col, S.GLOSS, 5); const mid = (t, lo) => { const top = [b[0] + (d[0] - b[0]) * t, b[1] + (d[1] - b[1]) * t, b[2]], bot = [a[0] + (e[0] - a[0]) * lo, Y(0.67), a[2]]; return [bot, top]; };
  for (const s of [-1, 1]) { pillar(a, b, s, 0.09); pillar(d, e, s, 0.07); pillar(b, d, s, 0.08); const [m0, m1] = mid(0.52, 0.53); pillar(m0, m1, s, 0.08); k.box(L * 0.2, Y(0.7), s * (hw + 0.05), 0.12, 0.1, 0.16, col, S.GLOSS); k.box(-0.05 * L, Y(0.52), s * (hw * 1.0 + 0.004), 0.16, 0.025, 0.02, '#a9aba9', S.METAL); k.box(0.02, Y(g0 / H) + 0.02, s * hw * 0.93, L * 0.5, 0.09, 0.05, '#26282a', S.DARK); }
  // wheels, lamps, bumpers, plates
  for (const x of [-0.31 * L, 0.32 * L]) for (const s of [-1, 1]) { k.push(x, -H / 2 + 0.32, s * (hw - 0.1), 0, Math.PI / 2, 0); k.cyl(0, -0.105, 0, 0.32, 0.105, 0.32, '#1a1b1c', S.DARK, 18); k.cyl(0, s > 0 ? 0.106 : -0.112, 0, 0.2, s > 0 ? 0.112 : -0.106, 0.2, '#9b9fa1', S.METAL, 12); k.pop(); k.push(x, -H / 2 + 0.33, s * (hw - 0.01), 0, Math.PI / 2, 0); k.cyl(0, -0.012, 0, 0.385, 0.012, 0.385, '#0e0f10', S.DARK, 22); k.pop(); }
  for (const s of [-1, 1]) { k.box(L * 0.478, Y(0.49), s * hw * 0.64, 0.09, 0.12, 0.34, '#e6ebec', S.GLOSS); k.box(-L * 0.487, Y(0.54), s * hw * 0.7, 0.05, 0.13, 0.26, '#7c1714', S.GLOSS); }
  k.box(L * 0.492, Y(0.27), 0, 0.06, 0.16, W * 0.72, '#26282a', S.DARK); k.box(-L * 0.494, Y(0.27), 0, 0.05, 0.15, W * 0.74, '#26282a', S.DARK); k.box(L * 0.505, Y(0.33), 0, 0.02, 0.11, 0.5, '#e8e6df', S.PAINT); k.box(-L * 0.503, Y(0.42), 0, 0.02, 0.11, 0.5, '#e8e6df', S.PAINT);
  k.box(0, -H / 2 + 0.27, 0, L * 0.9, 0.12, W * 0.8, '#101112', S.DARK);
  if (taxi) { k.box(b[0] + 0.7, Y(1) + 0.06, 0, 0.18, 0.14, 0.5, '#efe9d2', S.PAINT); k.box(0, Y(0.5), 0, L * 0.7, 0.05, W + 0.006, '#1c1d1d', S.PAINT); }
  return k.geometry();
}
