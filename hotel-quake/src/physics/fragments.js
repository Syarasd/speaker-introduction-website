// What happens when parts break: pieces are cut from the shape the part had, stay tied by their surviving bars,
// and break up further by the energy of each impact. Mixed into Simulation.
import { B as BD, STORIES, PER_FLOOR, NCOL, NPANEL, SLAB_T, BEAM_D, BEAM_B, FACADE, PANELS_PER_FLOOR, elemStory, isXBeam, beamInfo, panelInfo, panelLevel, beamId, colSize } from './building.js';
import { beamPose, beamHalf, panelPose } from './pose.js';
import { KIND, MAT, slabParts } from './shapes.js';
import { box, prism, clip, measure, points, moved, extent, shatter, pack } from './poly.js';
import { shapeOf, rawState, expand, posture } from './memberstate.js';
import { placer } from './place.js';
import { quatMul, qRot } from './sim.js';
import { MAXB, MAXU } from './limits.js';

import { DENSITY } from './breaking.js';
export { DENSITY };
const conj = (q) => [-q[0], -q[1], -q[2], q[3]], len3 = (v) => Math.hypot(v[0], v[1], v[2]);
const frameOf = (ex, ey) => { const l = len3(ex) || 1; ex = ex.map((v) => v / l); const d = ey[0] * ex[0] + ey[1] * ex[1] + ey[2] * ex[2]; ey = ey.map((v, k) => v - d * ex[k]); const m = len3(ey) || 1; ey = ey.map((v) => v / m); const ez = [ex[1] * ey[2] - ex[2] * ey[1], ex[2] * ey[0] - ex[0] * ey[2], ex[0] * ey[1] - ex[1] * ey[0]], t = ex[0] + ey[1] + ez[2]; let x, y, z, w; if (t > 0) { const s = 0.5 / Math.sqrt(t + 1); w = 0.25 / s; x = (ey[2] - ez[1]) * s; y = (ez[0] - ex[2]) * s; z = (ex[1] - ey[0]) * s; } else if (ex[0] > ey[1] && ex[0] > ez[2]) { const s = 2 * Math.sqrt(1 + ex[0] - ey[1] - ez[2]); w = (ey[2] - ez[1]) / s; x = 0.25 * s; y = (ey[0] + ex[1]) / s; z = (ez[0] + ex[2]) / s; } else if (ey[1] > ez[2]) { const s = 2 * Math.sqrt(1 + ey[1] - ex[0] - ez[2]); w = (ez[0] - ex[2]) / s; x = (ey[0] + ex[1]) / s; y = 0.25 * s; z = (ez[1] + ey[2]) / s; } else { const s = 2 * Math.sqrt(1 + ez[2] - ex[0] - ey[1]); w = (ex[1] - ey[0]) / s; x = (ez[0] + ex[2]) / s; y = (ez[1] + ey[2]) / s; z = 0.25 * s; } return [x, y, z, w]; };

