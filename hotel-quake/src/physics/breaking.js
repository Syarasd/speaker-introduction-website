// How concrete comes apart. Every part has a grain: irregular planes, its own for each part, along which it can crack.
// The engine reports where bending and shear in a piece exceed what the concrete holds (by a hit, by its own weight across a
// gap, or by what presses on it); the piece is cut there and its bars go on holding the lumps. A hit also crushes the place it
// lands on, by its energy against the crushing strength. Nothing here is drawn at random at the moment of breaking: the grain
// is fixed with the part. Mixed into Simulation.
import { B as BD, SLAB_T } from './building.js';
import { MAT } from './shapes.js';
import { KIND } from './shapes.js';
import { clip, measure, extent, points } from './poly.js';
import { qRot } from './sim.js';
import { rng } from './rng.js';
import { MAXSMALL } from './limits.js';
import { NC } from './rigid.js';
export const DENSITY = 2400, LUMP = 0.55;          // pieces whose longest side is below LUMP move in the cheaper way
const inv = (q) => [-q[0], -q[1], -q[2], q[3]], rupture = () => 0.36e6 * Math.sqrt(BD.params.fc), shearOf = () => 0.17e6 * Math.sqrt(BD.params.fc);
const isMember = (m) => m === MAT.COLUMN || m === MAT.BEAM;

