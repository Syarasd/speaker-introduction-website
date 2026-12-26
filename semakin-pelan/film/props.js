// The solid half of the world: boats, lamps, guns, flowers, houses. Metres; a boat points along -z.
import * as THREE from 'three';
import { V3, clamp, lerp, rgb, solidMaterial, glowMaterial, glow } from './engine.js';
import { rng } from './plants.js';

const TAU = Math.PI * 2, D = Math.PI / 180;
export const geo = (pos, uv, idx, col) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g; };
// A surface over a grid: f(u, v) -> [x, y, z]
export function surf(f, nu, nv, su = 1, sv = 1) { const p = [], t = [], x = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { p.push(...f(i / nu, j / nv)); t.push((i / nu) * su, (j / nv) * sv); if (i < nu && j < nv) { const a = j * (nu + 1) + i; x.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1); } } return geo(p, t, x); }
export const pipe = (pts, r, seg = 40, rad = 8) => { const c = new THREE.CatmullRomCurve3(pts.map((p) => V3(...p))); if (typeof r === 'number') return new THREE.TubeGeometry(c, seg, r, rad); const fr = c.computeFrenetFrames(seg); return surf((u, v) => { const i = Math.round(v * seg), p = c.getPoint(v), a = u * TAU, k = r(v), n = fr.normals[i], b = fr.binormals[i]; return [p.x + (n.x * Math.cos(a) + b.x * Math.sin(a)) * k, p.y + (n.y * Math.cos(a) + b.y * Math.sin(a)) * k, p.z + (n.z * Math.cos(a) + b.z * Math.sin(a)) * k]; }, rad, seg, 1, c.getLength()); };
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };
export const lathe = (pr, seg = 28) => new THREE.LatheGeometry(pr.map(([r, y]) => new THREE.Vector2(r, y)), seg);

/* ---------- the boat ---------- */
export const WOOD = () => solidMaterial({ col: V3(0.50, 0.50, 0.48), dir: V3(0.12, 1, 0.10), dir2: V3(0.2, 0.1, 1), line: 34, grain: 0.75, rim: 1.1 });
const HULL = () => solidMaterial({ col: V3(0.42, 0.42, 0.40), uvLine: 1, line: 21, grain: 0.7, seam: 7, rim: 1.2 });
// z runs from -L/2 (bow) to L/2 (stern). Half breadth, the line of the rail and the line of the keel.
export function shape({ L = 9.4, B = 0.62, H = 0.42 } = {}) {
  const half = (t) => B * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t * 2 - 1.02), 2.7)), 0.62), rail = (t) => H + 0.62 * Math.pow(Math.max(0, 1 - t / 0.30), 2.1) + 0.50 * Math.pow(Math.max(0, (t - 0.74) / 0.26), 2.1), keel = (t) => -0.17 + 0.62 * Math.pow(Math.max(0, 1 - t / 0.17), 1.9) + 0.52 * Math.pow(Math.max(0, (t - 0.86) / 0.14), 1.9);
  return { L, B, H, half, rail, keel, at: (t) => (t - 0.5) * L };
}
const cache = new Map(), once = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
export const hullMats = () => ({ hull: HULL(), wood: WOOD() });
// far: a boat too distant for its ribs to matter
export function boat({ L = 9.4, B = 0.62, H = 0.42, seats = 7, mats, far = false } = {}) {
  const g = new THREE.Group(), s = shape({ L, B, H }), hm = mats?.hull || HULL(), wm = mats?.wood || WOOD(), id = [L, B, H, far].join(); g.userData.shape = s; g.userData.mats = { hull: hm, wood: wm };
  const skin = (inset) => surf((u, v) => { const t = u, a = (v * 2 - 1), q = Math.abs(a), w = Math.max(0.012, s.half(t) - inset), y0 = s.keel(t) + inset, y1 = s.rail(t); const x = Math.pow(Math.sin(q * Math.PI / 2), 0.62) * w, y = y0 + (y1 - y0) * Math.pow(1 - Math.cos(q * Math.PI / 2), 0.86); return [Math.sign(a) * x, y, s.at(t)]; }, far ? 30 : 96, far ? 12 : 28, L * 0.5, 2);
  g.add(mesh(once('a' + id, () => skin(0)), hm), mesh(once('b' + id, () => skin(0.028)), hm));
  for (const q of [-1, 1]) { const p = []; for (let i = 0; i <= 26; i++) { const t = lerp(0.006, 0.994, i / 26); p.push([q * (s.half(t) + 0.004), s.rail(t) + 0.004, s.at(t)]); } g.add(mesh(once('r' + q + id, () => pipe(p, 0.026, far ? 30 : 90, far ? 4 : 6)), wm)); }
  g.add(mesh(pipe([[0, s.rail(0) - 0.55, s.at(0) + 0.10], [0, s.rail(0) - 0.1, s.at(0) - 0.02], [0, s.rail(0) + 0.20, s.at(0) - 0.07], [0, s.rail(0) + 0.40, s.at(0) + 0.02]], (v) => 0.050 * (1 - v * 0.45), 18, 8), wm), mesh(pipe([[0, s.rail(1) - 0.5, s.at(1) - 0.10], [0, s.rail(1) - 0.1, s.at(1) + 0.02], [0, s.rail(1) + 0.24, s.at(1) + 0.07]], (v) => 0.046 * (1 - v * 0.4), 14, 8), wm));
  if (!far) for (let i = 0; i < 17; i++) { const t = lerp(0.12, 0.88, i / 16), p = []; for (let j = 0; j <= 12; j++) { const a = (j / 12) * 2 - 1, q = Math.abs(a), w = s.half(t) - 0.046; p.push([Math.sign(a) * Math.pow(Math.sin(q * Math.PI / 2), 0.62) * w, s.keel(t) + 0.048 + (s.rail(t) - s.keel(t) - 0.07) * Math.pow(1 - Math.cos(q * Math.PI / 2), 0.86), s.at(t)]); } g.add(mesh(once('f' + i + id, () => pipe(p, 0.014, 24, 5)), wm)); }
  for (let i = 0; i < seats; i++) { const z = seat(i, L), t = z / L + 0.5; g.add(mesh(new THREE.BoxGeometry(Math.max(0.2, s.half(t) * 2 - 0.05), 0.035, 0.25), wm, 0, 0.20, z)); }
  g.add(mesh(new THREE.BoxGeometry(0.62, 0.03, 1.0), wm, 0, s.rail(0.15) - 0.13, s.at(0.145))); return g;
}
// Where people sit: the five paddlers, 0 at the bow end.
export const seat = (i, L = 9.4) => -L * 0.195 + i * L * 0.088;

