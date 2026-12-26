// Planting: where each plate stands along the river.
import * as THREE from 'three';
import { plate, rng } from './plants.js';
import { plateMaterial, stand, mistMaterial, mist, V3 } from './engine.js';

const plates = new Map();
export const getPlate = (gl, name, seed, scale = 1) => { const k = name + seed + '@' + scale; if (!plates.has(k)) plates.set(k, plate(gl, name, seed, scale)); return plates.get(k); };
const mats = new Map();
export const getMat = (gl, name, seed, o = {}) => { const k = name + seed + JSON.stringify(o); if (!mats.has(k)) mats.set(k, plateMaterial(getPlate(gl, name, seed, o.scale || 1), o)); return mats.get(k); };

// A straight reach of river running away along -z, both banks planted, closed far off by a wall of trees.
export function river(gl, { half = 16, near = 14, far = -150, seed = 5, sides = [-1, 1], step = 5.6, end = true, big = 1, inland = 3 } = {}) {
  const g = new THREE.Group(), r = rng(seed), R = (a, b) => a + (b - a) * r(), pick = (l) => l[Math.floor(r() * l.length)];
  const put = (n, s, x, z, o = {}, m = {}) => g.add(stand(getMat(gl, n, s, m), x, 0, z, { flip: r() < 0.5 ? -1 : 1, ...o }));
  for (const side of sides) {
    for (let z = near; z > far; z -= step * R(0.7, 1.25)) { const k = r(), x = side * (half + R(0, 2.6)); if (k < 0.62) put('bakau', pick([1, 2, 3]), x, z, { s: R(0.8, 1.15) }); else put('nipah', pick([1, 2]), x, z, { s: R(0.75, 1.1) }); }
    for (let z = near + 2; z > far; z -= step * R(1.0, 1.7)) put('semak', pick([1, 2]), side * (half + R(0.2, 4)), z, { s: R(0.8, 1.2), shade: 0.9 });
    for (let j = 0; j < inland; j++) for (let z = near - j * 3; z > far; z -= step * R(1.7, 3.0)) { const x = side * (half + 5 + j * 6 + R(-1.5, 3)), k = r(); if (k < 0.4) put('ara', pick([1, 2]), x, z, { s: R(0.9, 1.3), shade: 0.9 }); else if (k < 0.62 * big) put('raksasa', pick([1, 2]), x, z, { s: R(0.8, 1.1), shade: 0.9 }); else put('bakau', pick([1, 2, 3]), x, z, { s: R(1.1, 1.5), shade: 0.75 }); }
  }
  if (end) for (const [z, n, s] of [[far - 6, 3, 1.05], [far - 34, 3, 1.5]]) for (let i = 0; i < n; i++) put('tepi', 1 + (i % 2), (i - (n - 1) / 2) * 80 * s + R(-9, 9), z + R(-4, 4), { s }, { sway: 0.002 });
  return g;
}
export function mists(rows, o = {}) { const g = new THREE.Group(); rows.forEach(([z, w, h, d, gain = 1, x = 0], i) => g.add(mist(mistMaterial({ density: d, scale: 0.05 + 0.02 * (i % 3), speed: (i % 2 ? -1 : 1) * (0.25 + 0.1 * (i % 4)), gain, seed: i * 7.3, ...o }), x, -0.05, z, w, h))); return g; }
// Things that hide are drawn near first, things that veil far first.
export function sortFar(group, cam) { const f = V3().setFromMatrixColumn(cam.matrixWorld, 2), p = cam.position, a = V3(); group.updateMatrixWorld(true); group.traverse((m) => { if (!m.userData.at || !m.material) return; a.copy(m.userData.at).applyMatrix4(m.matrixWorld); const d = (p.x - a.x) * f.x + (p.z - a.z) * f.z; m.renderOrder = m.material.transparent ? -d : d; m.visible = m.userData.off ? false : d > -(m.material.userData.plate ? 1 : 3); }); }
