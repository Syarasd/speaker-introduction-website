// The forest of the Kapuas, grown by rules and then flattened into relief plates (the 2.5D half of the film).
// A plate is a picture that still remembers its shape: normal, shade, height and the direction of the cuts.
import * as THREE from 'three';
import { NOISE } from './glsl.js';

export const rng = (seed) => { let s = (seed * 2654435761) >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const norm = (d) => { const l = Math.hypot(d.x, d.y, d.z) || 1; d.x /= l; d.y /= l; d.z /= l; return d; };

class Plant {
  constructor(seed) { this.r = rng(seed); this.tubes = []; this.leaves = []; }
  rand(a = 0, b = 1) { return a + (b - a) * this.r(); }
  sign() { return this.r() < 0.5 ? -1 : 1; }
  tube(pts, kind = 0, occ = 1) { if (pts.length > 1) this.tubes.push({ pts, kind, occ, seed: this.r() }); }
  // type: 0 oval leaf, 1 long leaflet, 2 a spray of seven small leaves
  leaf(x, y, z, ang, len, wid, type = 0, occ = 1) { this.leaves.push([x, y, z, ang, len, wid, type, occ, this.r()]); }

  // A curve through three or four points, sampled evenly enough for a tube.
  arc(a, b, c, d, n, r0, r1, kind, occ, bump = 0) {
    const pts = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      pts.push({ x: k[0] * a.x + k[1] * b.x + k[2] * c.x + k[3] * d.x, y: k[0] * a.y + k[1] * b.y + k[2] * c.y + k[3] * d.y, z: k[0] * a.z + k[1] * b.z + k[2] * c.z + k[3] * d.z, r: lerp(r0, r1, t) * (1 + bump * Math.sin(i * 2.1 + r0 * 90)) }); }
    this.tube(pts, kind, occ); return pts;
  }

  grow(o, d, len, r, lvl, c) {
    const n = Math.max(5, Math.ceil(len / c.step)), pts = [], p = { ...o }; d = norm({ ...d }); let side = this.sign();
    for (let i = 0; i <= n; i++) {
      const t = i / n; pts.push({ x: p.x, y: p.y, z: p.z, r: Math.max(0.006, r * (1 - t * c.taper)) });
      if (lvl < c.levels && t > c.from[lvl] && this.r() < c.kids[lvl] / n / (1 - c.from[lvl])) {
        side = -side; const a = this.rand(0.45, 1.15) * side, ca = Math.cos(a), sa = Math.sin(a);
        const e = { x: d.x * ca - d.y * sa, y: d.x * sa + d.y * ca, z: d.z + this.rand(-0.7, 0.7) };
        this.grow(p, e, len * this.rand(0.42, 0.72) * (1 - t * 0.35), r * (1 - t * c.taper) * this.rand(0.5, 0.72), lvl + 1, c);
      }
      if (lvl >= c.leafy && t > 0.25 && this.r() < c.dense) c.cluster(this, p, d, lvl);
      d.x += this.rand(-1, 1) * c.wob; d.y += this.rand(-1, 1) * c.wob + c.up[lvl] / n; d.z += this.rand(-1, 1) * c.wob * 0.7; norm(d);
      const s = len / n; p.x += d.x * s; p.y += d.y * s; p.z += d.z * s;
    }
    this.tube(pts, 0, 1); if (lvl >= c.leafy) c.cluster(this, p, d, lvl, true);
  }
}

const rosette = (len, wid, n) => (p, o, d, lvl, end) => {
  const a0 = Math.atan2(d.y, d.x), k = Math.round(p.rand(n * 0.7, n * 1.2));
  for (let i = 0; i < k; i++) { const a = a0 + p.rand(-1, 1) * (end ? 1.7 : 2.6), l = len * p.rand(0.7, 1.2); p.leaf(o.x + p.rand(-0.05, 0.05), o.y + p.rand(-0.05, 0.05), o.z + p.rand(-0.3, 0.3), a, l, wid * p.rand(0.8, 1.2), 0, p.rand(0.7, 1)); }
};
const spray = (size, n) => (p, o, d) => { const a0 = Math.atan2(d.y, d.x); for (let i = 0; i < n; i++) p.leaf(o.x + p.rand(-1, 1) * size * 0.8, o.y + p.rand(-1, 1) * size * 0.6, o.z + p.rand(-0.8, 0.8), a0 + p.rand(-1.8, 1.8), size * p.rand(0.7, 1.25), size * 0.46, 2, p.rand(0.55, 1)); };

