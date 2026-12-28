// Natural periods from the assembled stiffness and mass matrices (independent of the time stepping).
// Member stiffness: Timoshenko beam-columns with rigid end offsets, plus the geometric stiffness of
// the gravity load they carry. Banded Cholesky + subspace iteration.
import { EF, TF, PER_FLOOR, NCOL } from './model.js';

export function assemble(frame) {
  const { nn, ne, nt } = frame;
  const free = nn - PER_FLOOR, N = free * 6, BW = 2 * PER_FLOOR * 6; // couples adjacent levels only
  const K = new Float64Array(N * BW);                              // lower band: K[i*BW + (i-j)]
  const M = new Float64Array(N);
  const dof = (n) => (n - PER_FLOOR) * 6;
  const add = (i, j, v) => { if (i < 0 || j < 0) return; if (j > i) return; K[i * BW + (i - j)] += v; };
  for (let n = PER_FLOOR; n < nn; n++) for (let k = 0; k < 6; k++) M[dof(n) + k] = k < 3 ? frame.mass[n] : frame.inertia[n];
  const X = frame.X;
  // Each deformation measure q = B u gives K += k B B^T.
  const rank = (ids, B, C, k) => { // K += k (B C^T + C B^T)/2 ; B === C for plain stiffness
    for (let a = 0; a < ids.length; a++) for (let b = 0; b < ids.length; b++) {
      const v = 0.5 * k * (B[a] * C[b] + C[a] * B[b]);
      if (v) add(ids[a], ids[b], v);
    }
  };
  for (let e = 0; e < ne; e++) {
    if (frame.dead(e)) continue;
    const i = frame.EN[e * 6], j = frame.EN[e * 6 + 1], a = frame.EN[e * 6 + 2], b = frame.EN[e * 6 + 3];
    const g = (n) => frame.el(e, n);
    const L = g('L0'), oi = g('oi'), oj = g('oj');
    const ex = [0, 0, 0], ey = [0, 0, 0]; ex[a] = 1; ey[b] = 1;
    const ez = [ex[1] * ey[2] - ex[2] * ey[1], ex[2] * ey[0] - ex[0] * ey[2], ex[0] * ey[1] - ex[1] * ey[0]];
    const ids = []; for (const n of [i, j]) for (let k = 0; k < 6; k++) ids.push(n < PER_FLOOR ? -1 : dof(n) + k);
    const zero = () => new Float64Array(12);
    // displacement of the flexible ends along a unit vector s: u_end = u + theta x (offset * ex)
    const endDisp = (s) => {
      const B = zero();
      const c = [ex[1] * s[2] - ex[2] * s[1], ex[2] * s[0] - ex[0] * s[2], ex[0] * s[1] - ex[1] * s[0]]; // (theta x ex).s = theta.(ex x s)
      for (let k = 0; k < 3; k++) { B[k] = -s[k]; B[6 + k] = s[k]; B[3 + k] = -oi * c[k]; B[9 + k] = -oj * c[k]; }
      return B;
    };
    const ax = endDisp(ex); rank(ids, ax, ax, g('kA'));
    const tw = zero(); for (let k = 0; k < 3; k++) { tw[3 + k] = -ex[k]; tw[9 + k] = ex[k]; } rank(ids, tw, tw, g('kT'));
    const vy = endDisp(ey), vz = endDisp(ez);
    const planes = [[ez, vy, -1, 'z'], [ey, vz, 1, 'y']];
    for (const [axis, v, sgn, key] of planes) {
      const t1 = zero(), t2 = zero();
      for (let k = 0; k < 12; k++) { t1[k] = (sgn * v[k]) / L; t2[k] = (sgn * v[k]) / L; }
      for (let k = 0; k < 3; k++) { t1[3 + k] += axis[k]; t2[9 + k] += axis[k]; }
      rank(ids, t1, t1, g('k' + key + '11')); rank(ids, t2, t2, g('k' + key + '22')); rank(ids, t1, t2, 2 * g('k' + key + '12'));
    }
    // geometric stiffness of the axial force (string term over the whole member length)
    const P = g('N'), Lt = L + oi + oj;
    for (const s of [ey, ez]) { const B = zero(); for (let k = 0; k < 3; k++) { B[k] = -s[k]; B[6 + k] = s[k]; } rank(ids, B, B, P / Lt); }
  }
  for (let t = 0; t < nt; t++) {
    if (frame.TN[t * 4 + 3]) continue;
    const i = frame.TN[t * 4], j = frame.TN[t * 4 + 1], type = frame.TN[t * 4 + 2];
    const dx = [0, 1, 2].map((k) => X[j * 3 + k] - X[i * 3 + k]), l = Math.hypot(...dx);
    const ids = [], B = new Float64Array(6);
    for (let k = 0; k < 3; k++) { B[k] = -dx[k] / l; B[3 + k] = dx[k] / l; }
    for (const n of [i, j]) for (let k = 0; k < 3; k++) ids.push(n < PER_FLOOR ? -1 : dof(n) + k);
    // Of a pair of partition struts only the compressed one works at any moment.
    rank(ids, B, B, frame.tr(t, 'k') * (type === 1 ? 0.5 : 1));
  }
  return { K, M, N, BW };
}

