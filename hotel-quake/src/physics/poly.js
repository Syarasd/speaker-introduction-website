// Convex pieces: cutting them with planes, their volume, and how they are sent to the page.
/** faces: [{ raw, n: [x,y,z], d, p: [[x,y,z], ...] }], points counter-clockwise seen from outside. raw: a broken face. */
export function box(lo, hi) {
  const v = (i) => [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]], F = [[[0, 4, 6, 2], [-1, 0, 0]], [[1, 3, 7, 5], [1, 0, 0]], [[0, 1, 5, 4], [0, -1, 0]], [[2, 6, 7, 3], [0, 1, 0]], [[0, 2, 3, 1], [0, 0, -1]], [[4, 5, 7, 6], [0, 0, 1]]];
  return F.map(([q, n]) => ({ raw: 0, n, d: Math.max(...q.map((i) => v(i).reduce((s, c, k) => s + c * n[k], 0))), p: q.map(v) }));
}
/** Prism over a convex outline [[x, z], ...] (counter-clockwise in x-z seen from above), y from -t/2 to t/2. rawEdges: which outline edges are broken. */
export function prism(poly, t, rawEdges = []) {
  let a = 0; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; }); let P = poly, R = poly.map((_, i) => rawEdges[i] ?? 1); if (a > 0) { P = poly.slice().reverse(); R = poly.map((_, i) => rawEdges[(poly.length * 2 - 2 - i) % poly.length] ?? 1); }
  const h = t / 2, f = [{ raw: 0, n: [0, 1, 0], d: h, p: P.map(([x, z]) => [x, h, z]) }, { raw: 0, n: [0, -1, 0], d: h, p: P.slice().reverse().map(([x, z]) => [x, -h, z]) }];
  P.forEach((p, i) => { const q = P[(i + 1) % P.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1e-9, n = [-(q[1] - p[1]) / l, 0, (q[0] - p[0]) / l]; f.push({ raw: R[i], n, d: n[0] * p[0] + n[2] * p[1], p: [[p[0], -h, p[1]], [q[0], -h, q[1]], [q[0], h, q[1]], [p[0], h, p[1]]] }); });
  return f;
}
/** Keeps the part with n.x <= d. The new face is a broken one. */
export function clip(faces, n, d, raw = 1) {
  const out = [], cut = [], D = (t) => t[0] * n[0] + t[1] * n[1] + t[2] * n[2] - d; let any = false;
  for (const f of faces) {
    const p = [], m = f.p.length; for (let i = 0; i < m; i++) { const a = f.p[i], b = f.p[(i + 1) % m], da = D(a), db = D(b); if (da <= 1e-9) p.push(a); else any = true; if (da <= 1e-9 !== db <= 1e-9) { const t = da / (da - db), c = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; p.push(c); cut.push(c); } }
    if (p.length > 2) out.push({ ...f, p });
  }
  if (!any) return faces; if (!out.length) return []; if (cut.length < 3) return out;
  const u = Math.abs(n[1]) < 0.9 ? [n[2], 0, -n[0]] : [0, -n[2], n[1]], l = Math.hypot(...u), U = u.map((v) => v / l), V = [n[1] * U[2] - n[2] * U[1], n[2] * U[0] - n[0] * U[2], n[0] * U[1] - n[1] * U[0]], c = [0, 1, 2].map((k) => cut.reduce((s, p) => s + p[k], 0) / cut.length), an = (p) => Math.atan2((p[0] - c[0]) * V[0] + (p[1] - c[1]) * V[1] + (p[2] - c[2]) * V[2], (p[0] - c[0]) * U[0] + (p[1] - c[1]) * U[1] + (p[2] - c[2]) * U[2]);
  const s = cut.map((p) => [an(p), p]).sort((a, b) => a[0] - b[0]).map((q) => q[1]).filter((p, i, A) => { const q = A[(i + A.length - 1) % A.length]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 1e-6; }); if (s.length > 2) out.push({ raw, n: n.slice(), d, p: s });
  return out;
}
export function measure(faces) {
  let v = 0; const c = [0, 0, 0]; for (const f of faces) for (let i = 1; i < f.p.length - 1; i++) { const a = f.p[0], b = f.p[i], e = f.p[i + 1], w = (a[0] * (b[1] * e[2] - b[2] * e[1]) - a[1] * (b[0] * e[2] - b[2] * e[0]) + a[2] * (b[0] * e[1] - b[1] * e[0])) / 6; v += w; for (let k = 0; k < 3; k++) c[k] += (w * (a[k] + b[k] + e[k])) / 4; }
  return { v, c: v > 1e-9 ? c.map((q) => q / v) : [0, 0, 0] };
}
export const points = (faces) => { const s = new Map(); for (const f of faces) for (const p of f.p) s.set(Math.round(p[0] * 1000) * 73856093 + Math.round(p[1] * 1000) * 19349663 + Math.round(p[2] * 1000) * 83492791, p); return [...s.values()]; };
export const moved = (faces, o) => faces.map((f) => ({ raw: f.raw, n: f.n, d: f.d - (f.n[0] * o[0] + f.n[1] * o[1] + f.n[2] * o[2]), p: f.p.map((p) => [p[0] - o[0], p[1] - o[1], p[2] - o[2]]) }));
export const extent = (faces) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const f of faces) for (const p of f.p) for (let k = 0; k < 3; k++) { const v = p[k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } return { lo, hi, size: hi.map((v, k) => v - lo[k]) }; };
/** Cuts one piece into about n: each cut goes through the longest direction, tilted and off-centre, so no two are alike. */
export function shatter(faces, n, r, tilt = 0.5) {
  let list = [faces]; while (list.length < n) {
    let b = 0, big = -1; list.forEach((f, i) => { const v = measure(f).v; if (v > big) { big = v; b = i; } }); const f = list[b], e = extent(f), ax = e.size.indexOf(Math.max(...e.size)), thin = e.size.indexOf(Math.min(...e.size)), m = [0, 0, 0]; m[ax] = 1; for (let k = 0; k < 3; k++) if (k !== ax) m[k] = (r() - 0.5) * 2 * tilt * (k === thin && e.size[thin] < 0.35 * e.size[ax] ? 0.25 : 1);
    const l = Math.hypot(...m), q = m.map((v) => v / l), at = 0.5 + (r() - 0.5) * 0.5, c = e.lo.map((v, k) => (k === ax ? v + e.size[k] * at : v + e.size[k] / 2)), d = q[0] * c[0] + q[1] * c[1] + q[2] * c[2], A = clip(f, q, d), B = clip(f, q.map((v) => -v), -d); if (!A.length || !B.length) break; list.splice(b, 1, A, B);
  }
  return list;
}
export function pack(faces) { const n = faces.reduce((s, f) => s + 6 + f.p.length * 3, 1), a = new Float32Array(n); let o = 0; a[o++] = faces.length; for (const f of faces) { a[o++] = f.raw; a[o++] = f.n[0]; a[o++] = f.n[1]; a[o++] = f.n[2]; a[o++] = f.d; a[o++] = f.p.length; for (const p of f.p) { a[o++] = p[0]; a[o++] = p[1]; a[o++] = p[2]; } } return a; }
export function unpack(a) { let o = 0; const n = a[o++], out = []; for (let i = 0; i < n; i++) { const f = { raw: a[o], n: [a[o + 1], a[o + 2], a[o + 3]], d: a[o + 4], p: [] }, m = a[o + 5]; o += 6; for (let k = 0; k < m; k++) { f.p.push([a[o], a[o + 1], a[o + 2]]); o += 3; } out.push(f); } return out; }