/* ---------- species ---------- */

// Mangrove: a tree standing on its own ribs.
function bakau(p) {
  const base = p.rand(2.2, 3.4), r = p.rand(0.15, 0.22), lean = p.rand(-0.16, 0.16);
  const top = p.arc({ x: 0, y: base - 0.9, z: 0 }, { x: lean, y: base + 0.8, z: 0 }, { x: lean * 2.4, y: base + 1.9, z: 0 }, { x: lean * 3, y: base + 3, z: 0 }, 16, r * 1.05, r * 0.72, 0, 1, 0.05).at(-1);
  const n = Math.round(p.rand(15, 20));
  for (let i = 0; i < n; i++) {
    const s = i % 2 ? 1 : -1, far = Math.pow(p.rand(), 0.8) * 3.9 + 0.35, y0 = base + p.rand(-0.8, 1.7) * (0.4 + far / 5), x0 = lean * (y0 - base) * 0.8, z = p.rand(-1, 1), k = p.rand(0.034, 0.075);
    const pts = p.arc({ x: x0, y: y0, z: z * 0.1 }, { x: x0 + s * far * 0.62, y: y0 + p.rand(-0.1, 0.5), z: z * 0.8 }, { x: x0 + s * far * 0.98, y: y0 * 0.62, z: z * 1.3 }, { x: x0 + s * far + p.rand(-0.1, 0.1), y: -0.35, z: z * 1.5 }, 20, k * 1.25, k, 0, 0.7 + z * 0.3, 0.06);
    const kids = p.r() < 0.75 ? 1 + (p.r() < 0.4) : 0;
    for (let j = 0; j < kids; j++) { const q = pts[Math.round(p.rand(7, 13))], f = p.rand(0.3, 1.3); p.arc({ ...q }, { x: q.x + s * f * 0.7, y: q.y + 0.12, z: q.z }, { x: q.x + s * f, y: q.y * 0.6, z: q.z + 0.2 }, { x: q.x + s * f, y: -0.35, z: q.z + 0.3 }, 12, k * 0.8, k * 0.6, 0, 0.8); }
  }
  const cfg = { step: 0.22, taper: 0.55, levels: 3, leafy: 2, from: [0.2, 0.2, 0.2, 0.2], kids: [6, 5, 4, 0], up: [0.35, 0.28, 0.2, 0.1], wob: 0.16, dense: 0.62, cluster: rosette(0.27, 0.105, 7) };
  const arms = Math.round(p.rand(5, 7));
  for (let i = 0; i < arms; i++) { const a = lerp(2.75, 0.39, (i + p.rand(0.1, 0.9)) / arms), h = p.rand(0, 1.3); p.grow({ x: top.x - lean * h, y: top.y - h, z: 0 }, { x: Math.cos(a), y: Math.sin(a), z: p.rand(-0.6, 0.6) }, p.rand(2.8, 4.4), r * 0.55, 1, cfg); }
  // Roots let down from the branches, not yet at the water.
  for (let i = 0; i < 5; i++) { const x = p.rand(-2.6, 2.6), y = base + p.rand(2.2, 3.6); p.arc({ x, y, z: 0.4 }, { x: x + p.rand(-0.1, 0.1), y: y - 1, z: 0.4 }, { x: x + p.rand(-0.2, 0.2), y: y - 2, z: 0.4 }, { x: x + p.rand(-0.2, 0.2), y: p.rand(0.2, 1.8), z: 0.4 }, 14, 0.022, 0.03, 0, 0.9); }
}

