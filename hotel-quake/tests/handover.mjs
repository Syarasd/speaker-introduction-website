// A member that becomes a rigid body must keep its position, orientation, velocity and spin.
import { Simulation, initPhysics } from '../src/physics/sim.js';
import { makeRecord } from '../src/physics/ground.js';
import { makePose, beamPose, isXBeam, beamHalf } from '../src/physics/pose.js';
await initPhysics();
const sim = new Simulation({ building: '1970', interior: false }), f = sim.frame;
sim.motion.playRecord(makeRecord({ magnitude: 7.8, distance: 10, soil: 'soft', directionDeg: 90, intensity: 1, seed: 4 }));
let worstP = 0, worstQ = 0, worstV = 0, worstW = 0, n = 0;
const orig = sim.memberBody.bind(sim), P = makePose();
sim.memberBody = (e, a, b) => {
  const id = orig(e, a, b); if (id < 0 || e < 576 || sim.bodies[id].state !== 1) return id;
  beamPose(f.X, f.Q, a, b, !isXBeam(e), beamHalf(e), P);
  const rb = sim.bodies[id].rb, t = rb.translation(), q = rb.rotation(), v = rb.linvel(), w = rb.angvel();
  worstP = Math.max(worstP, Math.hypot(t.x - P.p[0], t.y - P.p[1], t.z - P.p[2]));
  worstQ = Math.max(worstQ, 1 - Math.abs(q.x * P.q[0] + q.y * P.q[1] + q.z * P.q[2] + q.w * P.q[3]));
  // velocity check: rigid motion must reproduce the velocity of both ends as the solver has them
  for (const [node, p] of [[a, P.p1], [b, P.p2]]) { const r = [p[0] - t.x, p[1] - t.y, p[2] - t.z], u = [v.x + w.y * r[2] - w.z * r[1], v.y + w.z * r[0] - w.x * r[2], v.z + w.x * r[1] - w.y * r[0]];
    const s = sim.endVel(node, [p[0] - f.X[node * 3], p[1] - f.X[node * 3 + 1], p[2] - f.X[node * 3 + 2]], [0, 0, 0]);
    // the member may be stretching or shortening; a rigid body cannot, so compare square to its axis
    const d = [0, 1, 2].map((k) => u[k] - s[k]), ax = d[0] * P.ex[0] + d[1] * P.ex[1] + d[2] * P.ex[2]; worstV = Math.max(worstV, Math.hypot(...d.map((c, k) => c - ax * P.ex[k]))); worstW = Math.max(worstW, Math.abs(ax)); }
  n++; return id;
};
sim.run(26, (s) => { s.events.length = 0; return n < 60; });
const ok = n > 20 && worstP < 1e-4 && worstQ < 1e-6 && worstV < 0.02;
console.log(`${ok ? 'PASS' : 'FAIL'}  handover to rigid bodies (${n} members): position error ${worstP.toExponential(1)} m, orientation ${worstQ.toExponential(1)}, end velocity ${worstV.toExponential(1)} m/s`);
process.exit(ok ? 0 : 1);
