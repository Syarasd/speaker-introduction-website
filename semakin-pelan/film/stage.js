// A stage: one scene with its sky, water, lens and weather. Every value is set anew for each frame.
import * as THREE from 'three';
import { Press, U, V3, rgb, makeSky, makeWater, clamp, lerp, smooth, stand, plateMaterial } from './engine.js';
import { sortFar } from './forest.js';
import { paper } from './ghost.js';
import { LINES } from './script.js';

export const NIGHT = { moon: [-0.10, 0.20, -1], moonR: 0.042, moonB: 1, moonCol: ['#c4dccb', 2.2], hor: ['#46605a', 0.34], top: ['#0b1413', 0.55], airCol: ['#334943', 0.13], glow: ['#a9c2b2', 0.26], glowDir: null, air: [0.0055, 0.012, 3, 1], amb: ['#5b7d72', 0.06], fill: ['#a8c4b6', 0.34], fillDir: [-0.55, 0.45, 0.7], stars: 0.3, cloud: [0.5, 0.6, 0, 0], skyLines: 1, haze: 0, rip: 0.5, sheen: 1, deep: ['#0a1413', 0.35], flow: [0, 0.12], wLines: 1, day: 0, lineK: 1, flashDir: [0, 0.1, 1], flash: ['#ffffff', 0], exp: 1, vig: 0.85, sat: 1, bloom: 0.5, grain: 1, lift: [0.004, 0.007, 0.0065], gain: [1, 1, 1], fade: 1, fadeC: [0, 0, 0] };

export class Stage {
  constructor(f, { fov = 38, water = true, sky = true, mirror = 0.5 } = {}) { this.f = f; this.mirror = mirror; this.sc = new THREE.Scene(); this.root = new THREE.Group(); this.sky = makeSky(); this.water = makeWater(); this.sky.visible = sky; this.water.visible = water; this.sc.add(this.sky, this.water, this.root); this.cam = new THREE.PerspectiveCamera(fov, f.w / f.h, 0.04, 900); this.set = {}; }
  add(...o) { this.root.add(...o); return o[0]; }
  weather(...o) {
    const w = Object.assign({}, NIGHT, ...o), c = (u, [h, k]) => u.value.copy(rgb(h, k)), S = this.sky.material.uniforms, A = this.water.material.uniforms, P = this.f.press.fin.m.uniforms, m = V3(...w.moon).normalize(); this.w = w;
    U.uMoonDir.value.copy(m); U.uGlowDir.value.copy(w.glowDir ? V3(...w.glowDir).normalize() : m); c(U.uMoonCol, w.moonCol); S.uMoon.value.set(m.x, m.y, m.z, w.moonR); S.uMoonB.value = w.moonB; c(S.uHor, w.hor); c(S.uTop, w.top); S.uStars.value = w.stars; S.uCloud.value.set(...w.cloud); S.uSkyLines.value = w.skyLines; S.uHaze.value = w.haze;
    c(U.uAirCol, w.airCol); c(U.uGlowCol, w.glow); U.uAir.value.set(...w.air); c(U.uAmb, w.amb); c(U.uFillCol, w.fill); U.uFillDir.value.set(...w.fillDir).normalize(); A.uRip.value = w.rip; A.uSheen.value = w.sheen; c(A.uDeep, w.deep); A.uFlow.value.set(...w.flow); A.uWLines.value = w.wLines; A.uDrops.value.forEach((d) => d.set(0, 0, -1, 0));
    U.uDay.value = w.day; A.uDay.value = w.waterDay ?? w.day; this.water.userData.below = w.below ? (u) => { const V = [u.uAirCol, u.uGlowCol, u.uMoonCol, u.uFillCol, u.uAmb].map((q) => [q.value, q.value.clone()]), d = u.uDay.value, b = w.below; u.uDay.value = b.day; u.uAirCol.value.lerp(rgb(b.air[0], b.air[1]), 1 - b.day); for (const q of [u.uGlowCol, u.uMoonCol, u.uFillCol, u.uAmb]) q.value.multiplyScalar(lerp(b.dim, 1, b.day)); return () => { u.uDay.value = d; V.forEach(([a, c]) => a.copy(c)); }; } : null; U.uLineK.value = w.lineK; U.uFlashDir.value.set(...w.flashDir).normalize(); c(U.uFlashCol, w.flash); U.uLampPos.value.forEach((l) => l.set(0, 0, 0, 0)); U.uLampCol.value.forEach((l) => l.set(0, 0, 0));
    P.uExp.value = w.exp; P.uVig.value = w.vig; P.uSat.value = w.sat; P.uBloom.value = w.bloom; P.uGrain.value = w.grain; P.uLift.value.set(...w.lift); P.uGainC.value.set(...w.gain); P.uFadeK.value = w.fade; P.uFadeC.value.set(...w.fadeC); return this;
  }
  lamp(i, p, reach, k = 1, hex = '#ff9f45') { U.uLampPos.value[i].set(p.x, p.y, p.z, reach); U.uLampCol.value[i].copy(rgb(hex, k)); return this; }
  drops(list) { const D = this.water.material.uniforms.uDrops.value; list.slice(0, 8).forEach(([x, z, age, s], i) => D[i].set(x, z, age, age < 0 ? 0 : s)); return this; }
  look(p, q, { roll = 0, fov } = {}) { const c = this.cam; if (fov) c.fov = fov; c.position.set(...p); c.up.set(0, 1, 0); c.lookAt(...q); if (roll) c.rotateZ(roll); c.updateMatrixWorld(true); return this; }
  draw(t) { U.uTime.value = t; sortFar(this.root, this.cam); this.f.press.mirror(this.mirror); this.f.press.draw(this.sc, this.root, this.cam, { sky: this.sky.visible ? this.sky : null, water: this.water, text: this.f.text.tex }); }
}
export const mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
// A slow, slightly unsteady hand on the camera.
export const breathe = (t, k = 1, s = 0) => [(Math.sin(t * 0.61 + s) * 0.6 + Math.sin(t * 1.13 + s * 2.1) * 0.4) * k, (Math.sin(t * 0.47 + s + 1) * 0.6 + Math.sin(t * 0.97 + s) * 0.4) * k, Math.sin(t * 0.38 + s) * k * 0.5];

