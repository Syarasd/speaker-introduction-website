// How much air is under every piece. Everything solid is put into a second, separate world, and each piece is lowered
// straight down there until it meets something. Nothing here touches the simulation or trusts what it says about itself.
import RAPIER from '@dimforge/rapier3d-compat';
import { KIND } from '../src/physics/shapes.js'; import { NPANEL, NCOL, SLAB_T, panelInfo, colSize, elemStory } from '../src/physics/building.js'; import { makePose, panelPose, columnPose } from '../src/physics/pose.js';
const P = makePose();
/** only: ids to measure (all pieces when left out); alone: a Set that receives those that touch nothing at all. Returns Map id -> metres of air (0 when touching). */
/** How deep each piece reaches into any other thing, by the same separate world. */
export const overlaps = (s, who = false) => airUnder(s, null, null, Object.assign(new Map(), who ? { who: new Map() } : {}));
export function airUnder(s, only, alone = null, deep = null) {
  const R = RAPIER, W = new R.World({ x: 0, y: 0, z: 0 }), f = s.frame, B = s.BP, at = new Map(), out = new Map(); W.createCollider(R.ColliderDesc.cuboid(400, 5, 400).setTranslation(0, -5, 0));
  for (let p = 0; p < NPANEL; p++) if (s.panelState[p] !== 2) { panelPose(f.X, ...s.panelN[p], P); const i = panelInfo(p); W.createCollider(R.ColliderDesc.cuboid(i.w / 2, SLAB_T / 2, i.d / 2).setTranslation(...P.p).setRotation({ x: P.q[0], y: P.q[1], z: P.q[2], w: P.q[3] })); }
  for (let e = 0; e < NCOL; e++) if (!f.dead(e)) { columnPose(f.X, f.Q, f.EN[e * 6], f.EN[e * 6 + 1], P); const h = colSize(elemStory(e)) / 2; W.createCollider(R.ColliderDesc.cuboid(h, Math.max(0.1, P.len / 2), h).setTranslation(...P.p).setRotation({ x: P.q[0], y: P.q[1], z: P.q[2], w: P.q[3] })); }
  for (const b of s.bodies) {
    if (!b.state || B[b.id * 7 + 1] < -20) continue; const o = b.id * 7; let c = null;
    if (b.hull) { const a = new Float32Array(b.hull.length * 3); b.hull.forEach((v, i) => a.set(v, i * 3)); c = R.ColliderDesc.convexHull(a); }
    c ||= R.ColliderDesc.cuboid(...(b.block || b.size).map((v) => Math.max(0.01, v / 2)));
    at.set(b.id, W.createCollider(c.setTranslation(B[o], B[o + 1], B[o + 2]).setRotation({ x: B[o + 3], y: B[o + 4], z: B[o + 5], w: B[o + 6] })));
  }
  if (deep) { W.step(); if (deep.who) { deep.of = new Map(); for (const [id, c] of at) deep.of.set(c.handle, id); } for (const [id, c] of at) { if (s.bodies[id].kind !== KIND.PIECE) continue; let d = 0; W.intersectionsWithShape(c.translation(), c.rotation(), c.shape, (o) => { const k = c.contactCollider(o, 0.01); if (k && -k.distance > d) { d = -k.distance; deep.who?.set(id, o.handle); } return true; }, undefined, undefined, c); deep.set(id, d); } W.free(); return deep; }
  W.step(); const down = { x: 0, y: -1, z: 0 };
  for (const b of s.bodies) { if (!at.has(b.id) || b.kind === KIND.CAR || (only && !only.has(b.id))) continue; const c = at.get(b.id), hit = W.castShape(c.translation(), c.rotation(), down, c.shape, 0.0, 120, false, undefined, undefined, c); if (alone) { let near = false; const grow = 0.05 + 0.012 * (Math.hypot(...b.vel) + 8), wide = R.ColliderDesc.roundConvexHull(Float32Array.from((b.hull || [0, 1, 2, 3, 4, 5, 6, 7].map((i) => b.size.map((v, k) => ((i >> k) & 1 ? 0.5 : -0.5) * v))).flat()), grow).shape; W.intersectionsWithShape(c.translation(), c.rotation(), wide, () => { near = true; return false; }, undefined, undefined, c); if (!near) alone.add(b.id); } let a = hit ? Math.max(0, hit.time_of_impact ?? hit.timeOfImpact ?? hit.toi ?? 0) : 120;
    // overlapping a neighbour that pushes it up is lying on it
    if (a > 0.05) W.intersectionsWithShape(c.translation(), c.rotation(), c.shape, (o) => { const k = c.contactCollider(o, 0.02); if (k && k.normal2.y > 0.25) { a = 0; return false; } return true; }, undefined, undefined, c);
    // the granular layer has no shape of its own; a piece standing in it is held by it
    if (a > 0.05) { const o = b.id * 7, k = s.cellAt(B[o], B[o + 2]); if (k >= 0 && B[o + 1] - lowest(b, B) < s.layer(k) + s.stones[k] + 0.05) a = 0; }
    // or a corner of it stands in the layer somewhere else than under its middle
    if (a > 0.05) { const o = b.id * 7, x = B[o + 3], y = B[o + 4], z = B[o + 5], w = B[o + 6]; for (const p of b.hull || [0, 1, 2, 3, 4, 5, 6, 7].map((i) => b.size.map((v, k) => ((i >> k) & 1 ? 0.5 : -0.5) * v))) { const tx = 2 * (y * p[2] - z * p[1]), ty = 2 * (z * p[0] - x * p[2]), tz = 2 * (x * p[1] - y * p[0]), X = B[o] + p[0] + w * tx + y * tz - z * ty, Y = B[o + 1] + p[1] + w * ty + z * tx - x * tz, Z = B[o + 2] + p[2] + w * tz + x * ty - y * tx, k = s.cellAt(X, Z); if (k >= 0 && Y < s.layer(k) + 0.05) { a = 0; break; } } }
    out.set(b.id, a); }
  W.free(); return out;
}
/** Distance from the centre of a piece down to its lowest point. */
export function lowest(b, B) { const o = b.id * 7, x = B[o + 3], y = B[o + 4], z = B[o + 5], w = B[o + 6], r = [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)]; if (b.hull) { let l = 1e9; for (const p of b.hull) l = Math.min(l, r[0] * p[0] + r[1] * p[1] + r[2] * p[2]); return -l; } return (Math.abs(r[0]) * b.size[0] + Math.abs(r[1]) * b.size[1] + Math.abs(r[2]) * b.size[2]) / 2; }
/** Parts of the frame that hang together: their lowest gap to what is below, their weight, and what holds them. */
export function blocks(s) {
  const f = s.frame, nn = f.nn, par = Int32Array.from({ length: nn }, (_, i) => i), find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }, join = (a, b) => { par[find(a)] = find(b); };
  const per = s.panelN[0] ? nn / (Math.max(...s.panelN[s.panelN.length - 1]) + 1 > 0 ? 1 : 1) : 0; void per; for (let e = 0; e < f.ne; e++) if (!f.dead(e)) join(f.EN[e * 6], f.EN[e * 6 + 1]); for (let p = 0; p < NPANEL; p++) if (s.panelState[p] !== 2) for (const n of s.panelN[p]) join(n, s.panelN[p][0]);
  for (let t = 0; t < f.nt; t++) if (!f.TN[t * 4 + 3]) join(f.TN[t * 4], f.TN[t * 4 + 1]); const out = new Map(); for (let i = 0; i < nn; i++) { if (s.nodeGone[i]) continue; const r = find(i); let g = out.get(r); if (!g) out.set(r, (g = { n: 0, base: false, W: 0, fn: 0, vy: 0, y: 1e9, ids: [] })); if (f.fixed[i] === 1) { g.base = true; continue; } g.n++; g.ids.push(i); g.W += f.mass[i]; g.vy += f.mass[i] * f.V[i * 3 + 1]; g.fn += (f.CN[i * 6 + 5] ? Math.max(0, f.C[i * f.CS + 9]) : 0) + Math.max(0, s.restMean[i * 3 + 1]); g.y = Math.min(g.y, f.X[i * 3 + 1]); }
  return [...out.values()].filter((g) => g.n).map((g) => ({ ...g, vy: g.vy / g.W }));
}
