// Shots, first half: the rule, the convoy, the first night.
import * as THREE from 'three';
import { V3, U, rgb, clamp, lerp, smooth, ease, solidMaterial, plateMaterial, stand, mistMaterial, mist } from './engine.js';
import { river, mists, getMat, getPlate } from './forest.js';
import { Stage, blank, letter, breathe, mix3, say } from './stage.js';
import { Vessel, Actor, POSE, flame } from './cast.js';
import * as F from './figures.js';
import * as G from './ghost.js';
import { WOOD, lantern, kamboja, PETAL, pipe } from './props.js';
import { CUE, at, until } from './script.js';
import { rng } from './plants.js';

const TAU = Math.PI * 2, add = (a, b) => a.map((v, i) => v + b[i]);
export const paddle = (long = 0.9) => { const g = new THREE.Group(), m = WOOD(); g.add(new THREE.Mesh(pipe([[0, long, 0], [0, 0, 0]], 0.017, 6, 8), m)); const b = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 14), m); b.scale.set(0.088, 0.30, 0.013); b.position.y = -0.24; g.add(b); const h = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.12, 8), m); h.rotation.z = Math.PI / 2; h.position.y = long; g.add(h); return g; };
export const farWall = (gl, z = -70, n = 3, s = 1, seed = 1) => { const g = new THREE.Group(), r = rng(seed); for (let i = 0; i < n; i++) g.add(stand(getMat(gl, 'tepi', 1 + (i % 2), { sway: 0.002 }), (i - (n - 1) / 2) * 78 * s + (r() - 0.5) * 16, 0, z + (r() - 0.5) * 6, { s })); return g; };
export const ghostPlate = (() => { const m = new Map(); return (gl, o) => { const k = JSON.stringify(o); if (!m.has(k)) m.set(k, G.paper(gl, G.ghost(o))); return m.get(k); }; })();

/* 1. Water, a lamp, a rule. She is there only in the reflection. */
export function aturan(f) {
  const s = new Stage(f, { fov: 34 }), L = s.add(lantern({ size: 1.3 })), P = s.add(paddle(2.4)), her = ghostPlate(f.gl, { scale: 420, seed: 12, tilt: 0.42, gap: 0.016, cover: 0.85, hair: 1.05 }), hm = blank(her, { only: 2, self: 0 }), H = s.add(stand(hm, -1.12, -0.03, -5.6, { s: 1.12 })); s.add(farWall(f.gl, -58, 3, 0.8)); void H;
  return (T) => { const t = T, u = smooth(CUE.hush - 0.3, CUE.hush + 0.2, T), lv = flame(t) * (1 - 0.35 * u); s.weather({ moon: [-0.5, 0.5, -1], moonR: 0.001, moonB: 0, moonCol: ['#c4dccb', 0.18], hor: ['#46605a', 0.055], top: ['#0b1413', 0.25], airCol: ['#334943', 0.045], glow: ['#a9c2b2', 0.02], air: [0.004, 0.010, 2, 1], fill: ['#a8c4b6', 0.10], stars: 0, cloud: [0.4, 0.1, 0, 0], rip: lerp(0.62, 0.16, smooth(14.4, 16.6, T)), sheen: 1.15, exp: 1.1, fade: smooth(4.7, 6.4, T) * (1 - smooth(18.55, 18.95, T)) });
    const b = breathe(t, 0.02); L.position.set(0.62 + Math.sin(t * 1.3) * 0.02, 1.02 + Math.sin(t * 0.9) * 0.012, -4.1); L.rotation.z = Math.sin(t * 1.9) * 0.09; L.userData.light(lv, 1); s.lamp(0, V3(0.62, 0.80, -4.1), 3.2, 1.2 * lv);
    const dr = []; let on = false; for (const c of CUE.paddle) { const e = T - c, q = clamp(e / 1.7), x = 0.86, z = lerp(-3.1, -1.95, smooth(0.15, 0.8, q)), low = Math.sin(Math.PI * clamp((q - 0.10) / 0.72)); if (e > -0.6 && e < 2.4) { on = true; P.position.set(x + (1 - low) * 0.18, lerp(0.92, 0.03, clamp(low * 1.6)) + (e < 0 ? -e * 0.6 : 0) + (q >= 1 ? (e - 1.7) * 0.9 : 0), z); P.rotation.set(lerp(-0.45, 0.55, q), 0.25, 0.20 + (1 - low) * 0.22); } dr.push([x - 0.06, -2.85, e - 0.32, 1.3], [x - 0.08, -2.1, e - 1.30, 0.8]); } P.visible = on; s.drops(dr.filter((d) => d[2] >= 0 && d[2] < 6).slice(-8));
    hm.uniforms.uSelf.value = 0.85; hm.uniforms.uFade.value = smooth(15.0, 17.0, T); s.look([0.02 + b[0], 0.60 + b[1] * 0.5, 0.35 - smooth(4, 19, T) * 0.35], [-0.04, 0.10 - 0.16 * smooth(13, 18, T), -5.2]); s.draw(t); };
}

