// What the drawing and the cutting need to know about one damaged member, taken from the solver's numbers.
import { BEAM_D, BEAM_B, SLAB_T, STORIES, PER_FLOOR, NCOL, STORY_H, colSize, elemStory, isXBeam, beamInfo } from './building.js';
import { DETAIL, NTIE } from './rebar.js';
import { EF } from './model.js';
import { beamTies } from './detailing.js';

/** Fixed facts of a member as drawn: depth h (y), width b (z) and length between the joint blocks. */
export function shapeOf(e) {
  if (e < NCOL) { const s = elemStory(e), b = colSize(s); return { column: true, h: b, b, L: STORY_H[s] - BEAM_D }; }
  return { column: false, h: BEAM_D - 0.012, b: BEAM_B, L: beamInfo(e).len - 2 * halfOf(e) };
}
const halfOf = (e) => colSize(Math.min(elemStory(e), STORIES - 1)) / 2;
/** Compact state that is sent and recorded. */
export function rawState(det, f, e) {
  const D = det.view(e), sec = det.section(e), nb = sec.bars.length, o0 = e * f.ES, E = f.E, L0 = E[o0 + EF.L0], col = e < NCOL, nt = Math.max(1, Math.min(NTIE, Math.floor(L0 / (col ? det.props.tieSpacing : beamTies(det.props)))));
  const r = { e, loss: new Float32Array(72), bars: new Float32Array(nb * 8), ties: new Float32Array(nt), ck: null, p: [E[o0 + EF.pz1], E[o0 + EF.pz2], E[o0 + EF.py1], E[o0 + EF.py2]], g: [E[o0 + EF.gz], E[o0 + EF.gy]], sink: [0, 0], bl: det.holes?.get(e) || null };
  if (col) { const a = f.EN[e * 6], b = f.EN[e * 6 + 1]; r.sink[0] = a >= PER_FLOOR ? det.joint(a).sink : 0; r.sink[1] = det.joint(b).sink; }
  if (!D) return r; const S = sec.set;
  for (let s = 0; s < 2; s++) { const o = DETAIL.end(s), c = o + DETAIL.cells;
    for (let k = 0; k < 36; k++) { const i = Math.floor(k / 6), t = k % 6, edge = i === 0 || i === 5 || t === 0 || t === 5, big = D[c + k * 2], dm = D[c + k * 2 + 1]; r.loss[s * 36 + k] = edge ? (dm >= 1 ? 1 + Math.min(1.6, Math.max(0, big - S.esp) / (3 * S.esp)) : 0) : dm >= 1 ? 1.3 : Math.max(0, (dm - 0.45) / 0.55); }
    for (let k = 0; k < nb; k++) { const p = o + DETAIL.bars + k * 9, z = sec.bars[k], q = (s * nb + k) * 4, fl = D[p + 6]; r.bars[q] = fl; r.bars[q + 1] = Math.max(0, D[p + 3]); r.bars[q + 2] = D[p + 2]; if (fl & 4) { const g = s ? -1 : 1; r.bars[q + 3] = Math.min(0.4, Math.max(0, (D[o + 2] + g * z.y * D[o] - g * z.z * D[o + 1]) * 0.8 + D[p + 3] * S.Lp)); } }
  }
  // where bars have bowed out they have pushed the cover off along the whole bow
  for (let s = 0; s < 2; s++) for (let k = 0; k < nb; k++) { const w = r.bars[(s * nb + k) * 4 + 1]; if (w > 0.004) { const c = S.near[k]; for (const q of [c, c % 6 ? c - 1 : c, c % 6 < 5 ? c + 1 : c, c > 5 ? c - 6 : c, c < 30 ? c + 6 : c]) { const i = Math.floor(q / 6), t = q % 6; if (i === 0 || i === 5 || t === 0 || t === 5) r.loss[s * 36 + q] = Math.max(r.loss[s * 36 + q], 1.2 + Math.min(1.5, w * 25)); } } }
  const t = DETAIL.end(2), c = t + NTIE + 1; for (let i = 0; i < nt; i++) r.ties[i] = D[t + i];
  if (D[c] > 0.5) { const drop = D[c + 5], rub = D[c + 8], tan = D[c + 2], open = r.ties.reduce((s, v) => s + v, 0) / nt, split = rub > 0.004 || drop > 0.004; r.ck = { at: D[c + 3], tan, ny: -Math.cos(D[c + 1]), nz: Math.sin(D[c + 1]), drop, w: Math.max(0.0006, D[c + 6]), split, crush: (drop * 1.1) / Math.sqrt(1 + tan * tan) + (split ? Math.min(0.012, rub * 0.1) : 0), spall: split ? Math.min(0.62, 0.01 + 0.9 * rub + 0.9 * drop + 0.3 * open) : 0, second: D[c + 7] }; }
  return r;
}
/** A number that changes when the member looks different. */
export function lookOf(r) {
  let h = 17; const add = (v) => { h = (Math.imul(h, 31) + Math.round(v)) | 0; }; for (const v of r.loss) add(v * 5); for (let i = 0; i < r.bars.length; i += 4) { add(r.bars[i] & 6); add(Math.sqrt(r.bars[i + 1]) * 25); add(Math.min(0.02, r.bars[i + 2]) * 400); } for (const v of r.ties) add(v * 4); for (const v of r.p) add(v * 400); for (const v of r.g) add(v * 400); for (const v of r.sink) add(v * 60); if (r.ck) { add(r.ck.w * 300); add(r.ck.crush * 40); add(r.ck.spall * 20); add(r.ck.split ? 7 : 3); add(r.ck.second * 4); } if (r.bl) for (const q of r.bl) { add(q.u * 100); add(q.r * 100); add(q.part * 50); } return h;
}
/** Everything the member mesh wants, from the compact state. */
export function expand(r, sec, props) {
  const nb = sec.bars.length, col = r.e < NCOL, S = sec.set, out = { loss: [r.loss.subarray(0, 36), r.loss.subarray(36, 72)], strain: [], bars: [], ties: Array.from(r.ties), ck: r.ck, bl: r.bl, Lb: S.Lb, Lp: S.Lp, esu: S.esu, openLen: props.tieSpacing * (1 + 1.2 * r.ties.reduce((s, v) => s + (v > 0.4 ? 1 : 0), 0)), sink: col ? r.sink : null, block: BEAM_D };
  for (let s = 0; s < 2; s++) { const st = [0, 0, 0, 0], q = []; for (let k = 0; k < nb; k++) { const o = (s * nb + k) * 4, z = sec.bars[k], B = { flag: r.bars[o], bow: r.bars[o + 1], emax: r.bars[o + 2], open: r.bars[o + 3] }; q.push(B); if (z.y < -0.3 * sec.h) st[0] = Math.max(st[0], B.emax); if (z.y > 0.3 * sec.h) st[1] = Math.max(st[1], B.emax); if (z.z < -0.3 * sec.b) st[2] = Math.max(st[2], B.emax); if (z.z > 0.3 * sec.b) st[3] = Math.max(st[3], B.emax); } out.strain.push(st); out.bars.push(q); }
  return out;
}