export const Fragments = {
  // ---- origin of a family of pieces -----------------------------------------------------------
  addRoot(src, p0, q0) { const id = this.roots.length, r = { id, src, p0, q0, at: placer(src, p0, q0) }; this.roots.push(r); this.emit('root', p0[0], p0[1], p0[2], 0, { id, src, p0, q0 }); return r; },
  /**
   * One rigid piece. poly: its outline in the undamaged part; part: side of the crack; from: the piece it came off, or null;
   * motion(p): velocity of the part at a place; spin: its rotation.
   */
  addPiece(root, mat, poly, mass, motion, spin, { part = 0, from = null, friction = 0.6 } = {}) {
    if (!this.room() || !poly.length) { this.toFines(from ? this.bodyPos(from) : root.p0, mass); return -1; }
    const iq = conj(root.q0), o = [0, 0, 0], local = (p) => { root.at(p[0], p[1], p[2], part, o); return qRot(iq, [o[0] - root.p0[0], o[1] - root.p0[1], o[2] - root.p0[2]]); }, m = measure(poly), off = local(m.c), top = mat === MAT.BEAM && root.src.type === 'rc' ? BEAM_D / 2 - SLAB_T - 0.015 : 1e9, at = new Map(), P = [], put = (p) => { const k = p[0].toFixed(3) + p[1].toFixed(3) + p[2].toFixed(3); let i = at.get(k); if (i === undefined) { const l = local(p[1] > top ? [p[0], top, p[2]] : p);/* the top of a beam is cast into the floor */ at.set(k, (i = P.length)); P.push([l[0] - off[0], l[1] - off[1], l[2] - off[2]]); } return i; }, F = poly.map((f) => [...new Set(f.p.map(put))]).filter((f) => f.length > 2);
    let p, q; if (from) { const i = from.id * 7, B = this.BP, r = [off[0] - from.off[0], off[1] - from.off[1], off[2] - from.off[2]]; q = [B[i + 3], B[i + 4], B[i + 5], B[i + 6]]; const w = qRot(q, r); p = [B[i] + w[0], B[i + 1] + w[1], B[i + 2] + w[2]]; } else { q = root.q0.slice(); const w = qRot(q, off); p = [root.p0[0] + w[0], root.p0[1] + w[1], root.p0[2] + w[2]]; }
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const v of P) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v[k]); hi[k] = Math.max(hi[k], v[k]); }
    const id = this.addBody({ kind: KIND.PIECE, p, q, size: hi.map((v, k) => Math.max(0.03, v - lo[k])), v: motion(p), w: spin, mass, friction, solid: { p: P, f: F }, mat, extra: { root: root.id, off, part, mat, poly: pack(poly) } });
    if (id >= 0) { const b = Object.assign(this.bodies[id], { root, off, part, mat, poly, volume: m.v }); root.full ||= extent(poly).size; if (!from) root.whole = (root.whole || 0) + mass; root.lumps = (root.lumps || 0) + mass; this.giveGrain(b); } return id;
  },
  room() { return this.uids < MAXU && (this.bodies.length < MAXB || (this.spare.length > this.spareAt && this.spare[this.spareAt][1] < this.ticks - 4)); },
  bodyPos(b) { const o = b.id * 7; return [this.BP[o], this.BP[o + 1], this.BP[o + 2]]; },

  // ---- members --------------------------------------------------------------------------------
  /** The state a member is drawn in, with its ends where the solver has them now. */
  memberSource(e) {
    this.det.activate(e); this.reportBends(e); const f = this.frame, a = f.EN[e * 6], b = f.EN[e * 6 + 1], raw = rawState(this.det, f, e), J = this.det.J, JS = this.det.JS, G = this.twists ||= new Float32Array(f.nn * 2); for (const n of [a, b]) { G[n * 2] = J[n * JS]; G[n * 2 + 1] = J[n * JS + 1]; }
    return { type: 'rc', L: shapeOf(e).L, raw, split: !!raw.ck?.split, pose: posture(f.X, f.Q, G, e, a, b, raw, this.det.section(e).set.Lp) };
  },
  frameFor(src) { const { p0, p1, Y0, Y1 } = src.pose; return frameOf([p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], Y0.map((v, k) => v + Y1[k])); },
  /** Cuts a member along its crack or lets it go whole, and ties the parts to the joints by the bars that are left. */
  breakMember(e, loose = false) {
    const f = this.frame, a = f.EN[e * 6], b = f.EN[e * 6 + 1], src = this.memberSource(e), { h, b: wide, L } = shapeOf(e), h0 = this.det.health(e), ck = src.raw.ck, { p0, p1, Y0, Y1 } = src.pose; this.beginDebris();
    const ex = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], q0 = frameOf(ex, Y0.map((v, k) => v + Y1[k])), c0 = p0.map((v, k) => (v + p1[k]) / 2), root = this.addRoot(src, c0, q0);
    let whole = box([0, -h / 2, -wide / 2], [L, h / 2, wide / 2]); const V0 = measure(whole).v, mass = this.model.elemMass[e] - (e < NCOL ? 0 : this.facadeLeft(e)) - this.shed[e];
    const v0 = this.endVel(a, p0.map((v, k) => v - f.X[a * 3 + k]), [0, 0, 0]), v1 = this.endVel(b, p1.map((v, k) => v - f.X[b * 3 + k]), [0, 0, 0]), len = Math.max(0.3, len3(ex)), c = ex.map((v) => v / len), dv = v1.map((v, k) => v - v0[k]), W = f.W, tw = 0.5 * [0, 1, 2].reduce((s, k) => s + c[k] * (W[a * 3 + k] + W[b * 3 + k]), 0);
    const spin = [(c[1] * dv[2] - c[2] * dv[1]) / len + c[0] * tw, (c[2] * dv[0] - c[0] * dv[2]) / len + c[1] * tw, (c[0] * dv[1] - c[1] * dv[0]) / len + c[2] * tw], motion = (p) => { const r = p.map((v, k) => v - c0[k]); return [0, 1, 2].map((k) => (v0[k] + v1[k]) / 2 + spin[(k + 1) % 3] * r[(k + 2) % 3] - spin[(k + 2) % 3] * r[(k + 1) % 3]); };
    // core that has crumbled away at an end is gone from there
    for (let s = 0; s < 2; s++) { const gone = Math.min(1, h0.core[s] / 10); if (gone > 0.3) { const cut = wide * (0.15 + 0.35 * gone); whole = clip(whole, [s ? 1 : -1, 0, 0], s ? L - cut : -cut); } }
    const cuts = ck?.split ? [[-1, clip(whole, [1, ck.tan * ck.ny, ck.tan * ck.nz], ck.at * L)], [1, clip(whole, [-1, -ck.tan * ck.ny, -ck.tan * ck.nz], -ck.at * L)]] : [[0, whole]]; let used = 0, V1 = V0; const ids = [];
    // where a blast has taken the concrete away there is nothing but bars between the two ends
    for (const q of this.det.holes?.get(e) || []) { if (q.part < 0.55) continue; const lo = q.u * L - q.r, hi = q.u * L + q.r, next = []; for (const [part, poly] of cuts) { const x = poly.length ? extent(poly) : null; if (!x || x.hi[0] < lo || x.lo[0] > hi) { next.push([part, poly]); continue; } const A = clip(poly, [1, 0, 0], lo), B = clip(poly, [-1, 0, 0], -hi); if (A.length > 3 && lo > x.lo[0] + 0.1) next.push([part, A]); if (B.length > 3 && hi < x.hi[0] - 0.1) next.push([part, B]); } cuts.length = 0; cuts.push(...next); V1 = cuts.reduce((t, c) => t + (c[1].length ? measure(c[1]).v : 0), 0) || V0; }
    for (const [part, poly] of cuts) { if (!poly.length) continue; const m = (mass * measure(poly).v) / V1; used += m; ids.push([part, this.addPiece(root, e < NCOL ? MAT.COLUMN : MAT.BEAM, poly, m, motion, spin, { part }), extent(poly)]); }
    if (mass - used > 1) this.toFines(c0, mass - used); this.bodiesOf.set(e, ids.map((q) => q[1]));
    if (loose) return ids.map((q) => q[1]);
    // which bars still hold? A sound end keeps its part standing; a hinge lets it swing; torn bars let go.
    for (const s of [0, 1]) {
      const n = s ? b : a, hit = ids.find(([, , x]) => (s ? x.hi[0] > L - 0.45 : x.lo[0] < 0.45)); if (!hit || hit[1] < 0 || this.nodeGone[n]) continue; const torn = (h0.broken[s] + 0.5 * h0.pulled[s]) / h0.nb, j = n >= PER_FLOOR ? this.det.joint(n).ax : 1;
      if (torn > 0.72) continue; const firm = torn < 0.2 && h0.core[s] < 3 && j > 0.6 && hit[0] !== 0, body = this.bodies[hit[1]], end = s ? p1 : p0;
      if (firm && body.state === 1) this.plant(body, n); else this.tie(body, n, end, h0.nb * (1 - torn), this.det.section(e).bars[0].d);
    }
    if (V1 !== V0) for (let i = 1; i < ids.length; i++) { const A = this.bodies[ids[i - 1][1]], B = this.bodies[ids[i][1]], o = [0, 0, 0]; if (!A || !B || B.state !== 1) continue; root.at((ids[i - 1][2].hi[0] + ids[i][2].lo[0]) / 2, 0, 0, 0, o); const from = A.state === 1 ? [A, B] : [B, A.state === 4 ? A.attach.node : A]; this.tie(from[0], from[1], o, h0.nb * 0.8, this.det.section(e).bars[0].d, { most: 2.4 }); }
    return ids.map((q) => q[1]);
  },
  /** Facade weight that still hangs on an edge beam. */
  facadeLeft(e) { return beamInfo(e).edge ? FACADE * beamInfo(e).len : 0; },
  columnGone(e) {
    const f = this.frame, o = f.EN[e * 6 + 1] * 3, a = f.EN[e * 6] * 3; this.places.push([e, this.det.place(e), this.time]); this.breakMember(e);
    this.emit('crush', (f.X[a] + f.X[o]) / 2, (f.X[a + 1] + f.X[o + 1]) / 2, (f.X[a + 2] + f.X[o + 2]) / 2, 3e5 + f.el(e, 'Ep') * 0.2, { id: e, final: true }); this.stats.colsGone++; this.removeElement(e);
  },
  beamGone(e) { const f = this.frame, x = f.EN[e * 6] * 3; this.breakMember(e); this.stats.beamsGone++; this.emit('beam', f.X[x], f.X[x + 1], f.X[x + 2], f.el(e, 'Ep'), { id: e }); this.removeElement(e); },
  memberBody(e) { return this.breakMember(e, true)[0] ?? -1; },

  // ---- floors ---------------------------------------------------------------------------------------
  panelSource(p) { const X = this.frame.X, c = []; for (const n of this.panelN[p]) c.push(X[n * 3], X[n * 3 + 1], X[n * 3 + 2]); const { w, d } = panelInfo(p); return { type: 'slab', p, c, w, d, sag: 0.16 * (this.panelCrack[p] / 240) ** 2 }; },
  panelGone(p, hang = true) {
    if (this.panelState[p] === 2) return; const f = this.frame, n = this.panelN[p]; this.beginDebris(); const P = panelPose(f.X, ...n, this.pose), mo = this.panelMotion(P, n), src = this.panelSource(p), p0 = P.p.slice(), q0 = P.q.slice(), root = this.addRoot(src, p0, q0), level = panelLevel(p), info = panelInfo(p);
    this.panelState[p] = 2; this.stats.panelsGone++; for (let k = 0; k < 2; k++) f.TN[(p * 2 + k) * 4 + 3] = 1; for (const i of n) if (!f.fixed[i]) f.mass[i] = Math.max(6000, f.mass[i] - this.model.panelMass[p] / 4); this.emit('slab', p0[0], p0[1], p0[2], 2e5, { id: p });
    const motion = (q) => { const r = q.map((v, k) => v - p0[k]); return [0, 1, 2].map((k) => mo.v[k] + mo.w[(k + 1) % 3] * r[(k + 2) % 3] - mo.w[(k + 2) % 3] * r[(k + 1) % 3]); }, list = slabParts(p).map((s) => ({ ...s, f: prism(s.poly, SLAB_T, s.raw) })), V = list.reduce((s, q) => s + measure(q.f).v, 0), out = [], mass = this.loseRoom(p, mo, p0); 
    for (const s of list) out.push(this.addPiece(root, MAT.SLAB, s.f, (mass * measure(s.f).v) / V, motion, mo.w));
    if (!hang) return; const o = [0, 0, 0], X2 = info.w / 2 - 0.25, Z2 = info.d / 2 - 0.25, edges = { x0: beamId(level, info.edges.x0), x1: beamId(level, info.edges.x1), z0: beamId(level, info.edges.z0), z1: beamId(level, info.edges.z1) };
    list.forEach((s, i) => { if (out[i] < 0) return; const body = this.bodies[out[i]]; if (body.state !== 1) return; let best = null;
      s.poly.forEach((a, k) => { if (s.raw[k] !== 2) return; const b = s.poly[(k + 1) % s.poly.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), side = Math.abs(a[0] - b[0]) < 1e-3 ? (a[0] < 0 ? 'x0' : 'x1') : a[1] < 0 ? 'z0' : 'z1', e = edges[side]; if (f.dead(e) || this.elemDamage[e] > 235 || l < 0.8) return; if (!best || l > best.l) best = { l, a, b, e }; }); void X2; void Z2;
      // bars of the floor run on into the beam: the part hangs on them along its longest edge
      if (best) { const { a, b, e, l } = best, na = f.EN[e * 6], nb = f.EN[e * 6 + 1], near = (q) => { root.at(q[0], 0, q[1], 0, o); const da = Math.hypot(o[0] - f.X[na * 3], o[2] - f.X[na * 3 + 2]), db = Math.hypot(o[0] - f.X[nb * 3], o[2] - f.X[nb * 3 + 2]); return da < db ? na : nb; }; for (const t of [0.12, 0.88]) { const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], n2 = near(q); if (this.nodeGone[n2]) continue; root.at(q[0], -0.03, q[1], 0, o); this.tie(body, n2, o.slice(), Math.max(2, (l / 0.18) * 0.4), 0.01); } }
      // and across each crack from one part to the next
      s.poly.forEach((a, k) => { if (s.raw[k] !== 1) return; const b = s.poly[(k + 1) % s.poly.length]; for (let j = 0; j < i; j++) { if (out[j] < 0 || this.bodies[out[j]].state !== 1) continue; const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], q = list[j]; let touch = false; q.poly.forEach((c, m) => { if (q.raw[m] !== 1) return; const d = q.poly[(m + 1) % q.poly.length], L = Math.hypot(d[0] - c[0], d[1] - c[1]) || 1, u = ((mid[0] - c[0]) * (d[0] - c[0]) + (mid[1] - c[1]) * (d[1] - c[1])) / L, h = Math.abs((mid[0] - c[0]) * (d[1] - c[1]) - (mid[1] - c[1]) * (d[0] - c[0])) / L; if (h < 0.05 && u > 0 && u < L) touch = true; }); if (touch) { root.at(mid[0], 0, mid[1], 0, o); this.tie(body, this.bodies[out[j]], o.slice(), Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.18, 0.01); break; } } });
    });
  },
  panelBy(w) { const c = w.nodes[0] % PER_FLOOR, d = w.nodes[1] % PER_FLOOR; return Math.max(0, BD.panels.findIndex((q) => q.j.includes(c) && q.j.includes(d))); },
  /** The ground floor's walls stand on the foundation; their weight is counted with the floor above. */
  lobbyWalls(w) { const p = this.panelBy(w); if (this.panelState[p] === 2) return 0; const m = Math.max(0, this.left[p] - this.model.panelSlabMass[p]) * 0.5; this.left[p] -= m; return m; },
  /** A core wall comes apart along its two diagonal cracks into four wedges. */
  wallGone(w, mat = MAT.CORE) {
    const f = this.frame, X = f.X, V = f.V, [a, b, c, d] = w.nodes; if (w.nodes.some((n) => this.nodeGone[n])) return; this.beginDebris(); const mid = (k) => (X[a * 3 + k] + X[b * 3 + k] + X[c * 3 + k] + X[d * 3 + k]) / 4, ex = [0, 1, 2].map((k) => X[b * 3 + k] - X[a * 3 + k] + X[d * 3 + k] - X[c * 3 + k]), ey = [0, 1, 2].map((k) => X[c * 3 + k] - X[a * 3 + k] + X[d * 3 + k] - X[b * 3 + k]), p0 = [mid(0), mid(1) - SLAB_T / 2, mid(2)], q0 = frameOf(ex, ey), l = w.len - 0.7, h = Math.max(0.8, len3(ey) / 2 - SLAB_T - 0.06), v = [0, 1, 2].map((k) => (V[a * 3 + k] + V[b * 3 + k] + V[c * 3 + k] + V[d * 3 + k]) / 4), root = this.addRoot({ type: 'plain', wall: 1 }, p0, q0), all = box([-l / 2, -h / 2, -w.thick / 2], [l / 2, h / 2, w.thick / 2]), n1 = [h, -l, 0], n2 = [h, l, 0], L = Math.hypot(h, l), u1 = n1.map((q) => q / L), u2 = n2.map((q) => q / L), pn = w.story > 0 ? (w.story - 1) * PANELS_PER_FLOOR + this.panelBy(w) : -1, room = pn >= 0 && this.panelState[pn] !== 2 ? Math.max(0, this.left[pn] - this.model.panelSlabMass[pn]) : 0, M = Math.min(l * h * w.thick * DENSITY, pn < 0 ? this.lobbyWalls(w) : room); if (M < 50) return; if (pn >= 0) this.left[pn] -= M;
    for (const [s1, s2] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const poly = clip(clip(all, u1.map((q) => q * s1), 0.02 * this.random()), u2.map((q) => q * s2), 0.02 * this.random()); if (poly.length) this.addPiece(root, mat, poly, M * measure(poly).v / (l * h * w.thick), () => v, [0, 0, 0]); }
  },

  /** Breaks a piece at once, as by a blow of this change of speed. */
  breakBody(b, dv = 5, force = false, at = null) { if (b.state !== 1 || b.kind !== KIND.PIECE) return; void force; this.fracture(b, dv, at || this.bodyPos(b), this.overloaded(b, dv)); },
};
void STORIES; void BEAM_D; void BEAM_B; void colSize; void NPANEL; void BD; void elemStory; void isXBeam; void moved; void extent; void expand; void beamPose; void beamHalf;
