// Columns, beams and joints of the hotel. Sound ones are bent boxes, computed on the graphics card from the solver's
// end positions and rotations; damaged ones near the camera are carved solids with every bar (see rcmember.js).
import * as THREE from 'three';
import { NELEM, NCOL, PER_FLOOR, NN, BEAM_D, STORIES, colSize, elemStory } from '../physics/building.js';
import { shapeOf, posture, expand } from '../physics/memberstate.js';
import { plan, beamTies } from '../physics/detailing.js';
import { writeSection, SECTION_FIELDS } from '../physics/rebar.js';
import { surfaceMaterial, TEX } from './materials.js';
import { Member, Joint, Rods, concreteMaterial, steelMaterial } from './rcmember.js';
import { Soup, FACE, pieceMaterial } from './pieces.js';
import { TieBars } from './ties.js';
import { leanMesh } from './lean.js';
import { shop } from './shapeshop.js';
import { budget } from './budget.js';

const SEG = 14, WALL = 1e6;
/** Same bend as Curve in physics/curve.js. */
const BEND = `
  attribute vec3 iA, iB, iY; attribute vec4 iTh, iHi; attribute vec4 iS;   // ends, section axis, end rotations, hinge rotations, (depth, width, undeformed length, hinge reach)
  vec3 bentPos, bentNor;
  float hk(float k) { return k * k * k - 0.5 * k * k * k * k; }
  vec2 slopes(float x, vec2 th, vec2 h) { float u = x * iS.z, k1 = clamp(1.0 - u / iS.w, 0.0, 1.0), k2 = clamp(1.0 - (iS.z - u) / iS.w, 0.0, 1.0); vec2 e = th - h; float r = e.x * (1.0 - 4.0 * x + 3.0 * x * x) + e.y * (3.0 * x * x - 2.0 * x) + h.x * k1 * k1 * (3.0 - 2.0 * k1) + h.y * k2 * k2 * (3.0 - 2.0 * k2);
    float w = iS.z * (e.x * x * (1.0 - x) * (1.0 - x) - e.y * x * x * (1.0 - x)) + h.x * iS.w * (0.5 - hk(k1)) + h.y * iS.w * hk(k2) - x * 0.5 * iS.w * (h.x + h.y); return vec2(r, w); }
  void bend(vec3 p, vec3 n) { vec3 c = normalize(iB - iA), y = normalize(iY - dot(iY, c) * c), z = cross(c, y); float x = p.x + 0.5; vec2 a = slopes(x, iTh.xy, iHi.xy), b = slopes(x, iTh.zw, iHi.zw); vec3 t = normalize(c + a.x * y - b.x * z), v = normalize(y - dot(y, t) * t), q = cross(t, v);
    bentPos = mix(iA, iB, x) + a.y * y - b.y * z + p.y * iS.x * v + p.z * iS.y * q; bentNor = normalize(n.x * t + n.y * v + n.z * q); }`;