/* 2. The title does what it says. */
export function judul(f) {
  const s = new Stage(f, { water: false, sky: false }), B = CUE.titleBeats, S = [2.5, 1, 0.60, 0.36, 0.20, 0.105, 0.052, 0];
  return (T) => { s.weather({ vig: 0.25, bloom: 0.25 }); let i = -1; for (let j = 0; j < B.length; j++) if (T >= B[j]) i = j; const e = i >= 0 ? T - B[i] : 0, k = i < 0 ? 0 : S[i] * (1 + 0.05 * Math.exp(-e * 16)) * (1 - 0.018 * Math.min(1, e)); const jit = Math.exp(-e * 9) * k; f.text.paint(T, 'j' + k.toFixed(4), (x) => { if (k <= 0) return; x.save(); x.translate(960 + Math.sin(e * 90) * 7 * jit, 540); x.scale(k, k); if (i === 0) { say(x, 'SEMAKIN', 0, -10, { size: 330, color: '#fff' }); say(x, 'PELAN', 0, 300, { size: 330, color: '#fff' }); } else { say(x, 'SEMAKIN', 0, -20, { size: 318, space: 6, color: '#fff' }); say(x, 'PELAN', 0, 250, { size: 318, space: 6, color: '#fff' }); } x.restore(); }); s.look([0, 0, 1], [0, 0, 0]); s.draw(T); };
}

/* 3. Fourteen boats. */
export function konvoi(f) {
  const s = new Stage(f, { fov: 38 }), V = []; s.add(river(f.gl, { half: 17, near: 10 }), mists([[-20, 90, 5, 0.30], [-34, 100, 7, 0.42], [-55, 130, 11, 0.55], [-80, 160, 15, 0.7], [-118, 220, 20, 0.85]]));
  for (let i = 0; i < 14; i++) { const v = new Vessel(f.gl, { rows: i < 3 ? 5 : 4, ppm: i < 2 ? 150 : 70, far: i > 1, own: true, seed: i < 2 ? i : i % 2, boy: i < 2, gun: i < 2, umbrella: i === 13 }); v.z0 = -1.5 - i * 6.7 - (i % 3) * 0.7; v.x0 = 3.3 * Math.sin(i * 0.52 + 0.4) + 0.6 * Math.sin(i * 2.3); v.n = i; V.push(s.add(v.group) && v); }
  return (T) => { const t = T - 23.8, k = ease(clamp(t / 9.4)); s.weather({ moon: [-0.085, 0.205, -1], fade: smooth(0, 0.9, t), glow: ['#a9c2b2', 0.30], flow: [0, 0.3] }); s.look(add(mix3([-3.6, 11.5, 16.5], [-0.4, 3.9, 10.5], k), breathe(T, 0.03)), mix3([-0.6, 1.2, -26], [0.2, 4.2, -40], k));
    V.forEach((v) => { const i = v.n, lv = flame(T, i * 2.7); v.group.position.set(v.x0 + Math.sin(T * 0.16 + i) * 0.3, 0, v.z0 - t * 0.62); v.group.rotation.y = -0.09 * Math.cos(i * 0.52 + 0.4) + 0.02 * Math.sin(T * 0.3 + i); v.update(T, s.cam, { phase: T * 0.40 + i * 0.13, level: lv }); const l = v.lampAt(), o = v.lights; o.uLampPos.value[0].set(l.x, l.y, l.z, 3.2); o.uLampCol.value[0].copy(rgb('#ff9f45', 1.35 * lv)); });
    f.text.paint(T, 'k' + smooth(1.0, 1.9, t).toFixed(2) + smooth(3.4, 4.1, t).toFixed(2), (x) => say(x, 'Sungai Kapuas, 1771', 960, 262, { size: 74, space: 3, a: smooth(1.0, 1.9, t) * (1 - smooth(3.4, 4.1, t)) })); s.draw(T); };
}