/* ---------- lettering ---------- */
export async function fonts() { const F = [['Fell', 'fell'], ['FellSC', 'fell-sc'], ['Caslon', 'caslon'], ['CaslonI', 'caslon-italic'], ['Amiri', 'amiri']]; await Promise.all(F.map(async ([n, u]) => { const f = new FontFace(n, `url(${new URL(`../fonts/${u}.woff2`, import.meta.url)})`); await f.load(); document.fonts.add(f); })); }

export class Text {
  constructor(w, h) { this.c = document.createElement('canvas'); this.c.width = w; this.c.height = h; this.k = h / 1080; this.x = this.c.getContext('2d'); this.tex = new THREE.CanvasTexture(this.c); this.tex.premultiplyAlpha = true; this.tex.generateMipmaps = false; this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.sig = null; }
  // draw: (ctx) => void in a space of 1920 × 1080. sig: redraw only when this changes.
  // day: 1 is dark ink on pale paper, 0 is pale ink on the night.
  paint(T, sig, draw) {
    const L = LINES.find((l) => T >= l.at - 0.12 && T < l.at + (l.to - l.from) + 0.42); let words = '', a = 0, day = 0; if (L) { const d = L.to - L.from, e = T - L.at; words = L.split ? L.split[e < L.cut - 0.05 ? 0 : 1] : L.text; day = L.ink ? (L.night ? 1 - smooth(L.night[0], L.night[1], T) : 1) : 0; a = smooth(-0.12, 0.10, e) * (1 - smooth(d + 0.12, d + 0.42, e)); if (L.split) a *= 1 - Math.exp(-(((e - L.cut + 0.05) / 0.07) ** 2)); }
    if (L?.id === '1771') a = 0; const s = [sig, words, a.toFixed(2), day.toFixed(2)].join('|'); if (s === this.sig) return; this.sig = s; const x = this.x; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, this.c.width, this.c.height); x.scale(this.k, this.k); draw?.(x);
    if (a > 0.005) { x.save(); x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.font = `${L.soft ? 44 : 48}px CaslonI`; x.letterSpacing = L.soft ? '1.5px' : '0.4px'; const lines = wrap(x, words, 1500); lines.forEach((l, i) => { const y = 976 - (lines.length - 1 - i) * 64; const w = a * day, n = a - w;
      if (w > 0.005) { x.shadowColor = `rgba(226,219,202,${w})`; x.fillStyle = `rgba(226,219,202,${w * 0.5})`; for (const q of [26, 18, 12, 12, 8]) { x.shadowBlur = q * this.k; x.fillText(l, 960, y); } x.shadowBlur = 0; x.fillStyle = `rgba(20,24,23,${w})`; x.fillText(l, 960, y); }
      if (n > 0.005) { x.shadowColor = `rgba(0,0,0,${n})`; x.shadowBlur = 22 * this.k; x.fillStyle = `rgba(0,0,0,${n * 0.55})`; for (let j = 0; j < 3; j++) x.fillText(l, 960, y); x.shadowBlur = 5 * this.k; x.fillStyle = L.soft ? `rgba(206,214,205,${n * 0.92})` : `rgba(240,233,216,${n})`; x.fillText(l, 960, y); }
    }); x.restore(); }
    this.tex.needsUpdate = true;
  }
}
const wrap = (x, s, w) => { if (x.measureText(s).width <= w) return [s]; const q = s.split(' '); let best = 0, d = 1e9; for (let i = 1; i < q.length; i++) { const a = x.measureText(q.slice(0, i).join(' ')).width, b = x.measureText(q.slice(i).join(' ')).width; if (Math.abs(a - b) < d) { d = Math.abs(a - b); best = i; } } return [q.slice(0, best).join(' '), q.slice(best).join(' ')]; };
export const say = (x, s, px, py, { size = 60, font = 'FellSC', color = '#efe8d8', align = 'center', a = 1, space = 0, rot = 0 } = {}) => { x.save(); x.translate(px, py); if (rot) x.rotate(rot); x.globalAlpha = a; x.font = `${size}px ${font}`; x.letterSpacing = space + 'px'; x.textAlign = align; x.textBaseline = 'alphabetic'; x.fillStyle = color; x.fillText(s, space / 2, 0); x.restore(); };