function fern(p, x, y, z, s, n = 14) {
  for (let i = 0; i < n; i++) { const a = p.rand(-0.35, Math.PI + 0.35), l = s * p.rand(0.6, 1.1), c = Math.cos(a), q = Math.sin(a); const pts = [], m = 9;
    for (let j = 0; j <= m; j++) { const t = j / m; pts.push({ x: x + c * l * t, y: y + q * l * t - l * 0.55 * t * t, z: z + 0.2 + p.rand(0, 0.02), r: s * 0.055 * Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08)) + 0.004 }); }
    p.tube(pts, 1, p.rand(0.6, 1)); }
}
function rope(p, x, y0, y1, z, r, sway = 0.5, leafy = 0) {
  const pts = [], n = Math.max(12, Math.round((y0 - y1) * 2.2)), a = p.rand(0, 9), b = p.rand(0.25, 0.6);
  for (let i = 0; i <= n; i++) { const t = i / n, y = lerp(y0, y1, t); pts.push({ x: x + Math.sin(a + t * 5 * b * 2) * sway * t + Math.sin(a * 2 + y * 1.7) * 0.05, y, z, r: r * (1 + 0.25 * Math.sin(y * 7 + a)) });
    if (leafy && p.r() < leafy) p.leaf(pts.at(-1).x, y, z + 0.05, p.rand(-2.4, -0.7), p.rand(0.16, 0.3), 0.11, 0, p.rand(0.7, 1)); }
  p.tube(pts, 2, 1);
}

// The tall trees, "pohon tinggi", that some say the city was really named after.
function raksasa(p) {
  const R = p.rand(0.75, 1.05), H = 34, pts = [], a = p.rand(0, 9);
  const mid = (y) => Math.sin(a + y * 0.09) * 0.55;
  for (let i = 0; i <= 60; i++) { const t = i / 60, y = -0.5 + t * (H - 6); pts.push({ x: mid(y), y, z: 0, r: R * (1 - t * 0.42) * (1 + 0.45 * Math.exp(-y * 0.45)) }); }
  p.tube(pts, 0, 1);
  for (let i = 0; i < 9; i++) { const s = i % 2 ? 1 : -1, far = p.rand(1.5, 4.6), h = p.rand(2.2, 6.5), z = p.rand(-0.6, 1.1); p.arc({ x: mid(h) + s * R * 0.55, y: h, z: z * 0.4 + 0.2 }, { x: s * R * 1.05, y: h * 0.42, z }, { x: s * (R + far * 0.35), y: 0.6, z }, { x: s * (R + far), y: -0.4, z }, 22, R * 0.42, 0.13, 0, 0.62 + z * 0.3, 0.02); }
  const cfg = { step: 0.6, taper: 0.6, levels: 3, leafy: 2, from: [0.2, 0.25, 0.2, 0.2], kids: [6, 6, 5, 0], up: [0.2, 0.25, 0.15, 0], wob: 0.15, dense: 0.8, cluster: spray(0.95, 2) };
  for (let i = 0; i < 9; i++) { const an = lerp(2.9, 0.24, (i + p.rand(0.1, 0.9)) / 9), y = p.rand(18, 25); p.grow({ x: mid(y), y, z: 0 }, { x: Math.cos(an), y: Math.sin(an) * 0.8 + 0.15, z: p.rand(-0.5, 0.5) }, p.rand(4.2, 6.6), 0.34, 1, cfg); }
  for (let i = 0; i < 4; i++) { const y = p.rand(4, 18), s = p.sign(); fern(p, mid(y) + s * R * 0.75, y, 0.5, p.rand(0.9, 1.6), 15); }
  for (let i = 0; i < 9; i++) rope(p, p.rand(-5, 5), p.rand(17, 24), p.rand(0.5, 11), 0.7, p.rand(0.022, 0.05), p.rand(0.3, 1.1), 0.12);
  for (let i = 0; i < 4; i++) { const q = [], b = p.rand(0, 9), w = p.rand(0.25, 0.5); for (let j = 0; j <= 46; j++) { const y = j * 0.42 - 0.3; q.push({ x: mid(y) + Math.sin(b + y * w) * R * 0.92, y, z: R * 0.8 * Math.cos(b + y * w) + 0.3, r: 0.06 + 0.02 * Math.sin(j) }); } p.tube(q, 2, 1); }
}