export const under = (f, s, o = {}) => { const g = s.add(river(f.gl, { half: 15, near: 60, far: -70, end: false, inland: 2, step: 6.4, ...o })); return g; };
/* 4. The leader, seen from behind, under a yellow umbrella. */
export function syarif(f) {
  const s = new Stage(f, { fov: 32 }), v = new Vessel(f.gl, { ppm: 210, umbrella: true, boy: false, gun: true, seed: 2 }), man = new Actor(f.gl, 'leader', () => F.still({ hat: 0, who: [0, 1, 0, 0], lean: 0.02, bow: 0.02, tone: 1, checks: 0, seed: 8, paddle: null, handL: [0.12, 0.2, 0.34], handR: [-0.12, 0.2, 0.34] }), { x: 0, y: 0.30, z: 0.72, ppm: 230, tint: V3(1.25, 1.22, 1.1) }); s.add(river(f.gl, { half: 15, near: 0, far: -120 }), mists([[-9, 60, 4, 0.35], [-22, 80, 6, 0.5], [-48, 120, 10, 0.6], [-90, 180, 16, 0.8]])); s.add(v.group); v.root.add(man.group); v.rowers.splice(2, 1).forEach((r) => v.root.remove(r.group));
  return (T) => { const t = T - 33.6, lv = flame(T, 4); s.weather({ moon: [0.16, 0.235, -1], moonR: 0.038, moonCol: ['#c4dccb', 2.6], flow: [0, 1.1] }); s.look(add([-3.7 + t * 0.10, 1.85, 9.2 - t * 0.22], breathe(T, 0.02)), [0.35, 1.32, -4]); v.update(T, s.cam, { phase: T * 0.42, level: lv }); man.update(s.cam); s.lamp(0, v.lampAt(), 3.0, 1.15 * lv); s.draw(T); };
}
/* 5. Us, seven of us. */
export function kami(f) {
  const s = new Stage(f, { fov: 36 }), v = new Vessel(f.gl, { ppm: 230 }), R = under(f, s, { sides: [-1], seed: 9, near: 40, far: -50 }), W = new THREE.Group(); for (let i = -2; i < 3; i++) W.add(stand(getMat(f.gl, 'tepi', 1 + (i & 1), { sway: 0.002 }), -52, 0, i * 62, { s: 0.9 })); R.add(W); s.add(mists([[-1, 60, 2.4, 0.30, 1, -9]]), v.group);
  return (T) => { const t = T - 36.8, lv = flame(T); s.weather({ moon: [-0.9, 0.55, -0.5], moonR: 0.001, moonB: 0, moonCol: ['#c4dccb', 1.9], hor: ['#46605a', 0.20], air: [0.008, 0.016, 2.6, 1], flow: [0, 1.3], fill: ['#a8c4b6', 0.22] }); R.position.z = -4 + t * 1.25; s.look(add([7.7, 1.62, lerp(2.6, -1.0, smooth(-0.5, 4.8, t))], breathe(T, 0.02)), [0, 0.92, lerp(1.6, -0.5, smooth(-0.5, 4.8, t))]); v.update(T, s.cam, { phase: T * 0.42, level: lv }); s.lamp(0, v.lampAt(), 3.2, 1.25 * lv); s.draw(T); };
}
/* 6. The boy and the gun. */
export function bocah(f) {
  const s = new Stage(f, { fov: 30 }), v = new Vessel(f.gl, { ppm: 430 }), R = under(f, s, { sides: [-1], seed: 21, near: 30, far: -46 }); s.add(farWall(f.gl, -60, 3, 1), mists([[-14, 70, 4, 0.4, 1, -8], [-40, 120, 9, 0.6]]), v.group); v.boy.pose = POSE.boy({ handR: [-0.10, 0.44, 0.50], handL: [0.14, 0.18, 0.38], bow: -0.02, lean: 0.20, look: -0.5 }); v.boy.name = 'boy2';
  return (T) => { const t = T - 41, lv = flame(T); s.weather({ moon: [-0.7, 0.6, -0.55], moonR: 0.001, moonB: 0, moonCol: ['#c4dccb', 1.35], hor: ['#46605a', 0.16], air: [0.008, 0.014, 2.6, 1], flow: [0, 1.3], fill: ['#a8c4b6', 0.16] }); R.position.z = -4 + t * 1.25; s.look(add([2.35 - t * 0.05, 1.66, -6.05 + t * 0.12], breathe(T, 0.012)), [-0.1, 1.02, -2.75]); v.update(T, s.cam, { phase: T * 0.42, level: lv }); s.lamp(0, v.lampAt(), 3.2, 1.35 * lv).lamp(1, V3(0.9, 1.9, -5.4), 1.3, 0.42, '#ffb871'); s.draw(T); };
}
/* 7. The old man who keeps the rule. */
export function paklong(f) {
  const s = new Stage(f, { fov: 32 }), v = new Vessel(f.gl, { ppm: 760, lampX: -0.46 }), R = under(f, s, { sides: [-1, 1], seed: 33, near: 60, far: 2, half: 13 }); v.boy.group.visible = v.gun.visible = false; s.add(mists([[14, 60, 4, 0.4], [30, 90, 8, 0.6]]), farWall(f.gl, 70, 3, 1, 4), v.group); v.long.pose = (k) => POSE.helm({ look: [0, 0.22, 0.42][k], bow: 0.02 })(0); v.long.steps = 3; v.long.name = 'helm3';
  return (T) => { const t = T - 44.4, lv = flame(T, 2); s.weather({ moon: [0.5, 0.6, 0.55], moonR: 0.001, moonB: 0, moonCol: ['#c4dccb', 0.9], hor: ['#46605a', 0.12], air: [0.010, 0.016, 2.6, 1], flow: [0, 1.3], fill: ['#a8c4b6', 0.10] }); R.position.z = -6 + t * 1.25; s.look(add([1.16 - t * 0.05, 1.20 - t * 0.02, 1.42 + t * 0.10], breathe(T, 0.010)), [-0.06, 0.98, 3.45]); v.update(T, s.cam, { phase: T * 0.42, level: lv, swing: 0.7 }); v.long.update(s.cam, t < 1.5 ? 0 : t < 1.75 ? 0.34 : 0.67); s.lamp(0, v.lampAt(), 1.7, 1.0 * lv).lamp(1, V3(0.5, 0.55, 2.4), 0.8, 0.30 * lv); s.draw(T); };
}

