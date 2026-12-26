// Who is in the boats. An actor is a set of plates: one for every pose and for every side he is seen from,
// changed twelve times a second or slower, the way puppets are moved.
import * as THREE from 'three';
import { plateMaterial, stand, V3, clamp, lerp, ownLamps } from './engine.js';
import * as F from './figures.js';
import { boat, seat, shape, lantern, pole, lela, payung, WOOD, pipe } from './props.js';

const D = Math.PI / 180, plates = new Map(), RECT = [-0.95, -0.62, 1.9, 1.85];
export class Actor {
  // pose(k): the k-th pose. steps: how many there are. heading: 0 looks toward -z.
  constructor(gl, name, pose, { x = 0, y = 0, z = 0, ppm = 260, steps = 1, rect = RECT, heading = 0, yawStep = 9, tint = V3(1, 1, 1), s = 1, deep = 1, rel = 1.5, pitchStep = 8 } = {}) { Object.assign(this, { gl, name, pose, ppm, steps, rect, heading, yawStep, tint, s, deep, rel, pitchStep, k: 0 }); this.group = new THREE.Group(); this.group.position.set(x, y, z); this.own = new Map(); }
  plate(k, yb, pb) { const key = [this.name, k, yb, pb, this.ppm, this.rect].join(); if (!plates.has(key)) plates.set(key, F.press(this.gl, 'body', this.pose(k), { rect: this.rect, ppm: this.ppm, yaw: yb * this.yawStep * D, pitch: pb * this.pitchStep * D, rel: this.rel })); return [key, plates.get(key)]; }
  // phase: position in the cycle of poses, 0..1
  update(cam, phase = 0) {
    const c = this.group.getWorldPosition(V3()), dx = cam.position.x - c.x, dz = cam.position.z - c.z, h = this.heading, fx = -(dx * Math.cos(h) - dz * Math.sin(h)), fz = -(dx * Math.sin(h) + dz * Math.cos(h)); const yb = Math.round(Math.atan2(fx, fz) / D / this.yawStep), pb = clamp(Math.round(Math.atan2(cam.position.y - c.y - 0.5, Math.hypot(dx, dz)) / D / this.pitchStep), -1, 4), k = ((Math.floor(phase * this.steps) % this.steps) + this.steps) % this.steps;
    const [key, p] = this.plate(k, yb, pb); if (!this.own.has(key)) { const m = stand(plateMaterial(p, { sway: 0, relief: this.rel, wrap: 0.12, deep: this.deep, tint: this.tint }), 0, 0, 0, { s: this.s, face: 1 }); m.userData.figure = 1; this.own.set(key, m); this.group.add(m); }
    for (const [q, m] of this.own) m.userData.off = q !== key, m.visible = q === key; return this;
  }
}

const LONG = { ...F.PAKLONG };
export const POSE = {
  row: (side, seed) => (k) => F.stroke(k / 10, side, { seed, tone: [0.1, 0.9, 0.45, 0.7, 0.2][seed % 5], checks: [1, 0.3, 0.8, 0, 0.6][seed % 5] }),
  wait: (seed) => (k) => F.still({ side: seed % 2 ? -1 : 1, seed, bow: [0.55, 0.42, 0.62, 0.48, 0.58][seed % 5] + k * 0.02, look: [0.05, -0.12, 0.1, -0.05, 0.12][seed % 5], tone: [0.1, 0.9, 0.45, 0.7, 0.2][seed % 5], checks: [1, 0.3, 0.8, 0, 0.6][seed % 5], hatTilt: 0.06 + 0.03 * (seed % 3) }),
  listen: (seed) => () => F.still({ side: seed % 2 ? -1 : 1, seed, lean: 0.06, bow: 0.02, look: [0.5, -0.4, 0.7, -0.6, 0.3][seed % 5], tone: [0.1, 0.9, 0.45, 0.7, 0.2][seed % 5], checks: [1, 0.3, 0.8, 0, 0.6][seed % 5] }),
  helm: (o = {}) => (k) => F.body({ ...LONG, lean: 0.10, bow: 0.06, side: 0.03, handL: [-0.12, 0.563, 0.395], handR: [-0.216, 0.393, 0.187], paddle: { a: [-0.08, 0.63, 0.47], b: [-0.78, -0.62, -1.05], len: 0.01, wide: 0.02, grip: 0 }, ...o }),
  point: () => () => F.body({ ...LONG, lean: 0.12, bow: 0.02, look: 0, handL: [0.16, 0.16, 0.34], handR: [-0.36, 0.80, 0.40], paddle: null }),
  boy: (o = {}) => () => F.body({ hat: 0, who: [0, 0, 0, 1], bare: 1, size: 0.86, lean: 0.30, bow: 0.10, kneel: true, handL: [0.15, 0.16, 0.40], handR: [-0.15, 0.20, 0.42], checks: 1, seed: 1.7, ...o }),
};