function bentMaterial(base, depth) {
  const old = base.onBeforeCompile; base.onBeforeCompile = (s, r) => { old?.call(base, s, r); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>${BEND}`).replace(depth ? '#include <begin_vertex>' : '#include <beginnormal_vertex>', depth ? 'bend(position, vec3(0.0)); vec3 transformed = bentPos;' : 'bend(position, normal); vec3 objectNormal = bentNor;'); if (!depth) s.vertexShader = s.vertexShader.replace('vec3 transformed = vec3( position );', 'vec3 transformed = bentPos;').replace('#include <begin_vertex>', 'vec3 transformed = bentPos;').replace('vObj = position;', 'vObj = vec3(position.x * iS.z, position.y * iS.x, position.z * iS.y) + fract(iS.z * 3.1 + aDmg.w * 7.7) * 3.0;'); };
  const key = base.customProgramCacheKey?.() || ''; base.customProgramCacheKey = () => key + '-bent' + depth; return base;
}
/** Corner numbers of a bent box in three pieces along its length: for shadows and for far away. */
function plainIndex() { const I = [], ends = 4, long = (SEG + 1) * 2; for (let f = 0; f < 2; f++) { const o = f * ends; I.push(o, o + 2, o + 1, o + 2, o + 3, o + 1); } for (let f = 0; f < 4; f++) { const o = 2 * ends + f * long, w = SEG + 1; for (const [a, b] of [[0, 3], [3, SEG - 3], [SEG - 3, SEG]]) I.push(o + a, o + a + w, o + b, o + a + w, o + b + w, o + b); } return I; }
function bentBox() { const g = new THREE.BoxGeometry(1, 1, 1, SEG, 1, 1), n = g.attributes.position.count, c = new Float32Array(n * 3), q = new THREE.Color('#b9b3a6'); for (let i = 0; i < n; i++) c.set([q.r, q.g, q.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('surf', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1)); return g; }

export class Members {
  constructor(group, model, old) {
    this.group = new THREE.Group(); group.add(this.group); this.model = model; this.plan = plan(model); const scratch = new Float64Array(SECTION_FIELDS.size); for (const s of this.plan.list) s.set = writeSection(scratch, { ...s, props: model.props });
    const base = bentBox(), g = new THREE.InstancedBufferGeometry(); const many = base.index.count, few = plainIndex(); g.setIndex([...base.index.array, ...few]); g.setDrawRange(0, many); for (const k in base.attributes) g.setAttribute(k, base.attributes[k]); g.instanceCount = NELEM; const at = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(NELEM * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.a = { A: at('iA', 3), B: at('iB', 3), Y: at('iY', 3), th: at('iTh', 4), hi: at('iHi', 4), s: at('iS', 4), dmg: at('aDmg', 4) }; this.shape = Array.from({ length: NELEM }, (_, e) => shapeOf(e));
    this.mat = bentMaterial(surfaceMaterial({ damage: true, old }), false); this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.lean = leanMesh(this.mesh, [many, few.length]); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.customDepthMaterial = bentMaterial(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), true); this.group.add(this.mesh);
    for (let e = 0; e < NELEM; e++) { const q = this.shape[e], Lp = this.plan.list[this.plan.of[e]].set.Lp; this.a.s.array.set([q.h, q.b, q.L, 2 * Lp], e * 4); this.a.dmg.array[e * 4 + 3] = (e * 0.6180339) % 1; }
    // joint blocks: always there, so no gap between column and beams
    const jg = new THREE.BoxGeometry(1, 1, 1), n = jg.attributes.position.count, c = new Float32Array(n * 3), q = new THREE.Color('#b9b3a6'); for (let i = 0; i < n; i++) c.set([q.r, q.g, q.b], i * 3); jg.setAttribute('color', new THREE.BufferAttribute(c, 3)); jg.setAttribute('surf', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1)); this.jd = new THREE.InstancedBufferAttribute(new Float32Array(NN * 4), 4); for (let i = 0; i < NN; i++) this.jd.array[i * 4 + 3] = (i * 0.754877) % 1; jg.setAttribute('aDmg', this.jd);
    this.joints = new THREE.InstancedMesh(jg, surfaceMaterial({ instanced: true, damage: true, old }), NN); this.joints.frustumCulled = false; this.joints.castShadow = this.joints.receiveShadow = true; this.group.add(this.joints);
    this.steelMat = steelMaterial(); this.mats = { concrete: concreteMaterial('#dcd5c4'), stone: new THREE.MeshStandardMaterial({ color: '#8d857a', roughness: 0.95 }), floor: pieceMaterial(false) }; this.rods = new Rods(this.steelMat, 260000); this.group.add(this.rods.mesh); this.G = new Float32Array(NN * 2); this.reset(); void TEX;
  }
  reset() { this.raws = new Map(); this.cut = new Uint8Array(NELEM); this.jo = new Map(); this.ties = new Map(); this.G.fill(0); for (const m of this.near?.values() || []) this.drop(m); this.near = new Map(); this.pick = 0; }
  /** One small mesh for every material that only appears with damage. */
  samples() { const G = new THREE.Group(), add = (mat, extra, inst = false) => { const g = new THREE.BoxGeometry(0.01, 0.01, 0.01), n = g.attributes.position.count; for (const [k, s, u8] of extra) g.setAttribute(k, new THREE.BufferAttribute(new (u8 ? Uint8Array : Float32Array)(n * s), s)); const m = inst ? new THREE.InstancedMesh(g, mat, 1) : new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.position.y = -5; G.add(m); }; add(this.mats.concrete, [['aAt', 3], ['aRaw', 1], ['aCr', 4]]); add(this.mats.stone, [], true); add(this.mats.floor, [['aFace', 4, true]]); return G; }
  drop(m) { m.g.traverse((o) => o.geometry?.dispose?.()); this.group.remove(m.g); }
  sectionOf(e) { return e === undefined ? null : this.plan.list[this.plan.of[e]]; }
  mark(e) { if (e.k === 'detail') this.raws.set(e.raw.e, { ...e.raw, t: e.t }); else if (e.k === 'bend') e.ids.forEach((id, i) => { const r = this.raws.get(id), v = e.v, o = i * 8; if (r) { r.p = [v[o], v[o + 1], v[o + 2], v[o + 3]]; r.g = [v[o + 4], v[o + 5]]; r.sink = [v[o + 6], v[o + 7]]; } }); else if (e.k === 'joint') { this.jo.set(e.id, e); this.G[e.id * 2] = e.gx; this.G[e.id * 2 + 1] = e.gz; } else if (e.k === 'cut') this.cut[e.id] = 1; else if (e.k === 'tie') this.ties.set(e.id, e); else if (e.k === 'untie') this.ties.delete(e.id); }
  make(key) {
    const g = new THREE.Group(); this.group.add(g); const p = this.model.props; let o; if (key >= WALL) { const w = this.walls[key - WALL]; o = new Joint({ bx: w.len - 0.7, bz: w.thick, h: w.h, seed: key % 193, cell: 0.06, mats: this.mats, group: g, wall: true }); }
    else if (key < NELEM) { const q = this.shape[key], s = this.sectionOf(key), col = key < NCOL; o = new Member({ h: q.h, b: q.b, L: q.L, bars: s.bars, tie: { s: col ? p.tieSpacing : beamTies(p), d: p.tieBar }, seed: (key * 37) % 211, cell: 0.05, mats: this.mats, group: g, legs: p.tieLegs, embed: [col ? BEAM_D * 0.9 : 0.4, col ? BEAM_D * 0.9 : 0.4] }); }
    else { const b = colSize(Math.min(Math.floor((key - NELEM) / PER_FLOOR) - 1, STORIES - 1)); o = new Joint({ bx: b, bz: b, h: BEAM_D, seed: key % 193, cell: 0.05, mats: this.mats, group: g }); }
    const m = { key, g, o, fresh: true }; this.near.set(key, m); return m;
  }
  stateOf(raw, X, Q) { const e = raw.e, s = this.sectionOf(e), a = this.model.ei[e * 6], b = this.model.ei[e * 6 + 1]; return { ...expand(raw, s, this.model.props), pose: posture(X, Q, this.G, e, a, b, raw, s.set.Lp) }; }
  /** Which damaged members are worth full detail: visibly broken and close. */
  choose(X, camera, gone, most) {
    const list = [], c = camera.position, far = this.reach || 55, d2 = (n) => (X[n * 3] - c.x) ** 2 + (X[n * 3 + 1] - c.y) ** 2 + (X[n * 3 + 2] - c.z) ** 2, ei = this.model.ei; for (const [e, r] of this.raws) { if (this.cut[e] || gone[ei[e * 6]] || gone[ei[e * 6 + 1]]) continue; if (r.shown === undefined) { let v = r.ck || r.sink[0] > 0.01 || r.sink[1] > 0.01 ? 1 : 0; if (!v) for (const q of r.loss) if (q > 0.8) { v = 1; break; } if (!v) for (let i = 0; i < r.bars.length; i += 4) if (r.bars[i] & 6) { v = 1; break; } r.shown = v; } if (!r.shown) continue; const d = d2(ei[e * 6 + 1]); if (d < far * far) list.push([d, e]); }
    for (const [n, j] of this.jo) if (j.d > 0.1 && !gone[n]) { const d = d2(n); if (d < far * far) list.push([d, NELEM + n]); }
    this.walls?.forEach((w, i) => { const st = this.wallState?.[w.i] || 0; if (st > 40 && st < 250 && !w.nodes.some((n) => gone[n])) { const d = d2(w.nodes[0]); if (d < far * far) list.push([d, WALL + i]); } });
    list.sort((a, b) => a[0] - b[0]); const keep = new Set(list.slice(0, most).map((q) => q[1])); for (const [k, m] of this.near) if (!keep.has(k)) { this.drop(m); this.near.delete(k); } let k = 0; for (const [, e] of list) { const m = this.near.get(e), on = k++ < 7; if (k > most) break; if (m && m.casts !== on) { m.casts = on; m.g.traverse((o) => { if (o.isMesh) o.castShadow = on; }); } } this.want = [...keep].filter((k) => !this.near.has(k));
  }
  /** Has it moved enough to see from here? */
  changed(m, v, p = m.at) { const w = m.was, c = this.eye, tol = 0.001 + (p && c ? 0.0006 * Math.hypot(p[0] - c.x, p[1] - c.y, p[2] - c.z) : 0); let far = !w; if (w) for (let i = 0; i < v.length && !far; i++) if (Math.abs(v[i] - w[i]) > tol) far = true; if (far) m.was = v; return far; }
  /** A damaged member near the camera: carved beside the page, bent when it has moved, and carried along in between. False while there is nothing to show yet. */
  bend(m, raw, X, Q, a, b) {
    const mid = [0, 1, 2].map((k) => (X[a * 3 + k] + X[b * 3 + k]) / 2), late = !this.exact && performance.now() - this.t0 > 5, v = [], p = raw.p, g = raw.g; if (m.at && late && m.o.solid) { const d = mid.map((q, k) => q - m.at[k]); m.g.position.set(...d); this.rods.again(m.steel, ...d); return true; }
    for (const n of [a, b]) { for (let k = 0; k < 3; k++) v.push(X[n * 3 + k] - mid[k]); for (let k = 0; k < 4; k++) v.push(Q[n * 4 + k] * 2); } v.push(p[0], p[1], p[2], p[3], g[0], g[1], raw.sink[0], raw.sink[1], this.looks?.get(raw.e) || 0); const same = !m.o.fresh && m.at && m.raw === raw.t && !this.changed(m, v);
    if (same) { const d = mid.map((q, k) => q - m.at[k]); m.g.position.set(...d); this.rods.again(m.steel, ...d); return true; }
    const st = this.stateOf(raw, X, Q); m.o.carve(st, this.exact ? null : shop); if (!m.o.solid) { m.g.visible = false; return false; } m.was = v; m.raw = raw.t; m.o.fresh = false; m.g.visible = true; m.g.position.set(0, 0, 0); m.at = mid; const from = this.rods.here(); m.o.pose(st, this.rods); m.steel = this.rods.keep(from); return true;
  }
  update(X, Q, f, camera, bodyPose, most = this.most || 44) {
    this.eye = camera.position; this.t0 = performance.now(); shop.deliver(this.exact ? 1e9 : 3); const { A, B, Y, th, hi } = this.a, ei = this.model.ei, gone = f.gone, dm = this.a.dmg.array; if (this.pick++ % 8 === 0) this.choose(X, camera, gone, most); if (this.want?.length && (this.exact || !budget.over())) this.make(this.want.shift());
    this.rods.start();
    for (let e = 0; e < NELEM; e++) {
      const a = ei[e * 6], b = ei[e * 6 + 1], o = e * 3, m = this.near.get(e), raw = this.raws.get(e); if (this.cut[e] || gone[a] || gone[b]) { A.array[o] = B.array[o] = 0; A.array[o + 1] = -500; B.array[o + 1] = -499; if (m) { this.drop(m); this.near.delete(e); } continue; }
      if (m && this.bend(m, raw, X, Q, a, b)) { A.array[o + 1] = -500; B.array[o + 1] = -499; A.array[o] = B.array[o] = 0; continue; }
      const p = posture(X, Q, this.G, e, a, b, raw, 1); A.array.set(p.p0, o); B.array.set(p.p1, o); Y.array[o] = p.Y0[0] + p.Y1[0]; Y.array[o + 1] = p.Y0[1] + p.Y1[1]; Y.array[o + 2] = p.Y0[2] + p.Y1[2]; th.array.set(p.th, e * 4); hi.array.set(p.p, e * 4);
      const d = e * 4; dm[d] = f.damage[e] / 250; dm[d + 1] = e < NCOL ? f.shear[e] / 250 : 0; dm[d + 2] = e < NCOL ? f.crush[e] / 250 : 0;
    }
    for (const k in this.a) if (k !== 's') this.a[k].needsUpdate = true;
    const M = this.joints.instanceMatrix.array; for (let n = 0; n < NN; n++) {
      const o = n * 16, m = this.near.get(NELEM + n); if (n < PER_FLOOR || gone[n]) { M.fill(0, o, o + 16); if (m) { this.drop(m); this.near.delete(NELEM + n); } continue; } const w = Q[n * 4], x = Q[n * 4 + 1], y = Q[n * 4 + 2], z = Q[n * 4 + 3], ex = [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)], ey = [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)], ez = [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)], b = colSize(Math.min(Math.floor(n / PER_FLOOR) - 1, STORIES - 1)) + 0.012, h = BEAM_D - 0.01, c = [0, 1, 2].map((k) => X[n * 3 + k] - ey[k] * (BEAM_D / 2 + 0.005));
      if (m) { const j = this.jo.get(n), s = [ex[0] - j.gz * ex[1], ex[1] + j.gz * ex[0] - j.gx * ex[2], ex[2] + j.gx * ex[1]], st = { o: c, up: ey, side: s, k: j.d, top: 0, bottom: j.sink, width: j.w }; m.o.carve(st, this.exact ? null : shop); if (m.o.solid) { m.g.visible = true; if (m.o.fresh || this.changed(m, [...c, ex[0], ex[1], ey[0], ey[1], ey[2], s[0], s[1], s[2], j.w], c)) m.o.pose(st); m.o.fresh = false; M.fill(0, o, o + 16); continue; } m.g.visible = false; }
      M[o] = ex[0] * b; M[o + 1] = ex[1] * b; M[o + 2] = ex[2] * b; M[o + 4] = ey[0] * h; M[o + 5] = ey[1] * h; M[o + 6] = ey[2] * h; M[o + 8] = ez[0] * b; M[o + 9] = ez[1] * b; M[o + 10] = ez[2] * b; M[o + 12] = c[0]; M[o + 13] = c[1]; M[o + 14] = c[2]; M[o + 15] = 1; const j = this.jo.get(n); this.jd.array[n * 4 + 1] = j ? Math.min(1, j.d * 1.6) : 0; this.jd.array[n * 4 + 2] = j ? j.d : 0;
    }
    this.joints.instanceMatrix.needsUpdate = this.jd.needsUpdate = true; this.drawTies(X, Q, bodyPose, camera.position); for (const [P, R, n, d] of this.barsNow || []) this.rods.rod(P, R, n, d, 6); this.barsNow = []; this.rods.finish();
  }
  /** A core wall near the camera: X cracks, crushed corners, bars at its two ends that bow out. */
  wall(i, ex, ey, ez, p, k) {
    const m = this.near.get(WALL + i); if (!m) return false; const w = this.walls[i], st = { o: p, up: ey, side: ex, k: Math.min(0.95, k), top: 0, bottom: 0, width: Math.min(3, k * 5) }; m.o.carve(st, this.exact ? null : shop); if (!m.o.solid) { m.g.visible = false; return false; } m.g.visible = true; if (m.o.fresh || this.changed(m, [...p, ...ex, ...ey, st.width], p)) m.o.pose(st); m.o.fresh = false; if (k < 0.45) return true;
    const X = (w.len - 0.7) / 2 - 0.07, H = w.h / 2, P = new Float32Array(36), R = new Float32Array(12).fill(0.01), z = [ex[1] * ey[2] - ex[2] * ey[1], ex[2] * ey[0] - ex[0] * ey[2], ex[0] * ey[1] - ex[1] * ey[0]];
    for (const s of [-1, 1]) for (let q = 0; q < 6; q++) { const x0 = s * (X - Math.floor(q / 2) * 0.13), z0 = (q % 2 ? 1 : -1) * (w.thick / 2 - 0.05); for (let j = 0; j < 12; j++) { const t = j / 11, y = (t - 0.5) * 2 * H, low = Math.max(0, Math.sin(Math.PI * Math.min(1, Math.min(t, 1 - t) / 0.24))), b = (k - 0.4) * 0.16 * low * low, xx = x0 + s * b, zz = z0 + Math.sign(z0) * b * 0.8; for (let v = 0; v < 3; v++) P[j * 3 + v] = p[v] + ex[v] * xx + ey[v] * y + z[v] * zz; } this.barsNow.push([P.slice(), R, 12, 0.02]); } return true;
  }
  /** Surviving bars between a joint (or a piece) and the piece that hangs on them. */
  drawTies(X, Q, bodyPose, eye) { (this.tieBars ||= new TieBars()).draw(this.rods, this.ties, bodyPose, (n) => ({ p: [X[n * 3], X[n * 3 + 1], X[n * 3 + 2]], q: [Q[n * 4 + 1], Q[n * 4 + 2], Q[n * 4 + 3], Q[n * 4]] }), eye, this.tiesMost || 700); }
  /** Shape of a member just before it broke, for the piece that comes from it: exactly what was on screen. */
  bake(raw, pose, part) {
    const m = this.near.get(raw.e); if (!m) return null; const s = this.sectionOf(raw.e), st = { ...expand(raw, s, this.model.props), pose }; if (!m.o.solid) return null; const rods = (this.spare ||= new Rods(this.steelMat, 40000)); rods.start(); m.o.pose(st, rods); const k = m.o.skins.find((q) => q.mesh.visible && (part === 0 || q.part === part)); if (!k) return null;
    const S = new Soup(), p = k.p.array, n = k.q.array, raws = k.g.attributes.aRaw.array, t = k.g.index.array; for (let i = 0; i < t.length; i++) { const v = t[i]; S.p.push(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]); S.n.push(n[v * 3], n[v * 3 + 1], n[v * 3 + 2]); S.i.push(raws[t[i - (i % 3)]] + raws[t[i - (i % 3) + 1]] + raws[t[i - (i % 3) + 2]] > 1.5 ? FACE.RAW : FACE.CAST); }
    return S;
  }
  dispose() { this.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); }
}
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
