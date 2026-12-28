// Where a point of an undamaged part is when the part breaks. Physics and drawing both use this, so a piece
// starts exactly where the part was drawn.
import { Curve } from './curve.js';
/** src: { type: 'rc', L, pose, split } | { type: 'slab', c: 12 corner numbers, w, d, sag } | { type: 'plain' }. part: side of the crack. */
export function placer(src, p0, q0) {
  if (src.type === 'rc') { const C = new Curve(); C.set({ ...src.pose, L: src.L, split: src.split }); return (u, y, z, part, o) => C.at(u, y, z, part || -1, o); }
  if (src.type === 'slab') { const c = src.c, { w, d, sag } = src, n = slabNormal(c); return (x, y, z, _, o) => { const s = x / w + 0.5, t = z / d + 0.5, a = (1 - s) * (1 - t), b = s * (1 - t), e = (1 - s) * t, f = s * t, k = Math.sqrt(Math.max(0, 16 * s * (1 - s) * t * (1 - t))) * sag, h = y - 0.1; for (let i = 0; i < 3; i++) o[i] = c[i] * a + c[3 + i] * b + c[6 + i] * e + c[9 + i] * f + n[i] * h; o[1] -= k; }; }
  const [x, y, z, w] = q0; return (a, b, c, _, o) => { const tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a); o[0] = p0[0] + a + w * tx + y * tz - z * ty; o[1] = p0[1] + b + w * ty + z * tx - x * tz; o[2] = p0[2] + c + w * tz + x * ty - y * tx; };
}
export function slabNormal(c) { const u = [0, 1, 2].map((k) => c[3 + k] - c[k] + c[9 + k] - c[6 + k]), v = [0, 1, 2].map((k) => c[6 + k] - c[k] + c[9 + k] - c[3 + k]), n = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]], l = Math.hypot(...n) || 1; return n.map((q) => q / l); }