// Strangler fig: a tree made of the tree it killed. She likes these.
function ara(p) {
  const k = 17, top = p.rand(8.5, 10.5);
  for (let i = 0; i < k; i++) {
    const f = (i / (k - 1)) * 2 - 1, a = p.rand(0, 9), w = p.rand(0.5, 0.95), z = p.rand(-1, 1), pts = [], r = p.rand(0.1, 0.3) * (1.15 - Math.abs(f) * 0.5);
    for (let j = 0; j <= 40; j++) { const t = j / 40, y = -0.5 + t * (top + 0.6), flare = Math.exp(-y * 0.75) * 2.1 + 0.55 + 0.32 * t * t; pts.push({ x: f * flare * 1.25 + Math.sin(a + y * w) * 0.26, y, z: z * 0.6 + Math.cos(a + y * w) * 0.35, r: r * (1 + 0.5 * Math.exp(-y * 0.8)) * (1 + 0.1 * Math.sin(j * 1.3 + a)) }); }
    p.tube(pts, 0, 0.62 + z * 0.35);
  }
  const cfg = { step: 0.34, taper: 0.6, levels: 3, leafy: 2, from: [0.1, 0.18, 0.2, 0.2], kids: [6, 7, 5, 0], up: [0.1, 0.12, 0.05, 0], wob: 0.2, dense: 0.72, cluster: rosette(0.36, 0.17, 6) };
  const arms = 9; const tips = [];
  for (let i = 0; i < arms; i++) { const an = lerp(3.02, 0.12, (i + p.rand(0.1, 0.9)) / arms), y = top - p.rand(0, 2.4), L = p.rand(3.6, 6.2); p.grow({ x: p.rand(-0.7, 0.7), y, z: 0 }, { x: Math.cos(an), y: Math.sin(an) * 0.85 + 0.1, z: p.rand(-0.5, 0.5) }, L, 0.24, 1, cfg); tips.push([Math.cos(an) * L, y + Math.sin(an) * L * 0.7]); }
  for (let i = 0; i < 58; i++) { const x = p.rand(-6.2, 6.2), y0 = top + 1.2 - Math.abs(x) * 0.12 + p.rand(-1.6, 0.6); rope(p, x, y0, p.r() < 0.3 ? -0.4 : p.rand(1, y0 - 1.4), p.rand(-0.4, 1), p.rand(0.012, 0.036), p.rand(0.05, 0.3)); }
}

// Nipah palm: no trunk, only fronds coming straight out of the mud.
function nipah(p) {
  const n = Math.round(p.rand(10, 13));
  for (let i = 0; i < n; i++) {
    const f = ((i + 0.5) / n) * 2 - 1, a = f * p.rand(0.85, 1.15) + p.rand(-0.08, 0.08), L = p.rand(5, 7.6) * (1 - Math.abs(f) * 0.12), z = p.rand(-1, 1), pts = []; let x = f * 0.45, y = -0.3, an = Math.PI / 2 - a * 0.42; const m = 46, bend = -a * p.rand(0.5, 1.15) / m, occ = 0.62 + z * 0.38;
    for (let j = 0; j <= m; j++) { const t = j / m; pts.push({ x, y, z, r: lerp(0.085, 0.014, Math.pow(t, 0.7)) });
      if (t > 0.2) for (const s of [-1, 1]) { const l = 1.35 * Math.sin(Math.PI * Math.min(0.97, 0.16 + t * 0.8)) * p.rand(0.85, 1.08), da = lerp(1.0, 0.42, t) * s; let la = an + da; la += Math.sin(-Math.PI / 2 - la) * 0.24; p.leaf(x, y, z + s * 0.02, la, l, 0.1, 1, occ * p.rand(0.75, 1)); }
      an += bend * (0.4 + t * 1.5); x += Math.cos(an) * L / m; y += Math.sin(an) * L / m; }
    p.tube(pts, 2, occ + 0.1);
  }
}