const axisOf = (Q, n, k, o) => { const w = Q[n * 4], x = Q[n * 4 + 1], y = Q[n * 4 + 2], z = Q[n * 4 + 3]; if (k === 0) { o[0] = 1 - 2 * (y * y + z * z); o[1] = 2 * (x * y + w * z); o[2] = 2 * (x * z - w * y); } else if (k === 1) { o[0] = 2 * (x * y - w * z); o[1] = 1 - 2 * (x * x + z * z); o[2] = 2 * (y * z + w * x); } else { o[0] = 2 * (x * z + w * y); o[1] = 2 * (y * z - w * x); o[2] = 1 - 2 * (x * x + y * y); } return o; };
const twist = (v, g) => { const [x, y, z] = v; v[0] = x - g[1] * y; v[1] = y + g[1] * x - g[0] * z; v[2] = z + g[0] * y; return v; };
/** End points, axes and rotations of member e for the bent line. G: twist of the joint blocks, two numbers per node. */
export function posture(X, Q, G, e, a, b, r, Lp) {
  const col = e < NCOL, ax = col ? 1 : isXBeam(e) ? 0 : 2, ay = col ? 2 : 1, t0 = axisOf(Q, a, ax, [0, 0, 0]), t1 = axisOf(Q, b, ax, [0, 0, 0]), Y0 = axisOf(Q, a, ay, [0, 0, 0]), Y1 = axisOf(Q, b, ay, [0, 0, 0]), p0 = [0, 0, 0], p1 = [0, 0, 0];
  if (!col) { const ga = [G[a * 2], G[a * 2 + 1]], gb = [G[b * 2], G[b * 2 + 1]]; twist(t0, ga); twist(Y0, ga); twist(t1, gb); twist(Y1, gb); }
  const half = col ? 0 : halfOf(e), down = col ? 0 : BEAM_D / 2 + 0.006, sk = r?.sink || [0, 0];
  for (let k = 0; k < 3; k++) { p0[k] = X[a * 3 + k] + t0[k] * (half - sk[0]) - (col ? 0 : Y0[k] * down); p1[k] = X[b * 3 + k] - t1[k] * (col ? BEAM_D - sk[1] : half) - (col ? 0 : Y1[k] * down); }
  let cx = p1[0] - p0[0], cy = p1[1] - p0[1], cz = p1[2] - p0[2]; const l = Math.hypot(cx, cy, cz) || 1e-6; cx /= l; cy /= l; cz /= l;
  let yx = Y0[0] + Y1[0], yy = Y0[1] + Y1[1], yz = Y0[2] + Y1[2]; const d = yx * cx + yy * cy + yz * cz; yx -= d * cx; yy -= d * cy; yz -= d * cz; const q = 1 / (Math.hypot(yx, yy, yz) || 1); yx *= q; yy *= q; yz *= q; const zx = cy * yz - cz * yy, zy = cz * yx - cx * yz, zz = cx * yy - cy * yx, lim = (v) => Math.max(-1.2, Math.min(1.2, v));
  return { p0, p1, Y0, Y1, th: [lim(t0[0] * yx + t0[1] * yy + t0[2] * yz), lim(t1[0] * yx + t1[1] * yy + t1[2] * yz), lim(-(t0[0] * zx + t0[1] * zy + t0[2] * zz)), lim(-(t1[0] * zx + t1[1] * zy + t1[2] * zz))], p: r ? r.p : [0, 0, 0, 0], g: r ? r.g : [0, 0], Lp };
}
export { SLAB_T };
