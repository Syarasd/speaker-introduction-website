// A member that becomes a rigid body must keep its position, orientation, velocity and spin.
import { Simulation, initPhysics, qRot } from '../src/physics/sim.js'; import { rng } from '../src/physics/rng.js'; import { NCOL, NELEM } from '../src/physics/building.js';
await initPhysics(); const sim = new Simulation({ building: '1970', interior: false }), f = sim.frame, r = rng(5); let worstP = 0, worstV = 0, n = 0;
// the whole frame displaced, turned and moving at random, as in the middle of a collapse
for (let i = 32; i < f.nn; i++) { for (let k = 0; k < 3; k++) { f.X[i * 3 + k] += (r() - 0.5) * 0.6; f.V[i * 3 + k] = (r() - 0.5) * 12; f.W[i * 3 + k] = (r() - 0.5) * 1.5; } const a = (r() - 0.5) * 0.2, b = (r() - 0.5) * 0.2, c = (r() - 0.5) * 0.2, l = Math.hypot(1, a, b, c); f.Q.set([1 / l, a / l, b / l, c / l], i * 4); } f.x.updateRot();
for (let t = 0; t < 80; t++) {
  const e = t % 2 ? Math.floor(r() * NCOL) : NCOL + Math.floor(r() * (NELEM - NCOL)); if (f.dead(e)) continue; const a = f.EN[e * 6], b = f.EN[e * 6 + 1], src = sim.memberSource(e), { p0, p1 } = src.pose, ids = sim.breakMember(e, true); f.kill(e);
  for (const id of ids) { const B = sim.bodies[id]; if (!B || B.state !== 1) continue; const O7 = B.id * 7, O3 = B.id * 3, xyz = (a) => ({ x: a[0], y: a[1], z: a[2] }), c = xyz(sim.BP.subarray(O7)), v = xyz(B.vel), w = xyz(sim.R.W.subarray(O3)), Q = [...sim.BP.subarray(O7 + 3, O7 + 7)], o = [0, 0, 0], ax = p1.map((x, k) => x - p0[k]), L = Math.hypot(...ax), u = ax.map((x) => x / L);
    for (const [node, p, uu] of [[a, p0, 0], [b, p1, src.L]]) {
      // the end of the part, carried by the body, against where the frame had it
      B.root.at(uu, 0, 0, B.part, o); const l = qRot([-B.root.q0[0], -B.root.q0[1], -B.root.q0[2], B.root.q0[3]], o.map((x, k) => x - B.root.p0[k])).map((x, k) => x - B.off[k]), g = qRot(Q, l), at = [c.x + g[0], c.y + g[1], c.z + g[2]]; worstP = Math.max(worstP, Math.hypot(...at.map((x, k) => x - p[k])));
      const s = [p[0] - c.x, p[1] - c.y, p[2] - c.z], vb = [v.x + w.y * s[2] - w.z * s[1], v.y + w.z * s[0] - w.x * s[2], v.z + w.x * s[1] - w.y * s[0]], ve = sim.endVel(node, p.map((x, k) => x - f.X[node * 3 + k]), [0, 0, 0]), d = vb.map((x, k) => x - ve[k]), al = d[0] * u[0] + d[1] * u[1] + d[2] * u[2]; // a rigid piece cannot stretch, so only the part square to its axis counts
      worstV = Math.max(worstV, Math.hypot(...d.map((x, k) => x - al * u[k]))); } n++; }
}
const ok = n > 40 && worstP < 1e-3 && worstV < 0.02; console.log(`${ok ? 'PASS' : 'FAIL'}  handover to rigid bodies (${n} pieces): position error ${worstP.toExponential(1)} m, end velocity ${worstV.toExponential(1)} m/s`); process.exit(ok ? 0 : 1);