// A letter cut from white paper, h metres tall, its foot at y = 0.
const cut = new Map();
export function letter(gl, s, { px = 520, font = 'FellSC', seed = 0 } = {}) { const k = [s, px, font, seed].join(); if (cut.has(k)) return cut.get(k); const c = document.createElement('canvas'), x = c.getContext('2d'); x.font = `${px}px ${font}`; const m = x.measureText(s), up = m.actualBoundingBoxAscent, w = m.actualBoundingBoxRight + m.actualBoundingBoxLeft; c.width = Math.ceil(w * 1.12 + 24); c.height = Math.ceil((up + m.actualBoundingBoxDescent) * 1.06 + 24); x.font = `${px}px ${font}`; x.fillStyle = '#fff'; x.translate(c.width / 2, c.height - 12 - m.actualBoundingBoxDescent); x.rotate(Math.sin(seed * 7.7) * 0.05); x.fillText(s, m.actualBoundingBoxLeft - w / 2, 0); const h = c.height / up, p = paper(gl, { canvas: c, x: (-c.width / up) / 2, y: -(12 + m.actualBoundingBoxDescent) / up, w: c.width / up, h }, { nx: 16, ny: 16 }); cut.set(k, p); return p; }
// Something white and flat standing in the world.
export const blank = (p, o = {}) => plateMaterial(p, { soft: true, sway: 0, relief: 0, blank: 1, self: 0.9, ...o });
export { stand, clamp, lerp, smooth };
void Press;