// Our boat, or any other. rows: number of paddlers.
export class Vessel {
  constructor(gl, { rows = 5, ppm = 260, helm = true, boy = true, gun = true, lamp = 1, umbrella = false, seed = 0, tint = 1, mats, far = false, own = false, lampX = 0.44, crew = null, crewSteps = 1, crewYaw = 9 } = {}) {
    this.group = new THREE.Group(); this.root = new THREE.Group(); this.group.add(this.root); this.hull = boat({ mats, far }); this.root.add(this.hull); this.seed = seed; this.rowers = []; const T = (k) => V3(k, k, k).multiplyScalar(tint);
    for (let i = 0; i < rows; i++) { const side = i % 2 ? 1 : -1, a = new Actor(gl, (crew ? crew.name || 'crew' : 'row' + side) + (i + seed) % 5, crew ? crew((i + seed) % 5) : POSE.row(side, (i + seed) % 5), { x: -side * 0.13, y: 0.19, z: seat(i + 1), ppm, steps: crew ? crewSteps : 10, yawStep: crewYaw, tint: T([1, 0.86, 1.06, 0.92, 1][i % 5]) }); a.side = side; a.off = [0, 0.03, -0.02, 0.05, 0.02][i % 5]; this.rowers.push(a); this.root.add(a.group); }
    if (helm) { this.long = new Actor(gl, 'helm', POSE.helm(), { x: 0, y: 0.36, z: 3.45, ppm, tint: T(1) }); this.root.add(this.long.group); }
    if (gun) { this.gun = lela(); this.gun.scale.setScalar(0.86); this.gun.position.set(0, 1.04, -3.86); this.root.add(this.gun); }
    if (boy) { this.boy = new Actor(gl, 'boy', POSE.boy(), { x: 0.02, y: 0.50, z: -2.62, ppm, tint: T(1) }); this.root.add(this.boy.group); }
    if (lamp) { this.pole = pole(1.55, 0.40); this.pole.position.set(lampX, 0.24, 2.55); this.root.add(this.pole); this.lamp = lantern({ size: 1.15 }); this.lamp.position.set(lampX, 0.24 + 1.52, 2.15); this.root.add(this.lamp); }
    if (own) this.lights = ownLamps();
    if (umbrella) { this.pay = payung(); this.pay.position.set(0, 2.05, 0.75); this.root.add(this.pay); }
  }
  // phase of the stroke; swing of the lamp; level of its flame
  update(t, cam, { phase = 0, level = 1, bob = 1, swing = 1, lift = 0 } = {}) {
    const s = this.seed * 1.7; this.root.position.y = (Math.sin(t * 1.1 + s) * 0.018 + Math.sin(t * 0.63 + s * 2) * 0.012) * bob - 0.02 + lift; this.root.rotation.z = (Math.sin(t * 0.83 + s) * 0.018 + Math.sin(t * 1.7 + s) * 0.006) * bob; this.root.rotation.x = Math.sin(t * 0.7 + s + 1) * 0.006 * bob;
    if (this.lamp) { const a = Math.sin(t * 2.1 + s) * 0.13 * swing + Math.sin(t * 3.4 + s) * 0.03 * swing; this.lamp.rotation.set(Math.cos(t * 1.8 + s) * 0.09 * swing, 0, a); this.lamp.userData.light(level); }
    this.group.updateMatrixWorld(true); this.rowers.forEach((r) => r.update(cam, phase + r.off)); this.long?.update(cam); this.boy?.update(cam); if (this.lights) { this.group.traverse((m) => { const u = m.material?.uniforms; if (u && u.uLampPos && !m.userData.lit) { m.userData.lit = 1; u.uLampPos = this.lights.uLampPos; u.uLampCol = this.lights.uLampCol; m.material.needsUpdate = true; } }); } return this;
  }
  lampAt(v = V3()) { return this.lamp.localToWorld(v.set(0, -0.19, 0)); }
}
export const flame = (t, seed = 0) => 0.90 + 0.07 * Math.sin(t * 9.1 + seed) + 0.05 * Math.sin(t * 14.7 + seed * 3) + 0.04 * Math.sin(t * 23.3 + seed * 5);
void lerp; void shape; void WOOD; void pipe;
