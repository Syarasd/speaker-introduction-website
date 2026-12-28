// Turns the solver's numbers for one member or joint into what the drawing needs.
import { DETAIL, NCF, NTIE } from '../physics/rebar.js';
import { EF } from '../physics/model.js';

/** e: member number; y: height of the lower joint above the floor. */
export function memberState(b, e, y) {
  const f = b.frame, D = b.DD[e], detailed = e === 0 || b.what === 'joint', el = (n) => f.E[e * f.ES + EF[n]], [i, j, a, bb] = f.EN.subarray(e * 6, e * 6 + 4), R = f.R, X = f.X, col = e === 0, sec = col ? b.sec : b.beamSec, bars = col ? b.bars : b.beamBars;
  // where the drawn member starts: at the face of the joint block
  const face = col ? b.h / 2 : b.b / 2, oi = col ? face : e % 2 ? 0 : face, oj = col ? face : e % 2 ? face : 0, ax = (n, k, s) => { const g = turn(b, n, col); return [R[n * 9 + k * 3], R[n * 9 + k * 3 + 1], R[n * 9 + k * 3 + 2]].map((v, q, t) => (q === 0 ? t[0] - g * t[1] : q === 1 ? t[1] + g * t[0] : t[2])).map((v) => v * s); };
  const ti = ax(i, a, 1), tj = ax(j, a, 1), sink = col ? [b.joint(0).sink, b.joint(1).sink] : [0, 0], p0 = [0, 1, 2].map((k) => X[i * 3 + k] + ti[k] * (oi - sink[0])), p1 = [0, 1, 2].map((k) => X[j * 3 + k] - tj[k] * (oj - sink[1])); p0[1] += y; p1[1] += y;
  const out = { pose: { p0, p1, Y0: ax(i, bb, 1), Y1: ax(j, bb, 1), th: [el('th0'), el('th1'), el('th2'), el('th3')], p: [el('pz1'), el('pz2'), el('py1'), el('py2')], g: [el('gz'), el('gy')], Lp: sec.Lp }, loss: [], strain: [], bars: [], ties: [], ck: null, Lb: sec.Lb, Lp: sec.Lp, esu: sec.esu, openLen: 0 };
  if (col) { out.sink = sink; out.block = b.h; const L = b.H - b.h; if (b.modern) { out.inJoint = []; for (let s = 0; s < 2; s++) { const k = jointState(b, s, y).k, n = Math.round(b.h / b.props.tieSpacing); for (let q = 0; q < n; q++) { const r = (q + 0.5) * b.props.tieSpacing; out.inJoint.push([s ? L + r : -r, Math.max(0, Math.min(1, (k - 0.75) * 4))]); } } } }
  for (let s = 0; s < 2; s++) {
    const l = new Float32Array(36), st = [0, 0, 0, 0], q = [];
    if (detailed) {
      const o = DETAIL.end(s), c = o + DETAIL.cells; for (let k = 0; k < 36; k++) { const r = Math.floor(k / 6), t = k % 6, edge = r === 0 || r === 5 || t === 0 || t === 5, big = D[c + k * 2], dm = D[c + k * 2 + 1]; l[k] = edge ? (dm >= 1 ? 1 + Math.min(1.6, (big - sec.esp) / (3 * sec.esp)) : 0) : dm >= 1 ? 1.3 : Math.max(0, (dm - 0.45) / 0.55); }
      for (let k = 0; k < bars.length; k++) { const p = o + DETAIL.bars + k * 9, z = bars[k], B = { ep: D[p], sig: D[p + 1], emax: D[p + 2], bow: D[p + 3], flag: D[p + 6], open: 0 }; if (B.flag & 4) { const g1 = s ? -1 : 1, E = (D[o + 2] + g1 * z.y * D[o] - g1 * z.z * D[o + 1]) / sec.Lp; B.open = Math.max(0, (E + B.bow) * sec.Lp * 0.8); } q.push(B); const hh = col ? b.b : b.h, w = col ? b.b : b.bw; if (z.y < -0.3 * hh) st[0] = Math.max(st[0], B.emax); if (z.y > 0.3 * hh) st[1] = Math.max(st[1], B.emax); if (z.z < -0.3 * w) st[2] = Math.max(st[2], B.emax); if (z.z > 0.3 * w) st[3] = Math.max(st[3], B.emax); }
    } else for (let k = 0; k < bars.length; k++) q.push({ flag: 0, bow: 0, emax: 0, open: 0 });
    out.loss.push(l); out.strain.push(st); out.bars.push(q);
  }
  const t = DETAIL.end(2), nt = Math.max(1, Math.floor(el('L0') / (col ? b.props.tieSpacing : Math.max(0.15, b.props.tieSpacing * 0.8)))); out.ties = detailed ? Array.from(D.subarray(t, t + Math.min(NTIE, nt))) : new Array(Math.min(NTIE, nt)).fill(0);
  if (detailed) { const c = t + NTIE + 1, n = D[c]; if (n > 0.5) { const slip = D[c + 4], drop = D[c + 5], az = D[c + 1], tan = D[c + 2], open = out.ties.reduce((s, v) => s + v, 0) / out.ties.length, rub = D[c + 8], split = rub > 0.004 || drop > 0.004; out.openLen = b.props.tieSpacing * (1 + 2.4 * out.ties.filter((v) => v > 0.4).length * 0.5); out.ck = { at: D[c + 3], tan, ny: -Math.cos(az), nz: Math.sin(az), slip, drop, w: Math.max(0.0006, D[c + 6]), split, crush: (drop * 1.1) / Math.sqrt(1 + tan * tan) + (split ? Math.min(0.012, rub * 0.1) : 0), spall: split ? Math.min(0.62, 0.01 + 0.9 * rub + 0.9 * drop + 0.3 * open) : 0, second: D[c + 7] }; } }
  return out;
}
/** Twist of the joint block as seen by the beams. */
const turn = (b, n, col) => (col ? 0 : n < 2 ? b.joint(n).g : 0);
export function jointState(b, n, y) {
  const f = b.frame, R = f.R, X = f.X, q = b.joint(n), g = q.g, up = [R[n * 9 + 3], R[n * 9 + 4], R[n * 9 + 5]], s0 = [R[n * 9], R[n * 9 + 1], R[n * 9 + 2]], side = [s0[0] - g * s0[1], s0[1] + g * s0[0], s0[2]], worked = Math.max(q.twist, 0.12 * q.dm);
  return { o: [X[n * 3], X[n * 3 + 1] + y, X[n * 3 + 2]], up, side, k: Math.min(1, Math.max(0, worked - 0.0015) / (b.modern ? 0.052 : 0.036)), top: n === 0 ? q.sink : 0, bottom: n === 1 ? q.sink : 0, width: Math.min(3, worked * 260) };
}