export const Breaking = {
  startBreaking() { this.lump = LUMP; this.tuning ||= {}; this.landing = new Map(); this.queue = []; this.waiting = new Set(); this.cracks = 0; },
  /** The planes along which a part can crack: families of { n, d, at }, one along each long direction. at: position along that direction. */
  grainOf(root, mat) {
    if (root.grain) return root.grain; const r = rng(root.id * 7919 + 17), src = root.src, out = [];
    // spacing 15 to 50 cm, closer near the ends, tilted so that two neighbours never cross inside the part
    const family = (axis, lo, hi, across, thin, tight) => { const L = [], len = hi - lo; let s = lo + 0.12 + 0.15 * r(); while (s < hi - 0.1) { const end = Math.min(s - lo, hi - s), step = (tight ? 0.17 : 0.3) + 0.2 * r() * (end < 0.8 ? 0.5 : 1.4), lean = Math.min(0.5, (0.75 * step) / across), n = [0, 0, 0]; n[axis] = 1; const u = (axis + 1) % 3, v = (axis + 2) % 3; n[u] = (r() - 0.5) * 2 * lean * (u === thin ? 1.4 : 1); n[v] = (r() - 0.5) * 2 * lean * (v === thin ? 1.4 : 1); const l = Math.hypot(...n), m = n.map((q) => q / l); L.push({ n: m, d: s * m[axis], at: s, k: 0.72 + 0.5 * r(), room: 0.55 + 1.1 * r(), way: r() }); s += step * (len > 3 ? 1.12 : 1); } return { axis, planes: L }; };
    if (src.type === 'rc') out.push(family(0, 0, src.L, 0.7, -1, false)); else if (src.member) out.push(family(0, -src.L / 2, src.L / 2, 0.7, -1, false));
    else { const [x, y, z] = src.type === 'slab' ? [src.w, SLAB_T, src.d] : root.full || [3, 1, 0.2], S = [x, y, z], thin = S.indexOf(Math.min(...S)); for (let k = 0; k < 3; k++) if (k !== thin && S[k] > 0.7) out.push(family(k, -S[k] / 2, S[k] / 2, 1.6, thin, mat === MAT.FACADE || mat === MAT.BALCONY)); }
    return (root.grain = out);
  },
  /** Tells the engine where this piece can crack and what it takes. */
  giveGrain(b) {
    if (b.mat === MAT.THING || b.kind !== KIND.PIECE) return; const e = extent(b.poly), big = Math.max(...e.size); if (big < 0.75) return; const sets = [], fam = this.grainOf(b.root, b.mat), sr = rupture(), sv = shearOf(); b.sets = [];
    for (const f of fam) {
      const a = f.axis, len = e.size[a]; if (len < (isMember(b.mat) ? 0.9 : 1.35)) continue;      // shorter ones have no span to fold over: they split only when they are hit or squeezed
      let P = f.planes.filter((p) => p.at > e.lo[a] + 0.13 && p.at < e.hi[a] - 0.13); if (!P.length) continue; if (P.length > NC) { const k = P.length / NC; P = Array.from({ length: NC }, (_, i) => P[Math.floor((i + 0.5) * k)]); }
      const u = (a + 1) % 3, v = (a + 2) % 3, bu = e.size[u], bv = e.size[v], c = b.off, cen = (k) => (e.lo[k] + e.hi[k]) / 2, at = (s) => { const p = [cen(0), cen(1), cen(2)]; p[a] = s; return this.inRoot(b.root, p, b.part)[a] - c[a]; };
      // moments about the two directions across, and shear; worn concrete holds less
      sets.push({ axis: a, lo: at(e.lo[a]), hi: at(e.hi[a]), cuts: P.map((p) => at(p.at)), strength: P.map((p) => p.k * (1 - 0.5 * Math.min(1, b.worn || 0))), cap: [(sr * bu * bv * bv) / 6, (sr * bv * bu * bu) / 6, sv * bu * bv * 1.6] }); b.sets.push(P); if (sets.length === 2) break;
    }
    if (sets.length) this.R.grain(b.id, sets);
  },
  /** A place of the undamaged part in the axes that all its pieces share. */
  inRoot(root, p, part) { const o = [0, 0, 0], q = inv(root.q0); root.at(p[0], p[1], p[2], part, o); return qRot(q, [o[0] - root.p0[0], o[1] - root.p0[1], o[2] - root.p0[2]]); },
  /** And back: which place of the undamaged part is now at this point in the world (near enough for choosing where to crush). */
  toPart(b, w) { const o = b.id * 7, P = this.BP, l = qRot(inv([P[o + 3], P[o + 4], P[o + 5], P[o + 6]]), [w[0] - P[o], w[1] - P[o + 1], w[2] - P[o + 2]]), p = l.map((v, k) => v + b.off[k]); if (b.root.src.type === 'rc') p[0] += b.root.src.L / 2; return p; },
  toWorld(b, p) { const o = b.id * 7, P = this.BP, l = this.inRoot(b.root, p, b.part), r = qRot([P[o + 3], P[o + 4], P[o + 5], P[o + 6]], l.map((v, k) => v - b.off[k])); return [P[o] + r[0], P[o + 1] + r[1], P[o + 2] + r[2]]; },

  // ---- what the engine reports ---------------------------------------------------------------------------------------------
  /** blows: [piece, change of speed, place]; cracks: [piece, family, plane, ratio]; squeezed: [piece, force, place]. */
  breakUp(blows, cracks, squeezed) {
    // a landing takes a few steps: what it does is worked out when it is over, from all the speed that was lost and the highest load on every plane
    for (const [b, dv, at] of blows) { let h = this.landing.get(b); if (!h) this.landing.set(b, (h = { from: this.time, dv: 0, at, top: null })); const v = dv > 0.35 * b.from ? Math.max(dv, 0.78 * b.from) : dv; if (v > h.dv) { h.dv = v; h.at = at; }      /* a long piece that lands on one end first still hits there with most of its speed */ h.last = this.time; }
    for (const [b, h] of this.landing) { if (b.state !== 1) { this.landing.delete(b); continue; } const s = b.sets && this.R.peaks(b.id); if (s) { if (!h.top) h.top = Float32Array.from(s); else for (let i = 0; i < s.length; i++) if (s[i] > h.top[i]) h.top[i] = s[i]; } if (this.time - h.last < 0.012 && this.time - h.from < 0.06) continue; this.landing.delete(b); if (h.top) this.workedLoose(b, h.top, 0.25); if (this.waiting.has(b)) continue; this.waiting.add(b); this.queue.push([b, h.dv, h.at, this.overloaded(b, h.dv, h.top), 0]); }
    for (const [b] of cracks) if (b.state === 1 && !this.waiting.has(b) && !this.landing.has(b)) { this.waiting.add(b); this.queue.push([b, 0, null, this.overloaded(b, 0), 0]); }
    for (const [b, F, at] of squeezed) if (b.state === 1 && !this.landing.has(b)) { b.squeezed = (b.squeezed || 0) + 1; if (b.squeezed >= 4 && !this.waiting.has(b)) { b.squeezed = 0; this.waiting.add(b); this.queue.push([b, 0, at, null, F]); } }
    // heavy moments are spread: a set number per step, the rest in the next ones
    let n = this.perTick || this.tuning.cuts || (this.queue.length > 800 ? 140 : 70); while (this.queue.length && n-- > 0) { const [b, dv, at, list, F] = this.queue.shift(); this.waiting.delete(b); if (b.state !== 1) continue; if (F) this.grindAt(b, F, at); else this.fracture(b, dv, at, list); }
  },
  /** Planes of a piece where the load exceeds what the concrete holds, the worst first, no closer together than the energy of the blow makes them. */
  overloaded(b, dv, top = null) {
    const s = top || this.R.peaks(b.id), out = [], e = (dv * dv) / 2 + 12 * (b.worn || 0), gap = this.lumpSize(e, b.mat, b.root); if (!s || !b.sets) return out;
    const size = dv > 0.8 ? extent(b.poly).size : null, all = []; b.sets.forEach((P, q) => { if (size && size[this.grainOf(b.root, b.mat)[q]?.axis ?? 0] < 1.25 * gap) return; P.forEach((p, k) => { const v = s[q * NC + k]; if (v > 1) all.push([v, p, q, k]); }); }); all.sort((x, y) => y[0] - x[0]); for (const [v, p, q, k] of all) { if (dv < 0.8 && this.openCrack(b, p, q, k)) continue; if (out.some((o) => o.q === q && Math.abs(o.p.at - p.at) < gap * p.room)) continue; out.push({ p, q, v, k }); if (out.length >= (dv > 2 ? 9 : 1)) break; }
    // where a slab or a wall folds, the strip along the fold is broken up small
    if (!isMember(b.mat)) for (const o of out.slice(0, 4)) { if (o.p.way > 0.9) continue; const P = b.sets[o.q], i = P.indexOf(o.p), n = [P[i + 1], P[i - 1]].filter((p) => p && Math.abs(p.at - o.p.at) < 0.6).sort((x, y) => Math.abs(x.at - o.p.at) - Math.abs(y.at - o.p.at))[0]; if (!n || out.some((z) => z.p === n)) continue; out.push({ p: n, q: o.q, v: 0 }); const F = this.grainOf(b.root, b.mat).find((f) => !f.planes.includes(o.p)); if (F) { let last = -1e9; for (const p of F.planes) if (p.at - last > 0.35 + 0.5 * p.way) { last = p.at; out.push({ p, q: o.q ? 0 : 1, v: 0, strip: true }); } } }
    return out;
  },
  /**
   * How many times the load that cracks the concrete the reinforced section still carries across the crack, before it folds
   * there: the moment of the bars at yield over the cracking moment (a floor of 20 cm with 5 cm2 of mesh per metre: 31 over 12 kNm, and
   * a third more because it is held in between other rubble). Plain bars in old concrete slip first; walls of block and
   * panels with a light mesh fold at once.
   */
  afterCrack(mat) { const t = this.tough; return mat === MAT.SLAB ? (t ? 4.2 : 3.2) : mat === MAT.BEAM ? (t ? 3 : 2) : mat === MAT.COLUMN ? (t ? 3.4 : 2.4) : mat === MAT.CORE ? 2 : mat === MAT.PARTITION ? 1 : 1.5; },
  /** A steady load opens a crack: the piece stays one body on its bars, and shows the crack. Returns true if this plane had not cracked before. */
  openCrack(b, p, q, k) {
    const r = this.afterCrack(b.mat) * (b.mat === MAT.SLAB ? 0.8 + 0.9 * this.luckOf(b.root) : 1); if (r <= 1) return false; const M = (b.marks ||= []); if (M.some((m) => m.p === p)) return false; M.push({ p, q });
    this.R.firmer(b.id, q, k, r); this.cracks++; this.emit('crackline', 0, 0, 0, 0, { id: b.uid, n: p.n, d: p.d }); return true;
  },
  /** A long beam or column has fine cracks from its years of service: where it is bent most by a landing or by lying on uneven rubble, one of them opens. */
  workedLoose(b, top, least) { if (!isMember(b.mat) || b.marks?.length || !b.sets || Math.max(...b.size) < 1.9) return; let v = least, q0 = 0, k0 = -1; b.sets.forEach((P, q) => P.forEach((p, k) => { const t = top[q * NC + k]; if (t > v && t < 1e3) { v = t; q0 = q; k0 = k; } })); if (k0 >= 0) this.openCrack(b, b.sets[q0][k0], q0, k0); },
  /** No two parts are equally good: concrete strength, bars and how evenly it lands differ. 0 to 1, fixed for each part. */
  luckOf(root) { const v = Math.sin(root.id * 78.233 + 1.7) * 43758.5453; return v - Math.floor(v); },
  /** How long the lumps are that a blow of e J/kg leaves: about 1 m after 3 m of fall, 0.4 m after 10 m. */
  lumpSize(e, mat = MAT.BEAM, root = null) { const q = 30 / Math.max(3, e), luck = !root ? 1 : mat === MAT.SLAB ? 0.72 + 2.1 * this.luckOf(root) ** 2.6 : 0.8 + 0.7 * this.luckOf(root) ** 2; return luck * (mat === MAT.SLAB ? Math.max(1.3, Math.min(5, 2.6 * Math.pow(q, 0.62))) : Math.max(0.6, Math.min(2.6, 0.9 * Math.pow(q, 0.62)))) * (this.tough ? 1.15 : 0.95); },
  /** One blow or overload: crushes the place that was hit, cuts the piece along its grain, and ties the lumps by their bars. */
  fracture(b, dv, at, list) {
    if (b.mat === MAT.THING) return; const e = (dv * dv) / 2, big = Math.max(...b.size), V0 = b.volume; let poly = b.poly, crushed = 0, place = null; const planes = (list || []).slice();
    // the energy of the blow against the crushing strength gives the volume that is crushed where it lands
    if (at && dv > 2.4) { const Vc = Math.min(0.3 * V0, ((0.5 * b.mass * dv * dv) / (BD.params.fc * 1e6 * 0.15)) * (this.tough ? 0.7 : 1.15));      /* 4 MJ to grind up a cubic metre of old concrete */ if (Vc > 0.0012 || planes.length) { const c = this.cutCorner(b, poly, at, Vc); if (c) { poly = c.poly; crushed = c.v; place = at; } } }
    // a long part that lands flat and hard is cracked by the shock itself, across its length
    if (at && big >= 1.15 && e > (this.tough ? 16 : 14) && b.sets) { let gap = this.lumpSize(e, b.mat, b.root); if (b.mat === MAT.SLAB) gap = Math.min(gap, 2 * Math.sqrt(30 / e)); /* luck decides how small, not whether a fall of a storey cracks a floor through */ const x = extent(b.poly); b.sets.forEach((P, q) => { const a = this.grainOf(b.root, b.mat).find((f) => f.planes.includes(P[0]))?.axis ?? 0; if (x.size[a] < 1.25 * gap) return; const cut = planes.filter((c) => c.q === q && !c.strip).map((c) => c.p.at); let last = x.lo[a]; for (const p of P) { if (cut.includes(p.at)) { last = p.at; continue; } const next = Math.min(x.hi[a], ...cut.filter((v) => v > p.at)); if (p.at - last > gap * p.room && next - p.at > 0.45 * gap && planes.length < 24) { planes.push({ p, q }); last = p.at; } } }); }
    // short lumps have no span to bend over: a hard enough blow splits them across
    if (!planes.length && big < 1.15 && e > (big > 0.8 ? 19 : 60) * (0.75 / Math.max(0.3, big)) * (this.tough ? 1.5 : 1)) { const p = this.splitLump(b, poly, at); if (p) planes.push(p); }
    if (list && !planes.length && !crushed) return;
    if (!planes.length && (!crushed || crushed < 0.012 * V0)) { b.worn = Math.min(1, (b.worn || 0) + 0.004 * e); return; }
    this.cutPiece(b, poly, planes, e, crushed, place);
  },
  /** Takes a corner of about this volume off at the place that was hit. */
  cutCorner(b, poly, at, V) {
    const p = this.toPart(b, at), x = extent(poly), c = measure(poly).c, d = p.map((v, k) => (v - c[k]) / Math.max(0.08, x.size[k])), l = Math.hypot(...d); if (l < 0.05) return null; const n = d.map((v) => v / l), q = n.map((v, k) => v / Math.max(0.12, x.size[k])), m = Math.hypot(...q), u = q.map((v) => v / m); let far = -1e9; for (const t of points(poly)) far = Math.max(far, u[0] * t[0] + u[1] * t[1] + u[2] * t[2]);
    const thin = Math.min(...x.size); let h = Math.min(0.45 * thin, Math.max(0.02, Math.cbrt(V) * 0.8)), best = null; const v0 = measure(poly).v; for (let i = 0; i < 5; i++) { const g = clip(poly, u, far - h); if (g.length < 4) { h *= 0.6; continue; } const v = v0 - measure(g).v; best = { poly: g, v }; if (v < 0.5 * V) h *= 1.45; else if (v > 1.7 * V) h *= 0.72; else break; } return best && best.v > 1e-5 ? best : null;
  },
  /** A plane across a compact lump, through where it was hit, along its own grain. */
  splitLump(b, poly, at) { const r = rng(b.id * 31 + 5), x = extent(poly), a = x.size.indexOf(Math.max(...x.size)), n = [0, 1, 2].map((k) => (k === a ? 1 : (r() - 0.5) * 1.1)), l = Math.hypot(...n), m = n.map((v) => v / l), c = measure(poly).c, p = at ? this.toPart(b, at) : c, s = c.map((v, k) => v + Math.max(-0.22, Math.min(0.22, (p[k] - v) * 0.4)) * (k === a ? 1 : 0)); return { p: { n: m, d: m[0] * s[0] + m[1] * s[1] + m[2] * s[2], at: s[a], loose: true, k: 0.8 + 0.4 * r(), way: r() }, q: -1 }; },
  /** Game mode: a crack takes a piece apart only where both parts stay large, or where a corner no bigger than a bucket comes off. Elsewhere it stays an open crack. */
  worthIt(A, B) { let w = this.tuning.whole; if (!w) return true; const c = this.activeN / this.tuning.cap; w *= 1 + 1.3 * Math.min(1.5, c * c); const a = measure(A).v, b = measure(B).v, S = a < b ? A : B, v = Math.min(a, b); return v < 0.05 || Math.max(...extent(S).size) >= w; },
  /** Cuts a piece along planes. e: energy of the blow, J/kg. */
  cutPiece(b, poly, planes, e, crushed, place) {
    let list = [{ f: poly, k: [] }]; planes.forEach(({ p, q, strip }, i) => { const next = []; for (const s of list) { if (strip) { const x = extent(s.f).size.slice().sort((u, v) => v - u); if (x[1] > 0.62 || x[0] < 0.7 || s.k.length < 2) { next.push(s); continue; } } else if (q > 0 && s.k.length && (p.way * 7 + s.k.length * 0.37 + s.k[0] * 0.61) % 1 < 0.45) { next.push(s); continue; } /* a crack stops at another one */ const A = clip(s.f, p.n, p.d), B = clip(s.f, p.n.map((v) => -v), -p.d); if (A.length > 3 && B.length > 3 && A !== s.f && B !== s.f && measure(A).v > 4e-4 && measure(B).v > 4e-4 && this.worthIt(A, B)) next.push({ f: A, k: [...s.k, i] }, { f: B, k: [...s.k, i] }); else next.push(s); } list = next; });
    // a hard blow also splits the lumps across
    { const size = e > 45 ? 1.9 * this.lumpSize(e, b.mat, b.root) : 1e9, plate = !isMember(b.mat) && planes.length > 0; for (let i = 0; i < list.length && list.length < 40; i++) { const f = list[i].f, x = extent(f), a = x.size.indexOf(Math.max(...x.size)), odd = plate && x.size[a] > 0.85 && x.size[a] < 1.5 && (Math.abs(x.lo[0] * 7.3 + x.lo[1] * 3.1 + x.lo[2] * 5.7) + b.root.id * 0.37) % 1 < (this.tough ? 0.5 : 0.72); if ((x.size[a] < size && !odd) || measure(f).v < 0.02) continue; const r = rng(b.root.id * 977 + Math.round(1000 * Math.abs(x.lo[0] + 3 * x.lo[1] + 7 * x.lo[2]))), n = [0, 1, 2].map((k) => (k === a ? 1 : (r() - 0.5) * 1.1)), l = Math.hypot(...n), m = n.map((v) => v / l), c = measure(f).c, s = c.map((v, k) => v + (k === a ? (r() - 0.5) * (odd ? 0.55 : 0.3) * x.size[a] : 0)), d = m[0] * s[0] + m[1] * s[1] + m[2] * s[2], A = clip(f, m, d), B = clip(f, m.map((v) => -v), -d); if (A.length > 3 && B.length > 3 && measure(A).v > 1e-3 && measure(B).v > 1e-3 && this.worthIt(A, B)) { planes.push({ p: { n: m, d, at: s[a], loose: true, k: 0.8 + 0.4 * r(), way: r() }, q: -1 }); const k = planes.length - 1; list.splice(i, 1, { f: A, k: [...list[i].k, k] }, { f: B, k: [...list[i].k, k] }); i--; } } }
    for (let i = 0; i < planes.length; i++) if (planes[i].k !== undefined && !list.some((s) => s.k.includes(i))) this.R.firmer(b.id, planes[i].q, planes[i].k, 1e6);
    if (list.length < 2 && poly === b.poly) return; const V0 = b.volume, c = this.bodyPos(b), i3 = b.id * 3, w = [...this.R.W.subarray(i3, i3 + 3)], v = [...b.vel], motion = (p) => { const r = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]; return [0, 1, 2].map((k) => v[k] + w[(k + 1) % 3] * r[(k + 2) % 3] - w[(k + 2) % 3] * r[(k + 1) % 3]); };
    // along each crack a strip of concrete turns to grit: thicker the harder the blow, and in poorly tied concrete
    const seams = [], box = new Map(list.map((q) => [q, extent(q.f)])), touch = (q, n, d) => q.f.some((f) => f.n[0] * n[0] + f.n[1] * n[1] + f.n[2] * n[2] > 0.9999 && Math.abs(f.d - d) < 2e-3);
    planes.forEach(({ p }, i) => {
      if (!list.some((q) => q.k.includes(i))) return; const m = p.n.map((v) => -v); let L = list.filter((q) => touch(q, p.n, p.d)), M = list.filter((q) => touch(q, m, -p.d)); if (!L.length || !M.length) return; if (L.length < M.length) [L, M] = [M, L];
      // each lump on one side of the crack belongs to the one across from it that it faces most
      const k0 = p.n.map(Math.abs).reduce((k, v, q, A) => (v > A[k] ? q : k), 0), U = [0, 1, 2].filter((k) => k !== k0); for (const A of L) { const x = box.get(A); let B = null, most = 0.004; for (const q of M) { const y = box.get(q), w = U.reduce((t, k) => t * Math.max(0, Math.min(x.hi[k], y.hi[k]) - Math.max(x.lo[k], y.lo[k])), 1); if (w > most) { most = w; B = q; } } if (!B) continue; const y = box.get(B), mid = [0, 1, 2].map((k) => (Math.max(x.lo[k], y.lo[k]) + Math.min(x.hi[k], y.hi[k])) / 2), t = p.d - (p.n[0] * mid[0] + p.n[1] * mid[1] + p.n[2] * mid[2]); seams.push({ A, B, p, at: mid.map((q, k) => q + p.n[k] * t), size: [0, 1, 2].map((k) => Math.max(0.05, Math.min(x.hi[k], y.hi[k]) - Math.max(x.lo[k], y.lo[k]))) }); } });
    const strip = Math.min(0.1, 0.02 + 0.00055 * e) * (this.tough ? 0.8 : 1.2), dust = Math.min(0.4, seams.reduce((s, q) => { const a = q.p.n.map(Math.abs), k = a.indexOf(Math.max(...a)); return s + strip * q.size[(k + 1) % 3] * q.size[(k + 2) % 3]; }, 0) / V0), whole = list.reduce((s, q) => s + measure(q.f).v, 0), mass = b.mass * (1 - crushed / V0) * (1 - dust);
    const old = b.tied ? [...b.tied].map((t) => this.tieEnds(t, b)) : [], seamAt = seams.map((s) => this.toWorld(b, s.at)), ends = seams.map((s) => { const a = s.p.n.map(Math.abs), k = a.indexOf(Math.max(...a)), u = [0, 1, 2].filter((q) => q !== k).sort((x, y) => s.size[y] - s.size[x])[0]; return [-0.32, 0.32].map((t) => { const q = s.at.slice(); q[u] += t * s.size[u]; return this.toWorld(b, q); }); });
    const big0 = Math.max(...b.size); this.removeBody(b); this.cracks += planes.length; const made = [];
    for (const s of list) { const V = measure(s.f).v, m = (mass * V) / whole, x = extent(s.f); if (Math.max(...x.size) < this.lump || V < 0.004) { this.pebble(this.fromRoot(b, c, measure(s.f).c), m, motion); continue; } // a hard blow drives the lumps apart along the ground, away from the middle of the piece
      const g = this.fromRoot(b, c, measure(s.f).c), dx = g[0] - c[0], dz = g[2] - c[2], h = Math.hypot(dx, dz) || 1, push = e > 12 ? Math.min(0.9, 0.06 * Math.sqrt(2 * e) * (h / (0.4 * big0))) * (0.6 + 0.8 * s.f[0].d % 1) : 0, go = push ? (p) => { const u = motion(p); return [u[0] + (dx / h) * push, u[1], u[2] + (dz / h) * push]; } : motion; const id = this.addPiece(b.root, b.mat, s.f, m, go, w, { part: b.part, from: b }); if (id >= 0) { const q = this.bodies[id]; q.blow = b.blow; q.blowAt = b.blowAt; q.from = b.from; q.worn = Math.min(1, (b.worn || 0) + e / 260); if (b.marks) this.keepMarks(b, q); made.push([q, s]); } }
    // the bars go on through the crack
    const hold = Math.max(0, Math.min(1, 1.25 - e / (this.tough ? 74 : 70))); const of = new Map(made.map(([q, l]) => [l, q])), held = new Map(); if (hold >= 0.06) seams.forEach((s, j) => { if (s.p.loose) return; const A = of.get(s.A), B = of.get(s.B); if (A && B) { if (A.state === 1 && B.state === 1) this.bridge(A, B, b, seamAt[j], ends[j], s, hold); return; }
      // the lump between two cracks has crumbled: the bars that ran through it now join its neighbours
      const lost = A ? s.B : s.A, one = A || B; if (!one) return; const h = held.get(lost); if (!h) held.set(lost, [one, j]); else if (h[0] !== one && h[0].state === 1 && one.state === 1) { this.bridge(h[0], one, b, seamAt[j].map((v, k) => (v + seamAt[h[1]][k]) / 2), ends[j].map((q, i) => q.map((v, k) => (v + ends[h[1]][i][k]) / 2)), s, hold); held.delete(lost); } });
    for (const t of old) { let best = null, d = 1e9; for (const [q] of made) { const P = this.bodyPos(q), l = Math.hypot(P[0] - t.at[0], P[1] - t.at[1], P[2] - t.at[2]) - Math.max(...q.size) * 0.45; if (l < d) { d = l; best = q; } } if (!best || best.state !== 1 || d > 0.35) continue; if (typeof t.other === 'number' ? !this.nodeGone[t.other] : t.other.state && t.other.state !== 4) this.tie(best, t.other, t.at, t.bars * (0.75 + 0.25 * hold), t.d, t); }
    if (crushed > 0 && place) this.toFines(place, b.mass * (crushed / V0), v, 0.2, 0.6 + 0.3 * Math.sqrt(2 * e)); // what comes out of a crack: one wedge or flake the size of a hand to a bucket, and grit
    if (dust > 0) seams.forEach((s, j) => { let m = (b.mass * (1 - crushed / V0) * dust) / seams.length; const n = Math.max(...s.size) > 1.1 ? 2 : 1, chunk = Math.min((0.75 * m) / n, 12 + 42 * s.p.k * s.p.k * (s.p.way ?? 0.5)); if (chunk > 6) for (let i = 0; i < n; i++) { this.pebble(n > 1 ? ends[j][i] : seamAt[j], chunk, motion); m -= chunk; } this.toFines(seamAt[j], m, v, 0.3, 0.5 + 0.2 * Math.sqrt(2 * e)); });
    if (seams.length) this.emit('snap', c[0], c[1], c[2], b.mass * e * 0.25);
  },
  /** Cracks that run through a part of a piece stay in that part. */
  keepMarks(b, q) { q.sets?.forEach((P, i) => { const S = b.marks.filter((m) => P.includes(m.p)); for (const m of S) { (q.marks ||= []).push({ p: m.p, q: i }); this.R.firmer(q.id, i, P.indexOf(m.p), this.afterCrack(b.mat)); this.emit('crackline', 0, 0, 0, 0, { id: q.uid, n: m.p.n, d: m.p.d }); } }); },
  /** Bars and mesh across a crack. The first bending needs the full moment of the reinforced section; once the concrete there is gone only the bars are left. */
  bridge(A, B, b, mid, ends, s, hold) {
    const src = b.root.src; if (isMember(b.mat)) { const bars = src.bars || this.det.section(src.raw.e).bars, d = bars[0].d, n = bars.length, h = Math.max(0.2, Math.min(...b.size)); this.tie(A, B, mid, n * hold, d, { full: 0.3 * n * 0.785 * d * d * 4.2e8 * h * hold, most: (this.tough ? 2.6 : 1.6) * (0.5 + hold) }); return; }
    if (b.mat === MAT.PARTITION) return; const slab = b.mat === MAT.SLAB || b.mat === MAT.CORE, d = slab ? 0.01 : 0.006, l = Math.max(...s.size), n = l / (slab ? 0.18 : 0.15); for (const at of l > 0.7 ? ends : [mid]) this.tie(A, B, at, (n * hold) / (l > 0.7 ? 2 : 1), d, { full: 0.5 * n * 0.785 * d * d * 4.2e8 * (slab ? 0.13 : 0.06) * hold, most: 2.4 * (0.5 + hold) });
  },
  /** Where a tie of a piece ends, and what is at its other end. */
  tieEnds(t, b) { const first = t.b === b, l = first ? t.la : t.lb, o = b.id * 7, P = this.BP, r = qRot([P[o + 3], P[o + 4], P[o + 5], P[o + 6]], l); return { at: [P[o] + r[0], P[o + 1] + r[1], P[o + 2] + r[2]], other: first ? t.to : t.b, bars: t.bars, d: t.d, most: t.most, full: 0 }; },
  /** World position of a place of the part, for a piece that has just been taken away. */
  fromRoot(b, c, p) { const o = b.id * 7, P = this.BP, l = this.inRoot(b.root, p, b.part), r = qRot([P[o + 3], P[o + 4], P[o + 5], P[o + 6]], l.map((v, k) => v - b.off[k])); return [c[0] + r[0], c[1] + r[1], c[2] + r[2]]; },
  /** Pressed harder than concrete holds: it is ground away where the load is, and small lumps are crushed whole. */
  grindAt(b, F, at) {
    const big = Math.max(...b.size); if (b.mat === MAT.THING) return; if (big < 0.72 || b.volume < 0.04) return this.crushAway(b, this.bodyPos(b)); const V = Math.min(0.3 * b.volume, Math.max(0.008, (F * 0.24) / (BD.params.fc * 1e6))), c = this.cutCorner(b, b.poly, at, V); if (!c) return; b.worn = Math.min(1, (b.worn || 0) + 0.16);
    // pressed between two points long enough, a lump splits along the line between them
    const p = (b.worn > 0.3 || big > 0.85) && big < 1.8 ? this.splitLump(b, c.poly, at) : null; this.cutPiece(b, c.poly, p ? [p] : [], 4, c.v, at);
  },
  /** Two that were driven into each other: what lay in both places at once has been ground away, half from each, or all from the piece if the other is a floor. */
  grindInto(list) {
    let n = 160; const late = this.intoLate ||= []; list = late.splice(0).concat(list); for (let k = 0; k < list.length; k++) { const [B, A, deep, at, dir] = list[k]; if (n-- <= 0) { if (late.length < 600) late.push(list[k]); continue; } const lump = (q) => q && q.kind === KIND.PIECE && q.state === 1; const both = lump(A) && lump(B) && A.mat !== MAT.THING && B.mat !== MAT.THING, soft = lump(A) && lump(B) && !both; if (lump(B) && (!soft || B.mat === MAT.THING)) this.grindFace(B, at, dir, deep, both ? 0 : 0.5); if (lump(A) && (!soft || A.mat === MAT.THING)) this.grindFace(A, at, dir.map((v) => -v), deep, both ? 0 : 0.5); }
  },
  grindFace(b, at, n, deep, more) {
    if (this.time - (b.ground || -1) < 0.15) return; b.ground = this.time; if (b.mat === MAT.THING) return this.squash(b, at, n, deep); const p = this.toPart(b, at), q = this.toPart(b, at.map((v, k) => v + 0.1 * n[k])), d = q.map((v, k) => v - p[k]), l = Math.hypot(...d) || 1, m = d.map((v) => -v / l), poly = clip(b.poly, m, m[0] * p[0] + m[1] * p[1] + m[2] * p[2] - more * deep), V = b.volume, v = poly.length > 3 ? measure(poly).v : 0;
    if (v < 0.3 * V || v < 0.012) { if (Math.max(...b.size) < 0.9) this.crushAway(b, this.bodyPos(b)); return; } if (v < 0.997 * V) this.cutPiece(b, poly, [], 2, V - v, at);
  },
  /** Furniture, frames and rails are squeezed flat, or crumple back from what runs into them. */
  squash(b, at, n, deep) {
    const o = b.id * 7, P = this.BP, Q = [P[o + 3], P[o + 4], P[o + 5], P[o + 6]], l = qRot(inv(Q), n), w = qRot(inv(Q), at.map((v, k) => v - P[o + k])), s = b.size.slice(), least = s.map((v) => Math.min(v, 0.06)); let k = [0, 1, 2].reduce((a, c) => (Math.abs(l[c]) > Math.abs(l[a]) ? c : a), 0), cut = Math.min(s[k] - least[k], (deep * 1.05) / Math.max(0.5, Math.abs(l[k]))), side = Math.sign(l[k]);
    if (cut < 0.02) { let near = 1e9; k = -1; for (let c = 0; c < 3; c++) { if (s[c] < 0.4) continue; const d = s[c] / 2 - Math.abs(w[c]); if (d < near) { near = d; k = c; } } if (k < 0 || near > 0.7 * s[k]) return; side = -Math.sign(w[k]); cut = Math.min(0.5 * s[k], Math.max(0.05, near + 0.03)); }
    s[k] -= cut; b.size = s; b.hull = null; const c = [0, 0, 0]; c[k] = (side * cut) / 2; const u = qRot(Q, c); for (let i = 0; i < 3; i++) P[o + i] += u[i]; this.R.reshape(b.id, s, b.mass); this.emit('squash', 0, 0, 0, 0, { id: b.uid, size: s.slice() });
  },
  /** A lump too small for the engine goes on in the cheaper way. */
  pebble(p, m, motion) { const s = Math.cbrt(m / DENSITY / 0.52); if (s < 0.1 || this.sN >= (this.tuning.small ? this.tuning.small + 8000 : MAXSMALL)) { this.toFines(p, m, motion(p), 0.2, 0.6); return; } const c = this.cellAt(p[0], p[2]); if (c < 0) { this.heapMass += m; return; } this.fly([p[0], Math.max(0.05, p[1]), p[2]], motion(p), s); this.smallMass += m; },
};