// Letters that stand in the forest, one pair for every breath of the laugh. [text, bearing, distance, foot, height, when]
export const hiGroup = (f, rows, { font = 'FellSC', px = 460, eye = [-5, 4] } = {}) => rows.map(([txt, deg, dist, y, h, on], n) => { const g = new THREE.Group(), th = deg * Math.PI / 180, P = [...txt].map((ch, i) => letter(f.gl, ch, { px, font, seed: n * 3 + i })), W = P.reduce((a, p) => a + p.w * h * 0.94, 0); let cx = -W / 2; g.userData.m = P.map((p) => { const m = blank(p, { self: 1.05 }); g.add(stand(m, cx + (p.w * h) / 2, 0, 0, { s: h })); cx += p.w * h * 0.94; return m; }); g.position.set(eye[0] + Math.cos(th) * dist, y, eye[1] + Math.sin(th) * dist); g.rotation.y = Math.atan2(-Math.cos(th), -Math.sin(th)); g.userData.on = on; return g; });
export const ring = (HI, T, off0, off1, base = 0.72) => HI.forEach((g, i) => { const q = T - g.userData.on, k = q < 0 ? 0 : (1 - smooth(off0, off1, T)) * (base + (1 - base) * Math.exp(-q * 3)); g.visible = k > 0.01; g.userData.m.forEach((m) => { m.uniforms.uSelf.value = 1.1 * Math.min(1, k * 1.15); m.uniforms.uFade.value = Math.min(1, k * 1.6); }); g.scale.setScalar(1 + 0.08 * Math.exp(-Math.max(q, 0) * 9) + 0.008 * Math.sin(T * 38 + i)); });
const birds = (n = 46, seed = 3) => { const r = rng(seed), pos = [], id = []; for (let i = 0; i < n; i++) { const q = [r(), r(), r()]; for (const [a, b] of [[-1, 0], [0, 0.2], [0, -0.2], [1, 0], [0, 0.2], [0, -0.2]]) { pos.push(a, b, 0); id.push(q[0], q[1], q[2], i); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('q', new THREE.Float32BufferAttribute(id, 4)); const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: 2, uniforms: { t: { value: 0 }, from: { value: V3() }, dir: { value: V3(-1, 0.5, 0) }, col: { value: V3(0.004, 0.008, 0.007) } }, vertexShader: 'attribute vec4 q; uniform float t; uniform vec3 from, dir; void main(){ float a = max(t - q.y * .7, 0.); vec3 c = from + vec3((q.x - .5) * 13., q.y * 5., (q.z - .5) * 9.) + (dir + vec3(q.y - .5, q.z * .7 - .1, q.x - .5) * .8) * a * (4.5 + 3.5 * q.z); float f = sin(t * (17. + 8. * q.x) + q.w); vec3 p = vec3(position.x * .34, position.y * .5 + abs(position.x) * f * .26, 0.); vec4 v = viewMatrix * vec4(c, 1.); v.xyz += p * (t > 0. ? 1. : 0.); gl_Position = projectionMatrix * v; }', fragmentShader: 'uniform vec3 col; void main(){ gl_FragColor = vec4(col, 1.); }' })); m.frustumCulled = false; return m; };

