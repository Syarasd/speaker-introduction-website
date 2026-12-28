// Where each structural part is, computed from the solver's node positions and rotations.
// The renderer and the physics handover use the same functions, so a part that turns into a
// rigid body starts in exactly the place where it was last drawn.
import { BEAM_D, SLAB_T, NX, PER_FLOOR, NCOL, BEAMS_PER_FLOOR, NZ, STORIES, colSize, nodeId } from './model.js';

/** Rotates (x, y, z) by quaternion q[o..o+3] = (w, x, y, z), adds to out. */
export function rotAdd(q, o, x, y, z, out) {
  const w = q[o], a = q[o + 1], b = q[o + 2], c = q[o + 3];
  const tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  out[0] += x + w * tx + b * tz - c * ty;
  out[1] += y + w * ty + c * tx - a * tz;
  out[2] += z + w * tz + a * ty - b * tx;
}
/** Quaternion (x, y, z, w) from orthonormal columns ex, ey, ez. */
export function quatFromBasis(ex, ey, ez, out) {
  const m00 = ex[0], m10 = ex[1], m20 = ex[2], m01 = ey[0], m11 = ey[1], m21 = ey[2], m02 = ez[0], m12 = ez[1], m22 = ez[2];
  const t = m00 + m11 + m22;
  let x, y, z, w;
  if (t > 0) { const s = 0.5 / Math.sqrt(t + 1); w = 0.25 / s; x = (m21 - m12) * s; y = (m02 - m20) * s; z = (m10 - m01) * s; }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s; }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s; }
  out[0] = x; out[1] = y; out[2] = z; out[3] = w;
}
const cross = (a, b, o) => { const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0]; o[0] = x; o[1] = y; o[2] = z; };
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; a[0] /= l; a[1] /= l; a[2] /= l; return l; };

export const makePose = () => ({ p: [0, 0, 0], ex: [1, 0, 0], ey: [0, 1, 0], ez: [0, 0, 1], q: [0, 0, 0, 1], len: 0, p1: [0, 0, 0], p2: [0, 0, 0] });

/** Column between two node ids: from the slab top at node a to the beam soffit under node b. Long axis = ey. */
export function columnPose(X, Q, a, b, out) {
  const { p1, p2, ex, ey, ez, p } = out;
  p1[0] = X[a * 3]; p1[1] = X[a * 3 + 1]; p1[2] = X[a * 3 + 2];
  p2[0] = X[b * 3]; p2[1] = X[b * 3 + 1]; p2[2] = X[b * 3 + 2];
  rotAdd(Q, b * 4, 0, -BEAM_D, 0, p2);
  ey[0] = p2[0] - p1[0]; ey[1] = p2[1] - p1[1]; ey[2] = p2[2] - p1[2];
  out.len = norm(ey);
  ex[0] = ex[1] = ex[2] = 0; rotAdd(Q, a * 4, 1, 0, 0, ex); rotAdd(Q, b * 4, 1, 0, 0, ex);
  cross(ex, ey, ez); norm(ez); cross(ey, ez, ex);
  for (let k = 0; k < 3; k++) p[k] = (p1[k] + p2[k]) / 2;
  quatFromBasis(ex, ey, ez, out.q);
  return out;
}
/** Beam web below the slab, from column face to column face. Long axis = ex (local z runs across). */
export function beamPose(X, Q, a, b, alongZ, half, out) {
  const { p1, p2, ex, ey, ez, p } = out, y = -(BEAM_D + SLAB_T) / 2;
  p1[0] = X[a * 3]; p1[1] = X[a * 3 + 1]; p1[2] = X[a * 3 + 2];
  p2[0] = X[b * 3]; p2[1] = X[b * 3 + 1]; p2[2] = X[b * 3 + 2];
  if (alongZ) { rotAdd(Q, a * 4, 0, y, half, p1); rotAdd(Q, b * 4, 0, y, -half, p2); }
  else { rotAdd(Q, a * 4, half, y, 0, p1); rotAdd(Q, b * 4, -half, y, 0, p2); }
  ex[0] = p2[0] - p1[0]; ex[1] = p2[1] - p1[1]; ex[2] = p2[2] - p1[2];
  out.len = norm(ex);
  ey[0] = ey[1] = ey[2] = 0; rotAdd(Q, a * 4, 0, 1, 0, ey); rotAdd(Q, b * 4, 0, 1, 0, ey);
  cross(ex, ey, ez); norm(ez); cross(ez, ex, ey);
  for (let k = 0; k < 3; k++) p[k] = (p1[k] + p2[k]) / 2;
  quatFromBasis(ex, ey, ez, out.q);
  return out;
}
/** Slab panel through its four corner nodes; p is the middle of the slab thickness. */
export function panelPose(X, a, b, c, d, out) {
  const { ex, ey, ez, p } = out;
  for (let k = 0; k < 3; k++) {
    const A = X[a * 3 + k], B = X[b * 3 + k], C = X[c * 3 + k], D = X[d * 3 + k];
    p[k] = (A + B + C + D) / 4; ex[k] = B + D - A - C; ez[k] = C + D - A - B;
  }
  out.len = norm(ex) / 2; cross(ez, ex, ey); norm(ey); cross(ex, ey, ez);
  for (let k = 0; k < 3; k++) p[k] -= ey[k] * SLAB_T / 2;
  quatFromBasis(ex, ey, ez, out.q);
  return out;
}

// ---- element id helpers ----
export const elemStory = (e) => (e < NCOL ? Math.floor(e / PER_FLOOR) : Math.floor((e - NCOL) / BEAMS_PER_FLOOR) + 1); // column: story index; beam: level
export const isXBeam = (e) => e >= NCOL && (e - NCOL) % BEAMS_PER_FLOOR < NZ * (NX - 1);
export const beamHalf = (e) => colSize(Math.min(elemStory(e), STORIES - 1)) / 2;
export const panelNodes = (p) => { const per = (NX - 1) * (NZ - 1), l = Math.floor(p / per) + 1, r = p % per, iz = Math.floor(r / (NX - 1)), ix = r % (NX - 1);
  return [nodeId(l, ix, iz), nodeId(l, ix + 1, iz), nodeId(l, ix, iz + 1), nodeId(l, ix + 1, iz + 1)]; };
