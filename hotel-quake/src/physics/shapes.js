// Broken-concrete shape library, shared by the physics worker (collision hulls) and the renderer.
// Slabs break along irregular cells; beams and columns break into blocks with rough ends.
import { rng } from './rng.js';
import { SLAB_T, onBuilding, panelInfo } from './building.js';

function clip(poly, nx, nz, c) { // keep points with nx*x + nz*z <= c
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], da = nx * a[0] + nz * a[1] - c, db = nx * b[0] + nz * b[1] - c;
    if (da <= 0) out.push(a);
    if (da * db < 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
const area = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
const centroid = (p) => { let x = 0, z = 0, A = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], c = a[0] * b[1] - b[0] * a[1]; A += c; x += (a[0] + b[0]) * c; z += (a[1] + b[1]) * c; } return [x / (3 * A), z / (3 * A)]; };

/** Irregular cells filling a w x d rectangle centred on the origin. */
function cells(w, d, count, seed) {
  const r = rng(seed), seeds = [];
  let guard = 0;
  while (seeds.length < count && guard++ < 4000) {
    const p = [(r() - 0.5) * w, (r() - 0.5) * d];
    if (seeds.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.62 * Math.sqrt((w * d) / count))) seeds.push(p);
  }
  return seeds.map((p) => {
    let poly = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
    for (const q of seeds) if (q !== p) {
      const nx = q[0] - p[0], nz = q[1] - p[1];
      poly = clip(poly, nx, nz, (q[0] ** 2 + q[1] ** 2 - p[0] ** 2 - p[1] ** 2) / 2);
    }
    if (area(poly) < 0) poly.reverse();
    const c = centroid(poly);
    return { center: c, poly: poly.map((a) => [a[0] - c[0], a[1] - c[1]]), area: Math.abs(area(poly)),
      edges: { x0: poly.some((a) => a[0] < -w / 2 + 1e-6), x1: poly.some((a) => a[0] > w / 2 - 1e-6), z0: poly.some((a) => a[1] < -d / 2 + 1e-6), z1: poly.some((a) => a[1] > d / 2 - 1e-6) } };
  });
}

// Slab panels are cut to the clear size between beams so that pieces never start inside each other.
export let PANEL_SIZE = [];                // one entry per size of slab panel in this building
const PATTERNS = 3;
export let slabShapes = [];              // every slab chunk: { panelType, pattern, poly, center, area, edges }
export let slabPatterns = [];            // [panelType][pattern] -> shape indices
onBuilding((B) => {
  PANEL_SIZE = []; slabShapes = []; slabPatterns = [];
  for (const q of B.panels) { let t = PANEL_SIZE.findIndex(([w, d]) => Math.abs(w - q.w) + Math.abs(d - q.d) < 0.01); if (t < 0) { t = PANEL_SIZE.push([q.w, q.d]) - 1; slabPatterns.push([]); } q.type = t; }
  PANEL_SIZE.forEach(([w, d], type) => { for (let p = 0; p < PATTERNS; p++) slabPatterns[type].push(cells(w, d, Math.max(3, Math.min(12, Math.round((w * d) / 7.1 + 0.4))), 101 + type * 31 + p * 7).map((c) => slabShapes.push({ panelType: type, pattern: p, ...c }) - 1)); });
});
/** Hull points of a slab chunk (slightly shrunk, so neighbours do not start in contact). */
export function slabHull(shape, shrink = 0.985) {
  const h = SLAB_T / 2 - 0.004, pts = [];
  for (const [x, z] of shape.poly) pts.push(x * shrink, h, z * shrink, x * shrink, -h, z * shrink);
  return new Float32Array(pts);
}

/** Irregular stones, unit size; scaled per piece. */
export const ROCKS = 6;
export const rockShapes = Array.from({ length: ROCKS }, (_, k) => {
  const r = rng(900 + k), pts = [];
  for (let i = 0; i < 14; i++) {
    const y = 1 - (2 * (i + 0.5)) / 14, a = i * 2.39996, s = Math.sqrt(1 - y * y), m = 0.38 + 0.16 * r();
    pts.push([Math.cos(a) * s * m * 1.15, y * m * 0.85, Math.sin(a) * s * m]);
  }
  return pts;
});