/* ---------- a lamp on a bent pole ---------- */
export function lantern({ size = 1 } = {}) {
  const g = new THREE.Group(), m = solidMaterial({ col: V3(0.30, 0.28, 0.24), line: 60, grain: 0.3, gloss: 0.5 }), k = size, core = new THREE.Mesh(new THREE.CylinderGeometry(0.050 * k, 0.055 * k, 0.135 * k, 10), new THREE.ShaderMaterial({ uniforms: { uC: { value: V3(1, 0.7, 0.35) } }, vertexShader: 'varying vec3 n; varying vec2 u; void main(){ u = uv; n = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'precision highp float; varying vec3 n; varying vec2 u; uniform vec3 uC; void main(){ float f = pow(max(normalize(n).z, 0.), 1.4); gl_FragColor = vec4(uC * (.35 + f * 1.6) * (1.25 - abs(u.y - .38) * 1.1), 1.); }' }));
  core.position.y = -0.17 * k; g.add(core); const cap = lathe([[0, 0.055], [0.018, 0.05], [0.028, 0.02], [0.078, -0.012], [0.085, -0.022], [0, -0.022]].map(([a, b]) => [a * k, b * k]), 12), base = lathe([[0, 0], [0.074, 0], [0.074, 0.018], [0.05, 0.03], [0, 0.03]].map(([a, b]) => [a * k, b * k]), 12); g.add(mesh(cap, m, 0, -0.075 * k, 0), mesh(base, m, 0, -0.27 * k, 0));
  for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.4; g.add(mesh(new THREE.CylinderGeometry(0.0045 * k, 0.0045 * k, 0.17 * k, 5), m, Math.cos(a) * 0.066 * k, -0.165 * k, Math.sin(a) * 0.066 * k)); } g.add(mesh(new THREE.TorusGeometry(0.03 * k, 0.004 * k, 5, 14), m, 0, 0.0, 0));
  const gm = glowMaterial(), gl = glow(gm); gl.position.y = -0.17 * k; g.add(gl); g.userData = { core: core.material.uniforms.uC.value, glow: gm.uniforms, k };
  // light(level): brightness of flame and halo together
  g.userData.light = (v, halo = 1) => { core.material.uniforms.uC.value.copy(rgb('#ffb45a', 2.6 * v)); gm.uniforms.uC.value.copy(rgb('#ff9a3c', 1)); gm.uniforms.uK.value.set(0.05, 1.05 * k * halo, 0.95 * v, 0); }; return g;
}
export const pole = (h = 1.75, out = 0.42) => mesh(pipe([[0, 0, 0], [0, h * 0.5, 0.01], [0, h * 0.86, -out * 0.12], [0, h, -out * 0.55], [0, h * 0.985, -out]], (v) => 0.020 * (1 - v * 0.55), 40, 6), WOOD());

/* ---------- lela: a bronze swivel gun ---------- */
export const BRONZE = () => solidMaterial({ col: V3(0.62, 0.55, 0.40), dir: V3(0, 0.25, 1), dir2: V3(0.4, 1, 0), line: 62, grain: 0.55, gloss: 1.1, rim: 1.4 });
export function lela() { // muzzle toward -z, swivel at the origin
  const g = new THREE.Group(), m = BRONZE(), w = WOOD(), pr = [[0, -0.62], [0.034, -0.62], [0.040, -0.60], [0.034, -0.575], [0.052, -0.56], [0.082, -0.52], [0.086, -0.50], [0.080, -0.48], [0.080, -0.36], [0.090, -0.35], [0.090, -0.325], [0.077, -0.315], [0.072, -0.06], [0.082, -0.05], [0.082, -0.022], [0.070, -0.01], [0.060, 0.42], [0.070, 0.43], [0.070, 0.45], [0.057, 0.46], [0.053, 0.72], [0.062, 0.76], [0.080, 0.80], [0.084, 0.83], [0.076, 0.855], [0.040, 0.858], [0.036, 0.80], [0.034, 0.5], [0, 0.5]], gun = new THREE.Group(), b = mesh(lathe(pr, 32), m); b.rotation.x = -Math.PI / 2; gun.add(b);
  const tail = mesh(lathe([[0, 0], [0.026, 0], [0.020, 0.06], [0.022, 0.22], [0.034, 0.30], [0.020, 0.34], [0, 0.35]], 12), w); tail.rotation.x = Math.PI / 2; tail.position.z = 0.60; gun.add(tail); const vent = mesh(new THREE.TorusGeometry(0.012, 0.0045, 6, 14), m, 0, 0.082, 0.42); vent.rotation.x = Math.PI / 2; gun.add(vent, mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.02, 14), m, 0, 0.077, 0.42)); const trun = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.26, 10), m); trun.rotation.z = Math.PI / 2; gun.add(trun);
  for (const z of [-0.60, -0.36, 0.20]) for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; if (z === 0.20) gun.add(mesh(new THREE.SphereGeometry(0.0095, 6, 5), m, Math.cos(a) * 0.078, Math.sin(a) * 0.078, z)); }
  g.add(gun, mesh(pipe([[-0.13, 0, 0], [-0.13, -0.09, 0], [-0.06, -0.17, 0], [0, -0.19, 0], [0.06, -0.17, 0], [0.13, -0.09, 0], [0.13, 0, 0]], 0.014, 34, 7), m), mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.32, 9), m, 0, -0.34, 0), mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.26, 10), w, 0, -0.56, 0)); g.userData.gun = gun; return g;
}

