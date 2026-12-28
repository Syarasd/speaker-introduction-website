// Explosions, on a simple game scale. A blast is a short push that runs outward from a point, fades with distance and is
// weakened by every wall and floor in its way. It acts as an impulse on whatever it reaches: beams and columns lose section and
// strength where concrete is crushed, floors and walls break when the push on them is more than they hold, loose things are
// thrown. What the building does after that is up to the solver. Mixed into Simulation.
import { B as BD, PER_FLOOR, NCOL, NELEM, NPANEL, PANELS_PER_FLOOR, SLAB_T, BEAM_D, BEAM_B, G0, elemStory, colSize, panelInfo, panelLevel, beamInfo, isXBeam } from './building.js';
import { MODULES } from './facade.js';
import { KIND, MAT } from './shapes.js';
import { box, clip, measure, extent } from './poly.js';
import { EF } from './model.js';
import { DETAIL, NTIE } from './rebar.js';
import { panelPose } from './pose.js';
import { DENSITY } from './breaking.js';
import { rng } from './rng.js';
import { baryQuad, qRot, MODULE_FALLEN as FALLEN } from './sim.js';
const TICK = 0.008, FRONT = 2.7;           // the front runs this far in one step, m
/** The weapons: how far concrete is crushed around the blast at power 1, m, and how strong the push is. */
export const WEAPONS = { c4: { reach: 0.5, push: 1 }, bazooka: { reach: 0.38, push: 0.75 }, rocket: { reach: 0.5, push: 1.25 } };
export const reachOf = (kind, power) => WEAPONS[kind].reach * Math.cbrt(Math.max(1, Math.min(10, power)));
/** Impulse on each square metre at distance d, N s, in the open. */
const pushAt = (q, d) => (8100 * q.push * Math.pow(q.reach, 1.5)) / Math.pow(0.35 + d, 1.6);
const len = (v) => Math.hypot(v[0], v[1], v[2]), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], unit = (v) => { const l = len(v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

export const Blast = {
  startBlasts() { this.blastSeen = false; this.blasts = []; this.charges = []; this.fuse = []; this.det.holes = new Map(); this.shots = 0; },
  /** Sets one off. at: place; kind: c4, bazooka or rocket; power 1 to 10; dir: the way a rocket was flying. */
  explode(at, kind = 'c4', power = 5, dir = null, token = null) {
    const q = { at: at.slice(), kind, power, reach: reachOf(kind, power), push: WEAPONS[kind].push, r: 0, dir, id: ++this.shots, seen: new Set() }; q.walls = this.wallsNear(q); q.far = 6; while (q.far < 60 && pushAt(q, q.far) > 45) q.far += 2; this.blasts.push(q); this.beginDebris(); this.resting = false; this.quiet = 0; this.stillFor = 0; this.blastSeen = true;
    this.emit('blast', at[0], at[1], at[2], power * 1e6, { kind, power, reach: q.reach, id: q.id, token }); return q.id;
  },
  stepBlasts() {
    while (this.fuse.length && this.fuse[0].t <= this.time + 1e-9) { const c = this.fuse.shift(), p = this.placeOf(c.on); this.charges = this.charges.filter((q) => q.id !== c.id); this.emit('chargegone', 0, 0, 0, 0, { id: c.id }); if (p) this.explode(p, 'c4', c.power); }
    if (this.charges.length && this.ticks % 3 === 0) this.holdCharges(); if (!this.blasts.length) return; const live = []; for (const q of this.blasts) { const r0 = q.r, r1 = (q.r += FRONT); this.front(q, r0, r1); if (r1 < q.far) live.push(q); } this.blasts = live;
  },
  // ---- what stands in the way ------------------------------------------------------------------------------------------------
  /** Upright walls within 14 m that still stand, as strips in plan. */
  wallsNear(q) {
    const X = this.frame.X, TN = this.frame.TN, out = [], add = (a, b, y0, y1, k, id) => { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (Math.hypot(m[0] - q.at[0], m[1] - q.at[2]) < 14 && Math.abs((y0 + y1) / 2 - q.at[1]) < 14) out.push({ a, b, y0, y1, k, id }); };
    this.model.walls.forEach((w, i) => { const t = w.truss * 4; if (TN[t + 3] && TN[t + 7]) return; const [a, b, c] = w.nodes; add([X[a * 3], X[a * 3 + 2]], [X[b * 3], X[b * 3 + 2]], X[a * 3 + 1], X[c * 3 + 1], w.kind === 'core' ? 0.08 : 0.3, 'w' + i); });
    for (const m of MODULES) { if (this.moduleState[m.id] >= FALLEN) continue; const [a, b] = m.nodes, at = (u) => [X[a * 3] + (X[b * 3] - X[a * 3]) * u, X[a * 3 + 2] + (X[b * 3 + 2] - X[a * 3 + 2]) * u], y = X[a * 3 + 1]; add(at(m.u0), at(m.u1), y, y + m.height, m.kind === 'room' || m.kind === 'lobby' ? 0.55 : 0.35, 'm' + m.id); }
    return out;
  },
  /** Share of the push that gets from one place to another. */
  open(q, to, skip = null) {
    const p = q.at, X = this.frame.X; let f = 1; const dx = to[0] - p[0], dy = to[1] - p[1], dz = to[2] - p[2];
    if (Math.abs(dy) > 0.6) for (let l = 1; l <= BD.stories; l++) { const y0 = X[l * PER_FLOOR * 3 + 1]; if (y0 < Math.min(p[1], to[1]) - 3 || y0 > Math.max(p[1], to[1]) + 3) continue; const t = (y0 - p[1]) / dy; if (t < 0.02 || t > 0.98) continue; const g = this.floorAt(l, p[0] + dx * t, p[2] + dz * t); if (g >= 0 && g !== skip) f *= 0.1; if (f < 0.005) return f; }
    for (const w of q.walls) { if (w.id === skip) continue; const [ax, az] = w.a, ex = w.b[0] - ax, ez = w.b[1] - az, D = dx * ez - dz * ex; if (Math.abs(D) < 1e-6) continue; const t = ((ax - p[0]) * ez - (az - p[2]) * ex) / D, s = ((ax - p[0]) * dz - (az - p[2]) * dx) / D; if (t < 0.02 || t > 0.97 || s < 0 || s > 1) continue; const y = p[1] + dy * t; if (y > w.y0 && y < w.y1) f *= w.k; }
    return f;
  },
  /** The floor panel that is still there at a place in plan on a level, or -1. */
  floorAt(l, x, z) { for (let i = 0; i < PANELS_PER_FLOOR; i++) { const p = (l - 1) * PANELS_PER_FLOOR + i; if (this.panelState[p] === 2) continue; const n = this.panelN[p], X = this.frame.X, a = n[0] * 3, b = n[3] * 3; if (x >= Math.min(X[a], X[b]) && x <= Math.max(X[a], X[b]) && z >= Math.min(X[a + 2], X[b + 2]) && z <= Math.max(X[a + 2], X[b + 2])) return p; } return -1; },

  // ---- the front passes ------------------------------------------------------------------------------------------------------
  front(q, r0, r1) {
    const f = this.frame, X = f.X, V = f.V, p = q.at, near = r0 === 0, inside = (d) => d < r1 && (d >= r0 || near), first = this.bodies.length; void first;
    const lap = (d) => pushAt(q, d);
    // beams and columns: nearest place on the member
    if (r0 < 9) for (let e = 0; e < NELEM; e++) {
      if (f.dead(e) || q.seen.has(e)) continue; const a = f.EN[e * 6] * 3, b = f.EN[e * 6 + 1] * 3, col = e < NCOL, ay = X[a + 1], by = X[b + 1]; if (Math.min(ay, by) > p[1] + r1 + 1 || Math.max(ay, by) < p[1] - r1 - 1) continue;
      const d3 = [X[b] - X[a], by - ay, X[b + 2] - X[a + 2]], L = len(d3), w = sub(p, [X[a], ay - (col ? 0 : BEAM_D / 2 - 0.1), X[a + 2]]); let u = (w[0] * d3[0] + w[1] * d3[1] + w[2] * d3[2]) / (L * L); u = Math.max(0.06, Math.min(col ? 1 - BEAM_D / L : 0.94, u)); const c = [X[a] + d3[0] * u, ay - (col ? 0 : BEAM_D / 2 - 0.1) + d3[1] * u, X[a + 2] + d3[2] * u], out = sub(c, p), half = (col ? colSize(elemStory(e)) : BEAM_D) / 2, d = Math.max(0, len(out) - half); if (!inside(d) && !(near && d < r1)) continue; q.seen.add(e); const T = this.open(q, c, null); this.hitMember(q, e, u, d, len(out) > 1e-3 ? unit(out) : [1, 0, 0], T);
    }
    // floors: from below they are lifted, from above driven down
    if (r0 < 9) for (let i = 0; i < NPANEL; i++) {
      if (this.panelState[i] === 2 || q.seen.has('p' + i)) continue; const n = this.panelN[i], a = n[0] * 3, b = n[3] * 3, y = X[a + 1] + SLAB_T / 2 - 0.1; if (Math.abs(y - p[1]) > r1 + 1) continue; const cx = Math.max(Math.min(X[a], X[b]) + 0.3, Math.min(Math.max(X[a], X[b]) - 0.3, p[0])), cz = Math.max(Math.min(X[a + 2], X[b + 2]) + 0.3, Math.min(Math.max(X[a + 2], X[b + 2]) - 0.3, p[2])), c = [cx, y, cz], out = sub(c, p), d = Math.max(0, len(out) - SLAB_T / 2); if (!inside(d)) continue; q.seen.add('p' + i); const T = this.open(q, c, i), I = lap(d) * T, up = Math.sign(out[1]) || 1, face = Math.max(0.25, Math.abs(out[1]) / Math.max(0.3, len(out)));
      if (I * face > (this.tough ? 4300 : 3000)) { this.panelGone(i); continue; } const dv = (I * face * 14) / Math.max(1.5e4, this.model.panelMass[i]); for (const k of n) if (!f.fixed[k]) V[k * 3 + 1] += up * dv * 0.25; const cr = Math.min(235, this.panelCrack[i] + (I * face) / 14); if (cr > this.panelCrack[i] + 4) this.panelCrack[i] = cr;
    }
    // facade and windows, party and corridor walls
    for (const m of MODULES) { const st = this.moduleState[m.id]; if (st >= 3 || q.seen.has('m' + m.id)) continue; const a = m.nodes[0] * 3, b = m.nodes[1] * 3, u = (m.u0 + m.u1) / 2, c = [X[a] + (X[b] - X[a]) * u, X[a + 1] + m.height * 0.45, X[a + 2] + (X[b + 2] - X[a + 2]) * u], out = sub(c, p), d = Math.max(0, len(out) - 0.5 * Math.min(m.width, m.height) * (len(out) < 3 ? 1 : 0)); if (!inside(d)) continue; q.seen.add('m' + m.id); const I = lap(d) * this.open(q, c, 'm' + m.id); if (I > 520) { this.throwNew(q, () => this.moduleOff(m), 1); } else if (I > 75 && m.glass && st < FALLEN) { this.moduleState[m.id] = FALLEN; const k = Math.min(14, I / 22), h = unit(out); this.emit('glass', c[0], c[1], c[2], 200, { id: m.id, v: [h[0] * k, h[1] * k + 1, h[2] * k] }); } }
    this.model.walls.forEach((w, i) => { const t = w.truss * 4; if ((f.TN[t + 3] && f.TN[t + 7]) || q.seen.has('w' + i)) return; const c = [0, 1, 2].map((k) => w.nodes.reduce((s, n) => s + X[n * 3 + k], 0) / 4), a = w.nodes[0] * 3, b = w.nodes[1] * 3, ex = X[b] - X[a], ez = X[b + 2] - X[a + 2], L = Math.hypot(ex, ez) || 1, s = Math.max(0.05, Math.min(0.95, ((p[0] - X[a]) * ex + (p[2] - X[a + 2]) * ez) / (L * L))), at = [X[a] + ex * s, Math.max(X[a + 1] + 0.3, Math.min(X[w.nodes[2] * 3 + 1] - 0.5, p[1])), X[a + 2] + ez * s], d = len(sub(at, p)); if (!inside(d)) return; q.seen.add('w' + i); const I = lap(d) * this.open(q, c, 'w' + i), hold = w.kind === 'core' ? 2600 + 9000 * (w.thick || 0.2) : 620; if (I > hold) this.throwNew(q, () => { f.TN[t + 3] = f.TN[t + 7] = 1; if (w.kind !== 'core') this.wallGone(w, MAT.PARTITION); }, 1); });
    // everything loose. Small and light things fly furthest.
    for (const b of this.bodies) {
      if (!b.state || b.state === 4 || q.seen.has(b)) continue; const o = b.id * 7, c = [this.BP[o], this.BP[o + 1], this.BP[o + 2]], out = sub(c, p), d = Math.max(0, len(out) - Math.min(1.2, Math.max(...b.size) * 0.35)); if (!inside(d)) continue; q.seen.add(b); const I = lap(d) * this.open(q, c, null); if (I < 40) continue; this.throwBody(q, b, c, unit(out), I, d);
    }
    if (near) { const R = 7, P = this.sP, fl = this.sFly; for (let i = 0; i < this.sN; i++) { const o = i * 3, x = P[o] - p[0], y = P[o + 1] - p[1], z = P[o + 2] - p[2], d = Math.hypot(x, y, z); if (d > R || d < 1e-3) continue; const v = Math.min(16, (lap(d) / (1100 * this.sS[i])) * (0.6 + 0.8 * this.random())); if (v < 0.7) continue; this.sV.set([(x / d) * v, Math.max(0.6, (y / d) * v + 0.3 * v), (z / d) * v], o); P[o + 1] += 0.02; this.sHop[i] = 0; if (!fl[i]) { fl[i] = 1; this.FL[this.flyN++] = i; } this.hop(i, 0); }
      for (const x of this.fixtures) { if (x.loose) continue; const c = x.pose ? x.pose.p : x.off; if (len(sub(c, p)) < 1.5 + 3 * q.reach) x.hold = 0; } this.interior?.shove?.(p, q.push * q.reach); }
  },
  /** Runs something that makes new pieces, and pushes those pieces. */
  throwNew(q, make, share) { const from = this.uids; make(); for (const b of this.bodies) if (b.state === 1 && b.uid >= from && !q.seen.has(b)) { q.seen.add(b); const o = b.id * 7, c = [this.BP[o], this.BP[o + 1], this.BP[o + 2]], out = sub(c, q.at), d = Math.max(0, len(out) - 0.4); this.throwBody(q, b, c, unit(out), pushAt(q, d) * share, d); } },
  throwBody(q, b, c, dir, I, d) {
    if (b.state === 5) this.free(b); if (b.state !== 1) return; const s = b.size, A = Math.pow(s[0] * s[1] * s[2], 2 / 3) * 1.15, dv = Math.min(26, (I * A) / b.mass), v = b.vel; if (dv < 0.15) return; for (let k = 0; k < 3; k++) v[k] += dir[k] * dv * (0.85 + 0.3 * this.random()); const w = this.R.W, i = b.id * 3, spin = Math.min(6, dv * 0.5); for (let k = 0; k < 3; k++) w[i + k] += (this.random() - 0.5) * spin;
    if (b.kind === KIND.CAR) this.crushed[b.id] = Math.min(250, Math.max(this.crushed[b.id], dv * 45)); else if (b.kind === KIND.PIECE && b.mat !== MAT.THING && (d < q.reach * 1.2 || dv > 7) && !this.waiting.has(b)) { this.waiting.add(b); this.queue.push([b, Math.min(15, d < q.reach ? 12 : dv), c.map((z, k) => z - dir[k] * 0.4 * Math.min(...s)), this.overloaded(b, Math.min(15, dv)), 0]); }
  },
  /** What the push does to a beam or column. part: share of its section that is crushed away. */
  hitMember(q, e, u, d, dir, T) {
    const f = this.frame, col = e < NCOL, b = col ? colSize(elemStory(e)) : BEAM_B, h = col ? b : BEAM_D, E = f.E, o = e * f.ES, I = pushAt(q, d) * T, reach = q.reach * (T < 0.5 ? T : 1), part = Math.max(0, Math.min(1, (reach - d) / (0.8 * Math.max(b, h)) * (this.tough ? 0.88 : 1))), v = I / (DENSITY * b), bent = Math.max(0, Math.min(0.75, (v - (this.tough ? 3.2 : 2)) / 6)); if (part < 0.04 && bent < 0.03) return;
    const left = Math.max(0.03, Math.pow(1 - part, 1.25) * (1 - 0.6 * bent)); this.det.activate(e); E[o + EF.fn] = Math.min(E[o + EF.fn], left); E[o + EF.fs] = Math.min(E[o + EF.fs], Math.max(0.02, (1 - part) * (1 - bent))); if (E[o + EF.f1] !== undefined) { E[o + EF.f1] = Math.min(E[o + EF.f1], Math.max(0.05, 1 - 0.7 * part)); E[o + EF.f2] = Math.min(E[o + EF.f2], Math.max(0.05, 1 - 0.7 * part)); }
    // the shaft is cut or cracked where the blast was, not where the solver would have cracked it
    const D = this.det.view(e), c = DETAIL.end(2) + NTIE + 1; if (D && (part > 0.25 || bent > 0.2)) { if (D[c] < 0.5) { D[c] = 1; D[c + 10] = E[o + EF.sh]; } D[c + 1] = Math.atan2(dir[0], dir[2]); D[c + 2] = 0.3; D[c + 3] = Math.max(0.1, Math.min(0.9, u)); D[c + 6] = Math.max(D[c + 6], 0.004 + 0.05 * bent); }
    if (part >= 0.04) { const L = this.det.holes.get(e) || []; L.push({ u, r: Math.max(0.16, reach - d) * (0.75 + 0.35 * part), dir: this.sideOf(e, dir), part }); this.det.holes.set(e, L.slice(-4)); this.spray(q, e, u, L[L.length - 1], dir); }
    this.elemDamage[e] = Math.max(this.elemDamage[e], Math.min(250, 60 + 190 * Math.max(part, bent))); this.failing = true; this.looks[e] = -1; if (!col && part > 0.9) this.beamGone(e);
  },
  /** Direction of a push in the axes of the member: along its height and its width. */
  sideOf(e, d) { const col = e < NCOL, t = col ? [d[2], d[0]] : [d[1], isXBeam(e) ? -d[2] : d[0]], l = Math.hypot(...t) || 1; return [-t[0] / l, (col ? -1 : -1) * t[1] / l]; },
  /** The concrete that was crushed leaves as lumps cut along the grain of the member, and as grit. */
  spray(q, e, u, hole, dir) {
    const src = this.memberSource(e), col = e < NCOL, b = col ? colSize(elemStory(e)) : BEAM_B, h = col ? b : BEAM_D, L = src.L, r = hole.r, a0 = Math.max(0.05, u * L - r), a1 = Math.min(L - 0.05, u * L + r); if (a1 - a0 < 0.05) return; const sy = hole.dir[0], sz = hole.dir[1], deep = Math.min(1, hole.part * 1.05); let poly = box([a0, -h / 2, -b / 2], [a1, h / 2, b / 2]); if (deep < 0.95) { const k = Math.abs(sy) * h + Math.abs(sz) * b; poly = clip(poly, [0, -sy, -sz], -(k / 2 - k * deep)); } if (poly.length < 4) return;
    const { p0, p1 } = src.pose, c0 = p0.map((v, k) => (v + p1[k]) / 2), ex = sub(p1, p0), l = len(ex) || 1; void l; const room = Math.max(0, 0.6 * this.model.elemMass[e] - this.shed[e]), M = Math.min(room, measure(poly).v * DENSITY); if (M < 5) return; this.shed[e] += M;
    const root = this.addRoot(src, c0, this.frameFor(src)), g = rng(root.id * 31 + 7), n = Math.max(2, Math.round((a1 - a0) / 0.42)), V = measure(poly).v; let list = [poly]; const cut = (nn, dd) => { const next = []; for (const s of list) { const A = clip(s, nn, dd), B = clip(s, nn.map((v) => -v), -dd); if (A.length > 3 && B.length > 3 && measure(A).v > 2e-3 && measure(B).v > 2e-3) next.push(A, B); else next.push(s); } list = next; };
    for (let i = 1; i < n; i++) { const ty = (g() - 0.5) * 0.9, tz = (g() - 0.5) * 0.9, m = Math.hypot(1, ty, tz), at = a0 + ((a1 - a0) * (i + 0.5 * (g() - 0.5))) / n; cut([1 / m, ty / m, tz / m], at / m); } { const t = (g() - 0.5) * 0.8, m = Math.hypot(t, 1, 0.3); cut([t / m, 1 / m, 0.3 / m], ((t * (a0 + a1)) / 2 + (g() - 0.5) * 0.2 * h) / m); }
    const o = [0, 0, 0], v0 = this.frame.V.subarray(this.frame.EN[e * 6] * 3, this.frame.EN[e * 6] * 3 + 3); for (const s of list) { const w = measure(s), m = (0.72 * M * w.v) / V, x = extent(s); root.at(w.c[0], w.c[1], w.c[2], 0, o); const out = unit(sub(o, q.at)), sp = (4 + 9 * g()) * (0.7 + 0.35 * Math.cbrt(q.power)), vel = [0, 1, 2].map((k) => v0[k] + (out[k] * 0.75 + dir[k] * 0.45) * sp + (g() - 0.5) * 3); if (Math.max(...x.size) < this.lump || w.v < 0.006) this.pebble(o.slice(), m, () => vel); else { const id = this.addPiece(root, col ? MAT.COLUMN : MAT.BEAM, s, m, () => vel, [(g() - 0.5) * 8, (g() - 0.5) * 8, (g() - 0.5) * 8]); if (id >= 0) q.seen.add(this.bodies[id]); } }
    root.at((a0 + a1) / 2, 0, 0, 0, o); this.toFines(o.slice(), 0.28 * M, dir.map((v) => v * 6), 0.4, 6);
  },

  // ---- charges that stick -------------------------------------------------------------------------------------------------------
  /** Where a charge is now. on: { k: 'el', e, u, y, z } a member, { k: 'floor', p, u, v, up } a floor, { k: 'wall', m or w, s, h, d } an upright wall, { k: 'body', id, l } a loose thing, { k: 'ground', p }. */
  placeOf(on) {
    const f = this.frame, X = f.X; if (on.k === 'ground') return on.p.slice(); if (on.k === 'el') { if (f.dead(on.e)) { const id = this.bodiesOf.get(on.e)?.find((i) => this.bodies[i]?.state); return id === undefined ? on.last || null : this.bodyPos(this.bodies[id]); } const s = this.memberFrame(on.e); return [0, 1, 2].map((k) => s.p[k] + s.x[k] * on.u * s.L + s.y[k] * on.y + s.z[k] * on.z); }
    if (on.k === 'floor') { if (this.panelState[on.p] === 2) return on.last || null; const P = panelPose(X, ...this.panelN[on.p], this.pose); return [0, 1, 2].map((k) => P.p[k] + P.ex[k] * on.u + P.ez[k] * on.v + P.ey[k] * (on.up * (SLAB_T / 2 + 0.05) + (on.lift || 0))); }
    if (on.k === 'wall') { const n = on.n, at = (i, k) => X[n[i] * 3 + k]; return [0, 1, 2].map((k) => (at(0, k) * (1 - on.s) + at(1, k) * on.s) * (1 - on.h) + (at(2, k) * (1 - on.s) + at(3, k) * on.s) * on.h + on.d[k]); }
    if (on.k === 'body') { const b = this.bodies.find((q) => q.uid === on.id && q.state); if (!b) return on.last || null; const o = b.id * 7, P = this.BP, r = qRot([P[o + 3], P[o + 4], P[o + 5], P[o + 6]], on.l); return [P[o] + r[0], P[o + 1] + r[1], P[o + 2] + r[2]]; } return null;
  },
  /** Foot, axis and sides of a member now. */
  memberFrame(e) { const f = this.frame, X = f.X, a = f.EN[e * 6] * 3, b = f.EN[e * 6 + 1] * 3, d = [X[b] - X[a], X[b + 1] - X[a + 1], X[b + 2] - X[a + 2]], L = len(d), x = unit(d), col = e < NCOL; let y = col ? [0, 0, 1] : [0, 1, 0]; const t = y[0] * x[0] + y[1] * x[1] + y[2] * x[2]; y = unit(y.map((v, k) => v - t * x[k])); const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]; return { p: [X[a], X[a + 1] - (col ? 0 : BEAM_D / 2 - SLAB_T / 2), X[a + 2]], x, y, z, L }; },
  /** What a charge is stuck to can break: it goes on with the nearest piece, or drops. */
  holdCharges() {
    for (const c of this.charges) { const on = c.on, gone = on.k === 'el' ? this.frame.dead(on.e) : on.k === 'floor' ? this.panelState[on.p] === 2 || (on.lift > 0.1 && this.spilled[on.p]) : on.k === 'body' ? !this.bodies.some((b) => b.uid === on.id && b.state) : on.k === 'wall' ? on.n.some((n) => this.nodeGone[n]) || (on.id && on.id[0] === 'm' && this.moduleState[+on.id.slice(1)] >= 3) : false; if (!gone) { c.on.last = this.placeOf(on) || c.on.last; continue; }
      const p = on.last || [0, 0, 0]; let best = null, d = 1.6; for (const b of this.bodies) { if (!b.state || b.kind !== KIND.PIECE) continue; const o = b.id * 7, l = Math.hypot(this.BP[o] - p[0], this.BP[o + 1] - p[1], this.BP[o + 2] - p[2]) - Math.max(...b.size) * 0.4; if (l < d) { d = l; best = b; } } if (best) { const o = best.id * 7, P = this.BP, q = [-P[o + 3], -P[o + 4], -P[o + 5], P[o + 6]]; c.on = { k: 'body', id: best.uid, l: qRot(q, [p[0] - P[o], p[1] - P[o + 1], p[2] - P[o + 2]]).map((v, k) => Math.max(-best.size[k] / 2 - 0.05, Math.min(best.size[k] / 2 + 0.05, v))), last: p }; } else c.on = { k: 'ground', p: [p[0], Math.max(0.05, Math.min(p[1], this.ray(p[0], p[1] + 0.1, p[2], 30, null) + 0.05)), p[2]] }; this.emit('charge', 0, 0, 0, 0, { c }); }
  },
  /** Before a blast: the members around the place get their bars and sections now, so that the blast itself is not held up by it. */
  prepareBlast(at) { if (!at) return; const f = this.frame, X = f.X; let n = 0; for (let e = 0; e < NELEM && n < 16; e++) { if (f.dead(e) || this.det.DX[e] >= 0) continue; const a = f.EN[e * 6] * 3, b = f.EN[e * 6 + 1] * 3, d = [X[b] - X[a], X[b + 1] - X[a + 1], X[b + 2] - X[a + 2]], L = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1, t = Math.max(0, Math.min(1, ((at[0] - X[a]) * d[0] + (at[1] - X[a + 1]) * d[1] + (at[2] - X[a + 2]) * d[2]) / L)); if (Math.hypot(X[a] + d[0] * t - at[0], X[a + 1] + d[1] * t - at[1], X[a + 2] + d[2] * t - at[2]) < 3) { this.det.activate(e); n++; } } },
  stick(c) { this.prepareBlast(this.placeOf(c.on)); this.charges.push(c); this.emit('charge', 0, 0, 0, 0, { c }); },
  unstick(ids) { const out = new Set(ids); this.charges = this.charges.filter((c) => !out.has(c.id)); this.fuse = this.fuse.filter((c) => !out.has(c.id)); for (const id of out) this.emit('chargegone', 0, 0, 0, 0, { id }); },
  /** Sets charges off in the order given, so many seconds apart. */
  detonate(ids, delay = 0) { let i = 0; for (const id of ids) { const c = this.charges.find((q) => q.id === id); if (!c || this.fuse.some((q) => q.id === id)) continue; this.fuse.push({ ...c, t: this.time + 0.02 + i++ * delay }); } this.fuse.sort((a, b) => a.t - b.t); },
};
void baryQuad; void G0; void TICK; void panelLevel; void panelInfo; void beamInfo;