// Kinds of rigid body the simulation can create. The renderer draws each kind its own way.
export const KIND = { SLAB: 0, BLOCK: 1, ROCK: 2, BALCONY: 3, WALL: 4, CAR: 5, SIGN: 6, CANOPY: 7, ROOFUNIT: 8, COLUMN: 9, BEAM: 10, PARAPET: 11, FURN: 12, PIECE: 13 };

// ---- how a floor panel cracks ----
/** What a loose piece is made of. */
export const MAT = { COLUMN: 0, BEAM: 1, SLAB: 2, CORE: 3, PARTITION: 4, FACADE: 5, BALCONY: 6, THING: 7 };
/** Loose objects from the rooms and the facade: size in m, weight in kg, friction. */
export const THING = {
  mattress: { size: [1.6, 0.2, 2.0], mass: 30, mu: 0.8 }, headboard: { size: [1.7, 0.95, 0.06], mass: 20, mu: 0.5 }, wardrobe: { size: [1.15, 2.0, 0.58], mass: 65, mu: 0.5 }, door: { size: [0.9, 2.05, 0.05], mass: 30, mu: 0.5 }, ac: { size: [0.86, 0.56, 0.32], mass: 40, mu: 0.45 }, curtain: { size: [1.7, 0.08, 1.9], mass: 5, mu: 0.9 }, pipe: { size: [2.8, 0.11, 0.11], mass: 14, mu: 0.4 }, panel: { size: [1.3, 0.09, 1.1], mass: 95, mu: 0.6 }, nightstand: { size: [0.48, 0.52, 0.42], mass: 15, mu: 0.45 },
  frame: { size: [2.6, 2.2, 0.08], mass: 48, mu: 0.4 }, rail: { size: [3.6, 1.0, 0.07], mass: 42, mu: 0.4 }, sheet: { size: [1.0, 0.05, 2.6], mass: 14, mu: 0.4 },
};
const EDGE = 0.25;     // half a beam: that strip of floor stays on the beam
const panelCuts = new Map(); onBuilding(() => panelCuts.clear());
/** Convex outlines of the parts panel p comes apart into: its own yield lines, never the same twice. Coordinates from the panel's middle. */
export function slabParts(p) {
  let c = panelCuts.get(p); if (c) return c; const { w, d } = panelInfo(p), r = rng(p * 7919 + 13), X = w / 2 - EDGE, Z = d / 2 - EDGE, n = w * d > 30 ? 2 + Math.floor(r() * 3) : w * d > 14 ? 2 : 1; let list = [{ poly: [[-X, -Z], [-X, Z], [X, Z], [X, -Z]], raw: [2, 2, 2, 2] }];     // raw 2: torn from the beam, 1: cracked through
  const area = (P) => Math.abs(P.reduce((s, a, i) => { const b = P[(i + 1) % P.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
  while (list.length < n) {
    list.sort((a, b) => area(b.poly) - area(a.poly)); const { poly, raw } = list.shift(), cx = poly.reduce((s, q) => s + q[0], 0) / poly.length, cz = poly.reduce((s, q) => s + q[1], 0) / poly.length, sx = Math.max(...poly.map((q) => q[0])) - Math.min(...poly.map((q) => q[0])), sz = Math.max(...poly.map((q) => q[1])) - Math.min(...poly.map((q) => q[1])), an = (sx > sz ? 0 : Math.PI / 2) + (r() - 0.5) * 1.5, nx = Math.cos(an), nz = Math.sin(an), at = cx * nx + cz * nz + (r() - 0.5) * 0.3 * Math.max(sx, sz);
    const side = (sg) => { const P = [], R = []; let cutAt = -1; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], da = (a[0] * nx + a[1] * nz - at) * sg, db = (b[0] * nx + b[1] * nz - at) * sg; if (da <= 0) { P.push(a); R.push(raw[i]); } if (da <= 0 !== db <= 0) { const t = da / (da - db); P.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); if (da <= 0) { R.push(1); cutAt = P.length - 1; } else R.push(raw[i]); } } void cutAt; return { poly: P, raw: R }; };
    list.push(side(1), side(-1));
  }
  panelCuts.set(p, list); return list;
}