// What grows along the bank: sword-leaved pandanus, ferns, reeds. A strip, 12 m wide.
function semak(p) {
  for (let i = 0; i < 24; i++) { const x = lerp(-5.7, 5.7, (i + p.rand()) / 24), z = p.rand(-1, 1), s = p.rand(0.8, 1.9), n = Math.round(p.rand(12, 20));
    for (let j = 0; j < n; j++) { const a = Math.PI / 2 + (j / (n - 1) - 0.5) * 2.7 + p.rand(-0.12, 0.12), l = s * p.rand(0.7, 1.15), pts = []; for (let k = 0; k <= 9; k++) { const t = k / 9; pts.push({ x: x + Math.cos(a) * l * t * (1 + t * 0.2), y: -0.2 + Math.sin(a) * l * t - l * 0.5 * t * t * t * Math.abs(Math.cos(a)) * 1.6, z, r: 0.034 * (1 - t) * (0.5 + s * 0.5) + 0.003 }); } p.tube(pts, 1, 0.55 + z * 0.4); } }
  for (let i = 0; i < 90; i++) { const x = p.rand(-5.8, 5.8), h = p.rand(0.9, 2.6), l = p.rand(-0.35, 0.35), z = p.rand(-1, 1); p.arc({ x, y: -0.3, z }, { x, y: h * 0.4, z }, { x: x + l * 0.4, y: h * 0.8, z }, { x: x + l, y: h, z }, 9, 0.014, 0.005, 2, 0.6 + z * 0.35); }
}

// The far edge of the forest, 90 m of crowns against the sky.
function tepi(p) {
  const crown = (x, h, z, w, occ) => { const n = Math.round(40 * w); for (let j = 0; j < n; j++) { const a = p.rand(0, Math.PI * 2), q = Math.sqrt(p.rand()), b = 1 + 0.25 * Math.sin(a * 3 + x), lx = Math.cos(a) * w * q * b, ly = Math.sin(a) * w * 0.7 * q * b; p.leaf(x + lx, h + ly, z + p.rand(-0.4, 0.4), p.rand(0, 6.3), p.rand(0.9, 1.6), 0.7, 2, clamp(occ + (ly / w) * 0.45 + p.rand(-0.15, 0.15), 0.1, 1)); } };
  for (let i = 0; i < 74; i++) { const x = lerp(-44, 44, (i + p.rand()) / 74), z = p.rand(-1, 1), tall = Math.pow(p.rand(), 5), h = p.rand(6, 13) + 12 * tall, w = p.rand(2.2, 4.6) * (1 - tall * 0.25);
    p.tube([{ x, y: -1, z, r: 0.2 }, { x: x + p.rand(-0.3, 0.3), y: h * 0.5, z, r: 0.17 }, { x: x + p.rand(-0.6, 0.6), y: h, z, r: 0.08 }], 0, 0.35 + z * 0.25);
    crown(x, h, z, w, 0.5 + z * 0.3); if (tall > 0.05) crown(x + p.rand(-1.5, 1.5), h - p.rand(2.5, 4.5), z - 0.1, w * 0.6, 0.35); else crown(x + p.rand(-2, 2), h * p.rand(0.45, 0.7), z - 0.2, w * 0.9, 0.3); }
  for (let i = 0; i < 1500; i++) p.leaf(p.rand(-45, 45), Math.pow(p.rand(), 1.4) * 8 - 0.5, p.rand(-1.4, 0.1), p.rand(0, 6.3), p.rand(0.9, 1.7), 0.75, 2, p.rand(0.08, 0.4));
}

// Things that hang in front of the lens.
function tirai(p) {
  for (let i = 0; i < 26; i++) rope(p, p.rand(-3.9, 3.9), 6.4, p.rand(0.6, 5), p.rand(-0.5, 0.5), p.rand(0.012, 0.035), p.rand(0.08, 0.4), 0.16);
  const cfg = { step: 0.2, taper: 0.6, levels: 3, leafy: 2, from: [0, 0.15, 0.1, 0.1], kids: [5, 6, 4, 0], up: [-0.1, -0.1, -0.1, 0], wob: 0.17, dense: 0.8, cluster: rosette(0.3, 0.12, 6) };
  for (let i = 0; i < 13; i++) p.grow({ x: lerp(-4.2, 4.2, i / 12), y: 6.75, z: p.rand(-0.5, 0.5) }, { x: p.rand(-0.8, 0.8), y: -0.6, z: 0 }, p.rand(1.1, 2.6), 0.06, 1, cfg);
}

// name: [builder, left, bottom, width, height in metres, pixels per metre]
export const SPECIES = {
  bakau: [bakau, -5.6, -0.4, 11.2, 11.6, 140], raksasa: [raksasa, -11, -0.5, 22, 35, 58], ara: [ara, -8.6, -0.4, 17.2, 17, 112], nipah: [nipah, -6, -0.35, 12, 8.4, 124],
  semak: [semak, -6.6, -0.25, 13.2, 3.1, 124], tepi: [tepi, -45, -1, 90, 30, 34], tirai: [tirai, -4.4, 0, 8.8, 6.6, 150],
};