function cholesky({ K, N, BW }) {
  const L = Float64Array.from(K);
  for (let i = 0; i < N; i++) {
    const oi = i * BW, lo = Math.max(0, i - BW + 1);
    for (let j = lo; j <= i; j++) {
      const oj = j * BW, l2 = Math.max(lo, j - BW + 1);
      let s = L[oi + i - j];
      // sum over k of L[i][k] L[j][k]; both rows are stored backwards from the diagonal
      for (let k = l2, a = oi + i - l2, b = oj + j - l2; k < j; k++, a--, b--) s -= L[a] * L[b];
      if (i === j) { if (s <= 0) return null; L[oi] = Math.sqrt(s); } else L[oi + i - j] = s / L[oj];
    }
  }
  return L;
}
function solve(L, N, BW, b) {
  for (let i = 0; i < N; i++) { let s = b[i]; for (let k = Math.max(0, i - BW + 1); k < i; k++) s -= L[i * BW + i - k] * b[k]; b[i] = s / L[i * BW]; }
  for (let i = N - 1; i >= 0; i--) { const v = b[i] / L[i * BW]; b[i] = v; for (let k = Math.max(0, i - BW + 1); k < i; k++) b[k] -= L[i * BW + i - k] * v; }
}
const mulK = ({ K, N, BW }, x, y) => {
  y.fill(0);
  for (let i = 0; i < N; i++) for (let d = 0; d < BW && d <= i; d++) { const v = K[i * BW + d]; if (!v) continue; const j = i - d; y[i] += v * x[j]; if (d) y[j] += v * x[i]; }
};

/** Lowest `count` modes: [{ period, omega, shape, mx, mz }] with effective mass ratios in x and z. */
export function modes(frame, count = 6) {
  const A = assemble(frame), { M, N, BW } = A;
  const L = cholesky(A);
  if (!L) return { modes: [], omegaMax: maxFrequency(A) };
  const found = [];
  let total = 0; for (let i = 0; i < N; i += 6) total += M[i];
  for (let m = 0; m < count; m++) {
    let v = new Float64Array(N);
    for (let i = 0; i < N; i += 6) { const h = Math.floor(i / 6 / PER_FLOOR) + 1, c = (i / 6) % 8 - 3.5; v[i] = (m % 3 === 0 ? 1 : 0.02) * Math.sin(h * (0.1 + 0.05 * m)); v[i + 2] = (m % 3 === 1 ? 1 : 0.02) * Math.sin(h * (0.1 + 0.05 * m)) + (m % 3 === 2 ? c * h * 0.01 : 0); }
    let w2 = 0;
    for (let it = 0; it < 60; it++) {
      for (const f of found) { let s = 0; for (let i = 0; i < N; i++) s += M[i] * f.shape[i] * v[i]; for (let i = 0; i < N; i++) v[i] -= s * f.shape[i]; }
      const y = new Float64Array(N); for (let i = 0; i < N; i++) y[i] = M[i] * v[i];
      let vy = 0; const old = v; solve(L, N, BW, y);
      let yy = 0; for (let i = 0; i < N; i++) { yy += M[i] * y[i] * y[i]; vy += M[i] * y[i] * old[i]; }
      const n2 = vy / yy, s = 1 / Math.sqrt(yy); for (let i = 0; i < N; i++) y[i] *= s;
      v = y; if (it > 4 && Math.abs(n2 / w2 - 1) < 1e-8) { w2 = n2; break; } w2 = n2;
    }
    let lx = 0, lz = 0; for (let i = 0; i < N; i += 6) { lx += M[i] * v[i]; lz += M[i] * v[i + 2]; }
    found.push({ omega: Math.sqrt(w2), period: (2 * Math.PI) / Math.sqrt(w2), shape: v, mx: (lx * lx) / total, mz: (lz * lz) / total });
  }
  found.sort((a, b) => b.period - a.period);
  return { modes: found, omegaMax: maxFrequency(A) };
}
/** Highest frequency in the mesh (power iteration): sets the largest stable time step. */
export function maxFrequency(A) {
  const { M, N } = A;
  const v = new Float64Array(N), y = new Float64Array(N);
  for (let i = 0; i < N; i++) v[i] = Math.sin(i * 12.9898) ;
  let l = 0;
  for (let it = 0; it < 60; it++) {
    let n = 0; for (let i = 0; i < N; i++) n += v[i] * v[i]; n = 1 / Math.sqrt(n);
    for (let i = 0; i < N; i++) v[i] *= n / Math.sqrt(M[i]);
    mulK(A, v, y);
    l = 0; for (let i = 0; i < N; i++) { y[i] /= Math.sqrt(M[i]); l += y[i] * v[i] * Math.sqrt(M[i]); v[i] = y[i]; }
  }
  return Math.sqrt(l);
}
export const isColumn = (e) => e < NCOL;
export { EF, TF };
