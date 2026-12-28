// What happens when parts break: pieces are cut from the shape the part had, stay tied by their surviving bars,
// and break up further by the energy of each impact. Mixed into Simulation.
import RAPIER from '@dimforge/rapier3d-compat';
import { B as BD, STORIES, PER_FLOOR, NCOL, NPANEL, SLAB_T, BEAM_D, BEAM_B, FACADE, PANELS_PER_FLOOR, elemStory, isXBeam, beamInfo, panelInfo, panelLevel, beamId, colSize } from './building.js';
import { beamPose, beamHalf, panelPose } from './pose.js';
import { KIND, MAT, slabParts } from './shapes.js';
import { box, prism, clip, measure, points, moved, extent, shatter, pack } from './poly.js';
import { shapeOf, rawState, expand, posture } from './memberstate.js';
import { placer } from './place.js';
import { quatMul, qRot } from './sim.js';
import { MAXB } from './limits.js';

export const DENSITY = 2400;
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
    if (this.bodies.length >= MAXB || !poly.length) { this.toFines(from ? this.bodyPos(from) : root.p0, mass); return -1; }
    const iq = conj(root.q0), o = [0, 0, 0], local = (p) => { root.at(p[0], p[1], p[2], part, o); return qRot(iq, [o[0] - root.p0[0], o[1] - root.p0[1], o[2] - root.p0[2]]); }, m = measure(poly), off = local(m.c), top = mat === MAT.BEAM ? BEAM_D / 2 - SLAB_T - 0.015 : 1e9, P = points(poly).map((p) => { const l = local(p[1] > top ? [p[0], top, p[2]] : p);/* the top of a beam is cast into the floor */ return [l[0] - off[0], l[1] - off[1], l[2] - off[2]]; });
    let p, q; if (from) { const i = from.id * 7, B = this.BP, r = [off[0] - from.off[0], off[1] - from.off[1], off[2] - from.off[2]]; q = [B[i + 3], B[i + 4], B[i + 5], B[i + 6]]; const w = qRot(q, r); p = [B[i] + w[0], B[i + 1] + w[1], B[i + 2] + w[2]]; } else { q = root.q0.slice(); const w = qRot(q, off); p = [root.p0[0] + w[0], root.p0[1] + w[1], root.p0[2] + w[2]]; }
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const v of P) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v[k]); hi[k] = Math.max(hi[k], v[k]); }
    const id = this.addBody({ kind: KIND.PIECE, p, q, size: hi.map((v, k) => Math.max(0.03, v - lo[k])), v: motion(p), w: spin, mass, friction, hull: P, block: mat === MAT.SLAB ? null : hi.map((v, k) => v - lo[k]), fill: mat === MAT.SLAB ? 1 : m.v, extra: { root: root.id, off, part, mat, poly: pack(poly) } });
    if (id >= 0) Object.assign(this.bodies[id], { root, off, part, mat, poly, volume: m.v }); return id;
  },
  bodyPos(b) { const o = b.id * 7; return [this.BP[o], this.BP[o + 1], this.BP[o + 2]]; },

  // ---- members --------------------------------------------------------------------------------
  /** The state a member is drawn in, with its ends where the solver has them now. */
  memberSource(e) {
    this.det.activate(e); this.reportBends(e); const f = this.frame, a = f.EN[e * 6], b = f.EN[e * 6 + 1], raw = rawState(this.det, f, e), J = this.det.J, JS = this.det.JS, G = this.twists ||= new Float32Array(f.nn * 2); for (const n of [a, b]) { G[n * 2] = J[n * JS]; G[n * 2 + 1] = J[n * JS + 1]; }
    return { type: 'rc', L: shapeOf(e).L, raw, split: !!raw.ck?.split, pose: posture(f.X, f.Q, G, e, a, b, raw, this.det.section(e).set.Lp) };
  },
  /** Cuts a member along its crack or lets it go whole, and ties the parts to the joints by the bars that are left. */
  breakMember(e, loose = false) {
    const f = this.frame, a = f.EN[e * 6], b = f.EN[e * 6 + 1], src = this.memberSource(e), { h, b: wide, L } = shapeOf(e), h0 = this.det.health(e), ck = src.raw.ck, { p0, p1, Y0, Y1 } = src.pose; this.beginDebris();
    const ex = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], q0 = frameOf(ex, Y0.map((v, k) => v + Y1[k])), c0 = p0.map((v, k) => (v + p1[k]) / 2), root = this.addRoot(src, c0, q0);
    let whole = box([0, -h / 2, -wide / 2], [L, h / 2, wide / 2]); const V0 = measure(whole).v, mass = this.model.elemMass[e] - (e < NCOL ? 0 : this.facadeLeft(e)) - this.shed[e];
    const v0 = this.endVel(a, p0.map((v, k) => v - f.X[a * 3 + k]), [0, 0, 0]), v1 = this.endVel(b, p1.map((v, k) => v - f.X[b * 3 + k]), [0, 0, 0]), len = Math.max(0.3, len3(ex)), c = ex.map((v) => v / len), dv = v1.map((v, k) => v - v0[k]), W = f.W, tw = 0.5 * [0, 1, 2].reduce((s, k) => s + c[k] * (W[a * 3 + k] + W[b * 3 + k]), 0);
    const spin = [(c[1] * dv[2] - c[2] * dv[1]) / len + c[0] * tw, (c[2] * dv[0] - c[0] * dv[2]) / len + c[1] * tw, (c[0] * dv[1] - c[1] * dv[0]) / len + c[2] * tw], motion = (p) => { const r = p.map((v, k) => v - c0[k]); return [0, 1, 2].map((k) => (v0[k] + v1[k]) / 2 + spin[(k + 1) % 3] * r[(k + 2) % 3] - spin[(k + 2) % 3] * r[(k + 1) % 3]); };
    // core that has crumbled away at an end is gone from there
    for (let s = 0; s < 2; s++) { const gone = Math.min(1, h0.core[s] / 10); if (gone > 0.3) { const cut = wide * (0.15 + 0.35 * gone); whole = clip(whole, [s ? 1 : -1, 0, 0], s ? L - cut : -cut); } }
    const cuts = ck?.split ? [[-1, clip(whole, [1, ck.tan * ck.ny, ck.tan * ck.nz], ck.at * L)], [1, clip(whole, [-1, -ck.tan * ck.ny, -ck.tan * ck.nz], -ck.at * L)]] : [[0, whole]]; let used = 0; const ids = [];
    for (const [part, poly] of cuts) { if (!poly.length) continue; const m = (mass * measure(poly).v) / V0; used += m; ids.push([part, this.addPiece(root, e < NCOL ? MAT.COLUMN : MAT.BEAM, poly, m, motion, spin, { part })]); }
    if (mass - used > 1) this.toFines(c0, mass - used); this.bodiesOf.set(e, ids.map((q) => q[1]));
    if (loose) return ids.map((q) => q[1]);
    // which bars still hold? A sound end keeps its part standing; a hinge lets it swing; torn bars let go.
    for (const s of [0, 1]) {
      const n = s ? b : a, hit = ids.find(([part]) => part === 0 || (part > 0) === (s === 1)); if (!hit || hit[1] < 0 || this.nodeGone[n]) continue; const torn = (h0.broken[s] + 0.5 * h0.pulled[s]) / h0.nb, j = n >= PER_FLOOR ? this.det.joint(n).ax : 1;
      if (torn > 0.72) continue; const firm = torn < 0.2 && h0.core[s] < 3 && j > 0.6 && hit[0] !== 0, body = this.bodies[hit[1]], end = s ? p1 : p0;
      if (firm && body.state === 1) this.plant(body, n); else this.tie(body, n, end, h0.nb * (1 - torn), this.det.section(e).bars[0].d);
    }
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

  // ---- parts that stay standing on a joint ------------------------------------------------------
  plant(b, n) {
    const f = this.frame, Q = f.Q, iq = [-Q[n * 4 + 1], -Q[n * 4 + 2], -Q[n * 4 + 3], Q[n * 4]], P = this.bodyPos(b), o = b.id * 7; b.rb.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true); b.col.setCollisionGroups(((1 << 16) | 2) >>> 0); b.state = 4; b.since = this.ticks; b.attach = { node: n, off: qRot(iq, [P[0] - f.X[n * 3], P[1] - f.X[n * 3 + 1], P[2] - f.X[n * 3 + 2]]), q: quatMul(iq, [this.BP[o + 3], this.BP[o + 4], this.BP[o + 5], this.BP[o + 6]]) }; if (b.counted) this.activeN--;
  },
  followNode(b) {
    const f = this.frame, n = b.attach.node; if (this.nodeGone[n]) return this.unplant(b); const Q = [f.Q[n * 4 + 1], f.Q[n * 4 + 2], f.Q[n * 4 + 3], f.Q[n * 4]], r = qRot(Q, b.attach.off), q = quatMul(Q, b.attach.q), p = [f.X[n * 3] + r[0], f.X[n * 3 + 1] + r[1], f.X[n * 3 + 2] + r[2]];
    b.rb.setNextKinematicTranslation({ x: p[0], y: p[1], z: p[2] }); b.rb.setNextKinematicRotation({ x: q[0], y: q[1], z: q[2], w: q[3] }); this.writePose(b.id, p, q); const V = f.V; b.vel[0] = V[n * 3]; b.vel[1] = V[n * 3 + 1]; b.vel[2] = V[n * 3 + 2];
    // a floor that comes down on it, or up against it, breaks it off
    if ((this.ticks + b.id) % 4 === 0 && this.trapped(b)) this.unplant(b, true);
  },
  unplant(b, crushed = false) { if (b.state !== 4) return; b.rb.setBodyType(RAPIER.RigidBodyType.Dynamic, true); b.col.setCollisionGroups(((2 << 16) | 7) >>> 0); b.state = 1; b.attach = null; b.born = this.time; if (b.counted) this.activeN++; b.rb.setLinvel({ x: b.vel[0], y: b.vel[1], z: b.vel[2] }, true); { const o = b.id * 7, P = this.BP; if (this.afterStep && b.since === this.ticks) for (let k = 0; k < 3; k++) P[o + k] += b.vel[k] * 0.008; b.rb.setTranslation({ x: P[o], y: P[o + 1], z: P[o + 2] }, true); b.late = this.ticks; } if (crushed) this.breakBody(b, 6, true); },

  // ---- bars between a piece and what it hangs on --------------------------------------------------
  /** to: a joint number, or another piece. */
  tie(b, to, at, bars, d) {
    if (this.ties.length > 900 || b.state !== 1 || (typeof to !== 'number' && to.state !== 1)) return; const R = RAPIER, P = this.bodyPos(b), o = b.id * 7, iq = conj([this.BP[o + 3], this.BP[o + 4], this.BP[o + 5], this.BP[o + 6]]), la = qRot(iq, at.map((v, k) => v - P[k])); let rb, lb, anchor = null;
    if (typeof to === 'number') { const f = this.frame, n = to, Q = f.Q; anchor = this.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(f.X[n * 3], f.X[n * 3 + 1], f.X[n * 3 + 2]).setRotation({ x: Q[n * 4 + 1], y: Q[n * 4 + 2], z: Q[n * 4 + 3], w: Q[n * 4] })); rb = anchor; lb = qRot([-Q[n * 4 + 1], -Q[n * 4 + 2], -Q[n * 4 + 3], Q[n * 4]], [0, 1, 2].map((k) => at[k] - f.X[n * 3 + k])); }
    else { const O = this.bodyPos(to), i = to.id * 7; rb = to.rb; lb = qRot(conj([this.BP[i + 3], this.BP[i + 4], this.BP[i + 5], this.BP[i + 6]]), at.map((v, k) => v - O[k])); }
    const joint = this.world.createImpulseJoint(R.JointData.spherical({ x: lb[0], y: lb[1], z: lb[2] }, { x: la[0], y: la[1], z: la[2] }), rb, b.rb, true); joint.setContactsEnabled(false);
    const t = { id: this.tieId = (this.tieId || 0) + 1, b, to, anchor, joint, turn: 0, bars, d, most: 1.6 + 2.6 * this.random() }; this.ties.push(t); this.emit('tie', at[0], at[1], at[2], 0, { id: t.id, body: b.id, node: anchor ? to : -1, other: anchor ? -1 : to.id, la, lb, bars: Math.round(bars), d }); return t;
  },
  updateTies() {
    const f = this.frame, X = f.X, Q = f.Q;
    for (let i = this.ties.length - 1; i >= 0; i--) {
      const t = this.ties[i], b = t.b; let gone = b.state !== 1, w = null, vs = 0;
      if (t.anchor) { const n = t.to; if (this.nodeGone[n]) gone = true; else if (!gone) { t.anchor.setNextKinematicTranslation({ x: X[n * 3], y: X[n * 3 + 1], z: X[n * 3 + 2] }); t.anchor.setNextKinematicRotation({ x: Q[n * 4 + 1], y: Q[n * 4 + 2], z: Q[n * 4 + 3], w: Q[n * 4] }); f.FX[n * 3 + 1] -= b.mass * 4.9; } }
      else if (t.to.state !== 1) gone = true;
      if (!gone) { const a = b.rb.angvel(), v = b.rb.linvel(), c = t.anchor ? { x: f.W[t.to * 3], y: f.W[t.to * 3 + 1], z: f.W[t.to * 3 + 2] } : t.to.rb.angvel(), u = t.anchor ? { x: f.V[t.to * 3], y: f.V[t.to * 3 + 1], z: f.V[t.to * 3 + 2] } : t.to.rb.linvel(); w = Math.hypot(a.x - c.x, a.y - c.y, a.z - c.z); vs = Math.hypot(v.x - u.x, v.y - u.y, v.z - u.z); t.turn += w * 0.008;
        // bent bars resist turning: they take energy out of the swing
        const k = 1 - Math.min(0.12, (0.004 * t.bars * t.d * 40) / Math.max(1, b.mass / 1500)); b.rb.setAngvel({ x: c.x + (a.x - c.x) * k, y: c.y + (a.y - c.y) * k, z: c.z + (a.z - c.z) * k }, false); }
      // bars snap once they have been folded back and forth, or when the piece is torn away
      if (gone || t.turn > t.most || vs > 8) { if (b.state === 1 || b.state === 4) this.emit('rebar', ...this.bodyPos(b), 2e4); this.emit('untie', 0, 0, 0, 0, { id: t.id }); if (t.anchor) this.world.removeRigidBody(t.anchor); else if (b.rb && t.to.rb) this.world.removeImpulseJoint(t.joint, true); this.ties.splice(i, 1); }
    }
  },
  cutTies(b) { for (let i = this.ties.length - 1; i >= 0; i--) { const t = this.ties[i]; if (t.b === b || t.to === b) { this.emit('untie', 0, 0, 0, 0, { id: t.id }); if (t.anchor) this.world.removeRigidBody(t.anchor); else if (t.b.rb && t.to.rb) this.world.removeImpulseJoint(t.joint, true); this.ties.splice(i, 1); } } },

  // ---- floors ---------------------------------------------------------------------------------------
  panelSource(p) { const X = this.frame.X, c = []; for (const n of this.panelN[p]) c.push(X[n * 3], X[n * 3 + 1], X[n * 3 + 2]); const { w, d } = panelInfo(p); return { type: 'slab', p, c, w, d, sag: 0.16 * (this.panelCrack[p] / 240) ** 2 }; },
  panelGone(p, hang = true) {
    if (this.panelState[p] === 2) return; const f = this.frame, n = this.panelN[p]; this.beginDebris(); const P = panelPose(f.X, ...n, this.pose), mo = this.panelMotion(P, n), src = this.panelSource(p), p0 = P.p.slice(), q0 = P.q.slice(), root = this.addRoot(src, p0, q0), level = panelLevel(p), info = panelInfo(p);
    this.panelState[p] = 2; this.stats.panelsGone++; this.dropProxy(this.proxyPanel, p); for (let k = 0; k < 2; k++) f.TN[(p * 2 + k) * 4 + 3] = 1; for (const i of n) if (!f.fixed[i]) f.mass[i] = Math.max(6000, f.mass[i] - this.model.panelMass[p] / 4); this.emit('slab', p0[0], p0[1], p0[2], 2e5, { id: p });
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
  wallGone(w) {
    const f = this.frame, X = f.X, V = f.V, [a, b, c, d] = w.nodes; if (w.nodes.some((n) => this.nodeGone[n])) return; this.beginDebris(); const mid = (k) => (X[a * 3 + k] + X[b * 3 + k] + X[c * 3 + k] + X[d * 3 + k]) / 4, ex = [0, 1, 2].map((k) => X[b * 3 + k] - X[a * 3 + k] + X[d * 3 + k] - X[c * 3 + k]), ey = [0, 1, 2].map((k) => X[c * 3 + k] - X[a * 3 + k] + X[d * 3 + k] - X[b * 3 + k]), p0 = [mid(0), mid(1) - SLAB_T / 2, mid(2)], q0 = frameOf(ex, ey), l = w.len - 0.7, h = Math.max(0.8, len3(ey) / 2 - SLAB_T - 0.06), v = [0, 1, 2].map((k) => (V[a * 3 + k] + V[b * 3 + k] + V[c * 3 + k] + V[d * 3 + k]) / 4), root = this.addRoot({ type: 'plain', wall: 1 }, p0, q0), all = box([-l / 2, -h / 2, -w.thick / 2], [l / 2, h / 2, w.thick / 2]), n1 = [h, -l, 0], n2 = [h, l, 0], L = Math.hypot(h, l), u1 = n1.map((q) => q / L), u2 = n2.map((q) => q / L), pn = w.story > 0 ? (w.story - 1) * PANELS_PER_FLOOR + this.panelBy(w) : -1, room = pn >= 0 && this.panelState[pn] !== 2 ? Math.max(0, this.left[pn] - this.model.panelSlabMass[pn]) : 0, M = Math.min(l * h * w.thick * DENSITY, pn < 0 ? this.lobbyWalls(w) : room); if (M < 50) return; if (pn >= 0) this.left[pn] -= M;
    for (const [s1, s2] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const poly = clip(clip(all, u1.map((q) => q * s1), 0.02 * this.random()), u2.map((q) => q * s2), 0.02 * this.random()); if (poly.length) this.addPiece(root, MAT.CORE, poly, M * measure(poly).v / (l * h * w.thick), () => v, [0, 0, 0]); }
  },

  // ---- breaking by impact -----------------------------------------------------------------------------
  /** dv: change of speed in the hit, m/s. */
  breakBody(b, dv = 5, force = false) {
    if (b.state !== 1 || b.kind !== KIND.PIECE || b.mat === MAT.THING || (!force && this.time - b.born < 0.03)) return; const slab = b.mat === MAT.SLAB, V = b.volume, size = Math.cbrt(V), thin = Math.min(...b.size); if (V < 0.012) return;
    // energy per tonne against what it takes to make new faces: harder hits and bigger parts give more pieces
    const hard = (dv / (slab ? 9 : 10)) ** 2 * Math.max(0.35, Math.min(2.2, Math.max(...b.size) / 2.2)), n = Math.min(4, Math.floor(1 + hard * (0.6 + 0.9 * this.random())) + (force ? 1 : 0)); if (n < 2 || (size < 0.42 && !force)) return;
    const w0 = b.rb.angvel(), v0 = b.rb.linvel(), c = this.bodyPos(b), w = [w0.x, w0.y, w0.z], v = [v0.x, v0.y, v0.z], motion = (p) => { const r = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]; return [0, 1, 2].map((k) => v[k] + w[(k + 1) % 3] * r[(k + 2) % 3] - w[(k + 2) % 3] * r[(k + 1) % 3]); };
    const list = shatter(b.poly, n, this.random, 0.55), dust = Math.min(0.34, 0.07 * hard + 0.04), tot = list.reduce((s, f) => s + measure(f).v, 0); this.cutTies(b); this.removeBody(b); b.state = 0; this.emit('gone', c[0], c[1], c[2], 0, { id: b.id });
    let fines = b.mass * dust; for (const f of list) { const m = b.mass * (1 - dust) * (measure(f).v / tot); if (measure(f).v < 0.006) { fines += m; continue; } this.addPiece(b.root, b.mat, f, m, motion, w, { part: b.part, from: b }); }
    this.BP[b.id * 7 + 1] = -50;                       // only now: the parts start from where the whole piece was
    this.toFines(c, fines, v, Math.max(thin, 0.2), 0.8 + 0.35 * Math.min(dv, 14)); this.emit('snap', c[0], c[1], c[2], 0.5 * b.mass * Math.min(dv, 12) ** 2 * 0.2);
  },
};
void STORIES; void BEAM_D; void BEAM_B; void colSize; void NPANEL; void BD; void elemStory; void isXBeam; void moved; void extent; void expand; void beamPose; void beamHalf;