/* 8. The first night: loud, therefore far. */
export function tawa1(f) {
  const s = new Stage(f, { fov: 50 }), v = new Vessel(f.gl, { ppm: 260 }), a = CUE.laugh1, b = CUE.laugh1b, HI = hiGroup(f, [['HI', -58, 47, 1, 21, a], ['HI', -29, 40, 0, 23, a + 0.33], ['HI', 1, 46, 1, 24, a + 0.66], ['HI', 31, 42, 0, 25, b], ['HI', 62, 47, 1, 26, b + 0.33]]), bd = s.add(birds()); under(f, s, { sides: [1], seed: 14, near: 58, far: -44, half: 14, inland: 4 }); s.add(farWall(f.gl, -58, 2, 1), mists([[-6, 50, 3.5, 0.35, 1, 14], [8, 60, 5, 0.45, 1, 22], [16, 60, 5, 0.4, 1, 20]]), v.group, ...HI);
  return (T) => { const t = T - 48.2, e = T - a, lv = flame(T), pan = smooth(a + 0.2, b + 2.2, T), sh = Math.max(0, Math.exp(-Math.max(e, 0) * 1.6) * (e > 0 ? 1 : 0), Math.exp(-Math.max(T - b, 0) * 1.6) * (T > b ? 1 : 0)) * 0.05; s.weather({ moon: [0.75, 0.42, -0.62], moonR: 0.034, moonCol: ['#c4dccb', 1.7], hor: ['#46605a', 0.26], air: [0.0075, 0.012, 3, 1], fill: ['#a8c4b6', 0.30], fillDir: [-0.8, 0.45, 0.2], flow: [0, 0.8 * (1 - smooth(a, a + 1, T))] });
    s.look(add([-5.1, 2.05, 4.2], breathe(T, 0.025)).map((q, i) => q + sh * Math.sin(T * (71 + i * 13))), mix3([9.5, 5.6, -8.6], [9.5, 6.2, 13.5], pan)); v.update(T, s.cam, { phase: Math.min(T, a + 0.5) * 0.42, level: lv }); s.lamp(0, v.lampAt(), 3.2, 1.25 * lv);
    ring(HI, T, 56.0, 57.3); bd.material.uniforms.t.value = e - 0.1; bd.material.uniforms.from.value.set(19, 7, 3); bd.material.uniforms.dir.value.set(-0.75, 0.42, 0.1); s.draw(T); };
}
/* 9. Everybody stops. */
export function beku(f) {
  const s = new Stage(f, { fov: 34 }), v = new Vessel(f.gl, { ppm: 420, lampX: -0.46 }), still = v.rowers.map((r, i) => { const ph = Math.floor((((CUE.freeze * 0.42 + r.off) % 1) + 1) % 1 * 10) / 10, a = new Actor(f.gl, 'listen' + i, () => F.stroke(ph, r.side, { seed: i, bow: -0.04, look: [0.75, -0.55, 0.6, -0.8, 0.5][i], tone: [0.1, 0.9, 0.45, 0.7, 0.2][i], checks: [1, 0.3, 0.8, 0, 0.6][i], hatTilt: -0.10 }), { x: r.group.position.x, y: 0.19, z: r.group.position.z, ppm: 420, tint: r.tint }); v.root.add(a.group); return a; }); under(f, s, { sides: [-1, 1], seed: 40, near: 66, far: 0, half: 14, inland: 2 }); s.add(farWall(f.gl, 74, 3, 1, 7), mists([[12, 60, 4, 0.45], [30, 90, 8, 0.6], [52, 120, 12, 0.7]]), v.group); v.boy.group.visible = v.gun.visible = false;
  return (T) => { const t = T - 57.6, z = CUE.freeze, lv = flame(T, 1), up = T > z + 0.75; s.weather({ moon: [0.62, 0.55, 0.6], moonR: 0.001, moonB: 0, moonCol: ['#c4dccb', 1.25], hor: ['#46605a', 0.20], air: [0.010, 0.014, 3, 1], fill: ['#a8c4b6', 0.55], fillDir: [0.5, 0.25, -0.8], flow: [0, 0.3 * (1 - smooth(z, z + 2, T))], rip: lerp(0.5, 0.22, smooth(z, z + 2.5, T)) });
    s.look(add([1.72, 1.52, -3.95 + t * 0.07], breathe(T, 0.012)), [-0.12, 0.74, 0.6]); v.update(T, s.cam, { phase: Math.min(T, z) * 0.42, level: lv, swing: 0.8 }); v.rowers.forEach((r, i) => { const on = !(up && T > z + 0.75 + i * 0.13); r.group.visible = on; still[i].group.visible = !on; if (!on) still[i].update(s.cam); }); s.lamp(0, v.lampAt(), 3.2, 1.25 * lv).lamp(1, V3(0.9, 1.3, -2.9), 1.6, 0.50, '#ffb871'); const d = []; v.rowers.forEach((r, i) => { if (i < 4) d.push([r.side * -0.62, r.group.position.z - 0.35, (T - z - 0.3 - i * 0.21) % 1.7, 0.5]); }); s.drops(d); s.draw(T); };
}
/* 10. Only one of them smiles. */
export const BUSTRECT = [-0.34, -0.42, 0.68, 0.70];
export function bustSet(f, list, ppm = 2700) { return list.map((o) => F.press(f.gl, 'bust', F.bust(o), { rect: BUSTRECT, ppm, unit: 10, rel: 0.5, pitch: 0.02 })); }
export function senyum(f) {
  const s = new Stage(f, { fov: 15 }), S = [0, 0.2, 0.45, 0.75, 1], P = bustSet(f, S.map((k) => ({ yaw: 0.30, pitch: 0.03, smile: k, eyes: 0.92 - 0.22 * k, gaze: [-0.12 - 0.1 * k, 0.02] }))), M = P.map((p) => s.add(stand(plateMaterial(p, { sway: 0, relief: 0.5, wrap: 0.10 }), 0, 0, 0))); under(f, s, { sides: [-1, 1], seed: 51, near: -8, far: -60, half: 9, inland: 2 }); s.add(farWall(f.gl, -72, 3, 1, 9), mists([[-16, 60, 4, 0.5], [-34, 90, 8, 0.6]])); s.root.children.slice(M.length).forEach((g) => { g.position.y = -1.5; }); s.water.position.y = -1.5;
  return (T) => { const t = T - 61.2, q = clamp((T - CUE.smile) / 0.75), i = Math.min(4, Math.floor(q * 5)), lv = flame(T, 3) * (0.92 + 0.08 * Math.sin(T * 31)); M.forEach((m, j) => { m.userData.off = j !== i; }); s.weather({ moon: [0.62, 0.55, -0.62], moonR: 0.001, moonB: 0, moonCol: ['#c4dccb', 0.85], hor: ['#46605a', 0.15], air: [0.012, 0.012, 3, 1], fill: ['#a8c4b6', 0.04], sheen: 0.6 }); const b = breathe(T, 0.004); s.look([0.05 + b[0], 0.0 + b[1], 1.78 - 0.36 * ease(clamp(t / 7))], [0.0, -0.028, 0]); s.lamp(0, V3(-0.20 + 0.03 * Math.sin(T * 2.1), -0.40, 0.52), 0.40, 0.95 * lv).lamp(1, V3(0.45, 0.35, 0.5), 0.5, 0.05 * lv); s.draw(T); };
}
void U; void solidMaterial; void mistMaterial; void mist; void getPlate; void kamboja; void PETAL; void at; void until; void TAU;