/* ---------- flattening a plant into a plate ---------- */

const OUT = /* glsl */`layout(location = 0) out vec4 oN; layout(location = 1) out vec4 oH;`;
const tubeMat = () => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { uLine: { value: 1 }, uZ: { value: new THREE.Vector2(-3, 3) } },
  vertexShader: `in vec2 aT; in vec4 aU; in vec2 aK; out vec2 vT; out vec4 vU; out vec2 vK; out float vZ; void main(){ vT = aT; vU = aU; vK = aK; vZ = position.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  // vU: length along, side -1..1, radius, seed. vK: kind (0 bark, 1 blade, 2 vine), shade
  fragmentShader: `precision highp float; ${OUT} in vec2 vT; in vec4 vU; in vec2 vK; in float vZ; uniform float uLine; uniform vec2 uZ; ${NOISE}
  float tri(float x){ return abs(fract(x) * 2. - 1.); }
  void main(){
    float v = vU.y, u = vU.x, r = vU.z, sd = vU.w * 91.; vec2 T = normalize(vT), P = vec2(-T.y, T.x);
    float nz = sqrt(max(0.02, 1. - v * v)); vec3 n; float alb, c1, c2, occ = vK.y;
    if (vK.x < .5) {
      float g = fbm2(vec2(u * 1.6 + sd, v * 5. + sd)), k = smoothstep(.35, .75, g);
      n = normalize(vec3(P * (v + (g - .5) * .7), nz)); alb = mix(.5, .95, k);
      c1 = tri(u * uLine * .5 + (1. - v * v) * min(r * uLine * .42, 2.4) + (vnoise(vec2(u * 2.3 + sd, v * 1.6)) - .5) * 1.1);
      c2 = tri(v * r * uLine * .62 + vnoise(vec2(u * 1.1, sd)) * 1.4);
    } else if (vK.x < 1.5) {
      float h = v > 0. ? 1. : -1.; n = normalize(vec3(P * h * .62, .78)); alb = .92; c1 = tri(u * uLine * .7 + abs(v) * 1.2); c2 = tri(v * 2.); occ *= .72 + .28 * step(0., v);
    } else { n = normalize(vec3(P * v, nz)); alb = .8; c1 = tri(u * uLine * .55 + v * .9); c2 = 0.; }
    oN = vec4(n.xy * .5 + .5, clamp(occ * mix(.55, 1., smoothstep(uZ.x, uZ.y, vZ)), 0., 1.), 1.);
    oH = vec4(c1, c2, alb, smoothstep(uZ.x * 1.5, uZ.y * 1.5, vZ + nz * r));
  }` });
const leafMat = () => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, alphaToCoverage: true, uniforms: { uLine: { value: 1 }, uZ: { value: new THREE.Vector2(-3, 3) } },
  vertexShader: `in vec4 iA; in vec4 iB; in float iS; out vec2 vUv; out vec4 vB; out float vA, vS, vZ; void main(){ vUv = position.xy; float c = cos(iA.w), s = sin(iA.w); vec2 q = vec2(position.x * iB.x, position.y * iB.y * .5); q = vec2(q.x * c - q.y * s, q.x * s + q.y * c); vB = iB; vA = iA.w; vS = iS; vZ = iA.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(iA.xy + q, iA.z, 1.); }`,
  fragmentShader: `precision highp float; ${OUT} in vec2 vUv; in vec4 vB; in float vA, vS, vZ; uniform float uLine; uniform vec2 uZ; ${NOISE}
  float tri(float x){ return abs(fract(x) * 2. - 1.); }
  // one leaf along +x from 0 to 1: signed room to its edge, and where we are across it
  vec2 leaf(vec2 p, float fat){ float w = pow(max(sin(3.14159 * pow(clamp(p.x, 0., 1.), .82)), 0.), .85) * fat; return vec2(w - abs(p.y), p.y / max(w, 1e-3)); }
  void main(){
    vec2 p = vUv; float d, across, along = p.x, tilt = 0.;
    if (vB.z < .5) { vec2 l = leaf(p, .96); d = l.x; across = l.y; }
    else if (vB.z < 1.5) { float w = smoothstep(0., .12, p.x) * pow(max(1. - p.x, 0.), .55); d = w - abs(p.y); across = p.y / max(w, .02); }
    else { d = -1.; across = 0.; float asp = vB.x / (vB.y * .5); for (int i = 0; i < 7; i++) { float fi = float(i), a = (fi - 3.) * .52 + (h11(fi + vS * 77.) - .5) * .5; vec2 q = vec2(p.x * asp, p.y) - vec2((1. - abs(fi - 3.) * .22) * asp * .18, 0.); float c = cos(a), s = sin(a); q = vec2(q.x * c + q.y * s, -q.x * s + q.y * c) / (asp * .74 * (1. - abs(fi - 3.) * .11)); vec2 l = leaf(q, .27); if (l.x > d) { d = l.x; across = l.y; along = q.x; tilt = a; } } }
    float w = fwidth(d); float a = smoothstep(-w * .5, w * .5, d); if (a < .02) discard;
    float an = vA + tilt; vec2 T = vec2(cos(an), sin(an)), P = vec2(-T.y, T.x); float h = across > 0. ? 1. : -1.;
    vec3 n = normalize(vec3(P * h * .55 + T * (along - .4) * .7, .8)); float vein = smoothstep(.0, .12, abs(across));
    oN = vec4(n.xy * .5 + .5, clamp(vB.w * mix(.62, 1., along) * mix(.45, 1., smoothstep(uZ.x, uZ.y, vZ)), 0., 1.), a);
    // A leaf is too small for hatching. Light opens it from the midrib outward, one half at a time.
    float fill = mix(.98, .12, pow(abs(across), 1.3)) * mix(.2, 1., vein); if (vB.z < .5) fill = mix(fill, tri(along * vB.x * uLine * .8 + abs(across) * .9), .35);
    oH = vec4(fill, 0., mix(1., .82 + .12 * h, vein), smoothstep(uZ.x * 1.5, uZ.y * 1.5, vZ));
  }` });

function tubeGeometry(tubes) {
  let nv = 0, ni = 0; for (const t of tubes) { nv += t.pts.length * 2; ni += (t.pts.length - 1) * 6; }
  const pos = new Float32Array(nv * 3), aT = new Float32Array(nv * 2), aU = new Float32Array(nv * 4), aK = new Float32Array(nv * 2), idx = new Uint32Array(ni); let v = 0, k = 0;
  for (const { pts, kind, occ, seed } of tubes) { let u = 0;
    for (let i = 0; i < pts.length; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], p = pts[i]; let tx = b.x - a.x, ty = b.y - a.y; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l; if (i) u += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y, p.z - pts[i - 1].z);
      for (const s of [1, -1]) { pos.set([p.x - ty * p.r * s, p.y + tx * p.r * s, p.z], v * 3); aT.set([tx, ty], v * 2); aU.set([u, s, p.r, seed], v * 4); aK.set([kind, occ], v * 2); v++; }
      if (i) { const q = v - 4; idx.set([q, q + 1, q + 2, q + 1, q + 3, q + 2], k); k += 6; } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aT', new THREE.BufferAttribute(aT, 2)); g.setAttribute('aU', new THREE.BufferAttribute(aU, 4)); g.setAttribute('aK', new THREE.BufferAttribute(aK, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1)); return g;
}
function leafGeometry(leaves) {
  const n = leaves.length, A = new Float32Array(n * 4), B = new Float32Array(n * 4), S = new Float32Array(n); leaves.forEach((l, i) => { A.set([l[0], l[1], l[2], l[3]], i * 4); B.set([l[4], l[5], l[6], l[7]], i * 4); S[i] = l[8]; });
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4)); g.setAttribute('iS', new THREE.InstancedBufferAttribute(S, 1)); g.instanceCount = n; return g;
}

export const plateTarget = (w, h, samples = 4) => { const rt = new THREE.WebGLRenderTarget(w, h, { count: 2, samples, type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: true, stencilBuffer: false, anisotropy: 1 }); return rt; };

// Most of a plate is empty air. Find the cells that hold something and keep a mesh of those alone.
const occMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { t: { value: null }, n: { value: new THREE.Vector2() } }, vertexShader: 'out vec2 u; void main(){ u = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'precision highp float; in vec2 u; out vec4 o; uniform sampler2D t; uniform vec2 n; void main(){ vec2 c = floor(u * n); float m = 0.; for (int y = 0; y < 14; y++) for (int x = 0; x < 14; x++) m = max(m, textureLod(t, (c + (vec2(x, y) + .5) / 14.) / n, 1.).a); o = vec4(m); }' });
const occScene = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const m = new THREE.Mesh(g, occMat), s = new THREE.Scene(); m.frustumCulled = false; s.add(m); return s; })(), occCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
export function trim(gl, p, nx = 26, ny = 26) {
  const rt = new THREE.WebGLRenderTarget(nx, ny, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), old = gl.getRenderTarget(), px = new Uint8Array(nx * ny * 4); occMat.uniforms.t.value = p.N; occMat.uniforms.n.value.set(nx, ny); gl.setRenderTarget(rt); gl.clear(); gl.render(occScene, occCam); gl.readRenderTargetPixels(rt, 0, 0, nx, ny, px); gl.setRenderTarget(old); rt.dispose();
  const on = (x, y) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = x + i, b = y + j; if (a >= 0 && b >= 0 && a < nx && b < ny && px[(b * nx + a) * 4] > (i || j ? 90 : 3)) return true; } return false; };
  const uv = [], idx = []; for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { if (!on(x, y)) continue; let e = x; while (e + 1 < nx && on(e + 1, y)) e++; const k = uv.length / 2; uv.push(x / nx, y / ny, (e + 1) / nx, y / ny, (e + 1) / nx, (y + 1) / ny, x / nx, (y + 1) / ny); idx.push(k, k + 1, k + 2, k, k + 2, k + 3); x = e; }
  if (!idx.length) { uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(0, 1, 2, 0, 2, 3); }
  p.uv = new THREE.BufferAttribute(new Float32Array(uv), 2); p.pos = new THREE.BufferAttribute(new Float32Array(uv.length / 2 * 3), 3); p.idx = new THREE.BufferAttribute(new Uint16Array(idx), 1); return p;
}

// A plate: { N, H, w, h, x, y } with its size and lower-left corner in metres.
export function plate(gl, name, seed, scale = 1) {
  const [build, x, y, w, h, ppm] = SPECIES[name], p = new Plant(seed); build(p); const px = ppm * scale;
  const W = Math.min(4096, Math.round(w * px)), H = Math.min(4096, Math.round(h * px)), rt = plateTarget(W, H), cam = new THREE.OrthographicCamera(x, x + w, y + h, y, -60, 60), sc = new THREE.Scene(), tm = tubeMat(), lm = leafMat();
  tm.uniforms.uLine.value = lm.uniforms.uLine.value = px / 7.5; const zs = p.tubes.flatMap((t) => t.pts.map((q) => q.z)), z0 = Math.min(-0.5, ...[0]), zr = Math.max(0.6, Math.sqrt(zs.reduce((a, b) => a + b * b, 0) / Math.max(1, zs.length)) * 1.6); tm.uniforms.uZ.value.set(-zr, zr); lm.uniforms.uZ.value.set(-zr, zr); void z0;
  const a = new THREE.Mesh(tubeGeometry(p.tubes), tm), b = new THREE.Mesh(leafGeometry(p.leaves), lm); a.frustumCulled = b.frustumCulled = false; sc.add(a, b);
  const old = gl.getRenderTarget(), cc = gl.getClearColor(new THREE.Color()), ca = gl.getClearAlpha(), ac = gl.autoClear; gl.autoClear = true; gl.setClearColor(0x000000, 0); gl.setRenderTarget(rt); gl.clear(); gl.render(sc, cam); gl.setRenderTarget(old); gl.setClearColor(cc, ca); gl.autoClear = ac;
  a.geometry.dispose(); b.geometry.dispose(); tm.dispose(); lm.dispose();
  return trim(gl, { N: rt.textures[0], H: rt.textures[1], rt, w, h, x, y, W, Hp: H, name });
}
