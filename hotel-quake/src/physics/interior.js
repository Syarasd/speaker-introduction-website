// Loose furniture of the 15th-floor room and its corridor, simulated in the moving frame of that floor.
// The floor's computed acceleration and tilt act on every object as a changing gravity.
import { FURNITURE, ROOM, ROOM_ITEMS } from './furniture.js';
import { makePose, panelPose } from './pose.js';
import { G0, PANELS_PER_FLOOR } from './building.js';

export class Interior {
  constructor(R, sim) {
    this.R = R;
    const W = (this.world = new R.World({ x: 0, y: -G0, z: 0 }));
    W.timestep = 0.008; W.integrationParameters.numSolverIterations = 6;
    const wall = (x, y, z, hx, hy, hz) => W.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(0.5));
    const { w, d, h, bathD, bathW, corridor: c } = ROOM, t = 0.1;
    wall(w / 2, -0.5, 5, 14, 0.5, 7); wall(w / 2, h + 0.5, 5, 14, 0.5, 7);              // floor, ceiling
    wall(-t, h / 2, d / 2, t, h, d / 2); wall(w + t, h / 2, d / 2, t, h, d / 2);          // party walls
    wall(w / 2, h / 2, -0.12, w / 2, h, t);                                              // window wall
    wall(bathW / 2, h / 2, d - bathD / 2, bathW / 2, h, bathD / 2);                      // bathroom block
    wall(bathW / 2 - 7, h / 2, d - 0.05, bathW / 2 + 7, h, 0.05); wall(w + 6, h / 2, d - 0.05, 6.0, h, 0.05); wall(w - 0.4, h / 2, d - 0.05, 0.4, h, 0.05); // corridor wall with door opening
    wall(w / 2, h / 2, d + c + 0.1, 14, h, 0.1); wall(-9, h / 2, d + c / 2, 0.1, h, c / 2 + 0.1); wall(w + 9, h / 2, d + c / 2, 0.1, h, c / 2 + 0.1);
    this.items = ROOM_ITEMS.map((it) => {
      const f = FURNITURE[it.type], [a, b, c] = f.size, yaw = it.yaw || 0;
      const rb = W.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(it.x, (it.y || 0) + b / 2 + 0.002, it.z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }).setAngularDamping(0.25).setLinearDamping(0.03));
      const I = (p, q) => (f.mass * (p * p + q * q)) / 12;
      W.createCollider(R.ColliderDesc.cuboid(a / 2, b / 2, c / 2).setFriction(f.mu).setRestitution(0.1).setMassProperties(f.mass, { x: 0, y: f.com * b, z: 0 }, { x: I(b, c), y: I(a, c), z: I(a, b) }, { x: 0, y: 0, z: 0, w: 1 }), rb);
      return { rb, type: it.type };
    });
    this.P = new Float32Array(this.items.length * 7);
    this.pose = makePose(); this.panel = (ROOM.level - 1) * PANELS_PER_FLOOR + ROOM.panel;
    this.a = [0, 0, 0]; this.lastV = null; this.alive = true; this.loud = 0;
    this.pend = [0, 0]; this.pv = [0, 0];
    this.write();
  }
  step(sim) {
    if (!this.alive) return;
    if (sim.panelState[this.panel] === 2) { this.alive = false; sim.emit('roomlost', 0, 0, 0); return; }
    const P = panelPose(sim.frame.X, ...sim.panelN[this.panel], this.pose), m = sim.panelMotion(P, sim.panelN[this.panel]), g = sim.motion.a;
    if (this.lastV) for (let k = 0; k < 3; k++) { const a = (m.v[k] - this.lastV[k]) / 0.008 + g[k]; this.a[k] += 0.55 * (Math.max(-120, Math.min(120, a)) - this.a[k]); }
    this.lastV = m.v;
    // gravity felt on the floor, in floor coordinates
    const f = [-this.a[0], -G0 - this.a[1], -this.a[2]], dot = (e) => f[0] * e[0] + f[1] * e[1] + f[2] * e[2];
    const G = { x: dot(P.ex), y: dot(P.ey), z: dot(P.ez) }, side = Math.hypot(G.x, G.z);
    if (side > 0.4 || Math.abs(G.y + G0) > 1) for (const i of this.items) if (i.rb.isSleeping()) i.rb.wakeUp();
    // hanging lamp: pendulum of 1 m, small-angle form with the floor's own acceleration
    for (let n = 0; n < 2; n++) for (let k = 0; k < 2; k++) { const g2 = k ? G.z : G.x; this.pv[k] += 0.004 * (g2 * Math.cos(this.pend[k]) + Math.min(0, G.y) * Math.sin(this.pend[k]) - 0.12 * this.pv[k]); this.pend[k] = Math.max(-1.5, Math.min(1.5, this.pend[k] + 0.004 * this.pv[k])); }
    this.world.gravity = G; this.world.step();
    for (const i of this.items) { const v = i.rb.linvel(), s = Math.hypot(v.x, v.y, v.z); if (i.s > 1.1 && s < i.s * 0.45 && sim.time - this.loud > 0.07) { this.loud = sim.time; sim.emit('thud', P.p[0], P.p[1], P.p[2], 0.5 * FURNITURE[i.type].mass * i.s * i.s, { room: true, type: i.type }); } i.s = s; }
    this.write();
  }
  write() { this.items.forEach(({ rb }, i) => { const t = rb.translation(), q = rb.rotation(), o = i * 7, P = this.P; P[o] = t.x; P[o + 1] = t.y; P[o + 2] = t.z; P[o + 3] = q.x; P[o + 4] = q.y; P[o + 5] = q.z; P[o + 6] = q.w; }); }
  dispose() { this.world.free(); this.items = []; }
}