/* ---------- frangipani ---------- */
export function kamboja() {
  const p = [], uv = [], ix = [], col = [], nu = 10, nv = 12; for (let k = 0; k < 5; k++) { const a0 = (k / 5) * TAU, o = p.length / 3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const t = j / nv, s = (i / nu) * 2 - 1, w = 0.40 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72) * 0.985 + 0.02), 0.72), tw = 0.42 * t, x = s * w + 0.10 * t, y = 0.10 + t * 0.95, z = 0.10 + 0.34 * t * t - 0.10 * s * s + s * 0.17 * (1 - t * 0.3) + 0.10 * Math.pow(Math.max(0, -s), 3), c = Math.cos(a0 + tw * 0.25), q = Math.sin(a0 + tw * 0.25); p.push((x * c - y * q) * 0.5, z * 0.5, (x * q + y * c) * 0.5); uv.push(s * 0.5 + 0.5, t); const yl = Math.exp(-Math.pow(t * 2.7, 2)); col.push(1, lerp(1, 0.78, yl), lerp(0.98, 0.16, yl)); if (i < nu && j < nv) { const a = o + j * (nu + 1) + i; ix.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1); } } }
  return geo(p, uv, ix, col);
}
export const PETAL = () => solidMaterial({ col: V3(1, 1, 1), vertexColors: true, uvLine: 1, line: 9, grain: 0.12, rim: 0.4 });

/* ---------- the leader's umbrella ---------- */
export function payung() { const g = new THREE.Group(), m = solidMaterial({ col: rgb('#ffab1a', 1.15), uvLine: 1, line: 26, grain: 0.15, rim: 1 }), n = 16, c = surf((u, v) => { const a = u * TAU, f = 1 - 0.035 * Math.pow(Math.abs(Math.sin(a * n / 2)), 0.6) * 0, r = v * 0.95 * f; return [Math.cos(a) * r, 0.40 * (1 - Math.pow(v, 1.35)) - 0.02 * Math.cos(a * n) * v, Math.sin(a) * r]; }, 96, 10, 1, 1); g.add(mesh(c, m)); g.add(mesh(surf((u, v) => { const a = u * TAU; return [Math.cos(a) * 0.95, -0.12 * v * (0.75 + 0.25 * Math.abs(Math.cos(a * n / 2))), Math.sin(a) * 0.95]; }, 128, 2), m)); g.add(mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.4, 8), WOOD(), 0, -0.8, 0), mesh(lathe([[0, 0.14], [0.012, 0.12], [0.03, 0.07], [0.014, 0.03], [0.035, 0], [0, 0]], 10), BRONZE(), 0, 0.40, 0)); return g; }
void clamp; void rng; void D;
