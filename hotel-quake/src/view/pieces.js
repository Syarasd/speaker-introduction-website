// Broken pieces: each one is built from its own cut outline, with rough broken faces, layered slab edges and torn bars.
// All of them share two draw calls (concrete and steel).
import * as THREE from 'three';
import { unpack, clip, extent } from '../physics/poly.js';
import { placer } from '../physics/place.js';
import { MAT, slabParts } from '../physics/shapes.js';
import { prism } from '../physics/poly.js';
import { panelInfo } from '../physics/building.js';
import { coarse, fine } from './rcfield.js';
import { rng } from '../physics/rng.js';
import { TEX, surfaceMaterial } from './materials.js';
import { dusty } from './dust.js';
import { thingKit, soft } from './things.js';
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** What a face shows: 0 cast concrete, 1 broken concrete, 2 tiles, 3 carpet, 4 painted plaster, 5 brick, 6 screed. */
export const FACE = { CAST: 0, RAW: 1, TILE: 2, CARPET: 3, PAINT: 4, BRICK: 5, SCREED: 6 };

export class Soup { // triangle soup with flat or given normals
  constructor() { this.p = []; this.n = []; this.i = []; }
  tri(a, b, c, face, n) { const m = n || unit(cross(sub(b, a), sub(c, a))); for (const v of [a, b, c]) { this.p.push(v[0], v[1], v[2]); this.n.push(m[0], m[1], m[2]); this.i.push(face); } }
}
/** Rough version of a convex outline. Points on a broken face move by a function of their place only, so neighbours match. */
export function roughen(faces, { amp = 0.045, edge = 0.13, seed = 0, top = FACE.CAST, bottom = FACE.CAST, side = FACE.CAST, slab = false } = {}) {
  const S = new Soup(), o = [seed * 3.1, seed * 1.7, seed * 2.3], disp = (p) => { const x = p[0] + o[0], y = p[1] + o[1], z = p[2] + o[2], f = slab ? 0.35 : 1, k = 1.9; return [amp * (k * coarse(x, y * f, z) + 0.5 * fine(x, y, z)), amp * (slab ? 0.25 : 1) * (k * coarse(x + 0.37, y, z + 0.11) + 0.4 * fine(x, y + 0.3, z)), amp * (k * coarse(x + 0.71, y * f, z + 0.53) + 0.5 * fine(x + 0.2, y, z))]; };
  const key = (p) => `${p[0].toFixed(3)},${p[1].toFixed(3)},${p[2].toFixed(3)}`, on = new Map(); faces.forEach((f) => { for (const p of f.p) { const k = key(p); if (!on.has(k)) on.set(k, []); on.get(k).push(f); } });
  const move = (p, list) => { if (!list.some((f) => f.raw)) return p; let d = disp(p); for (const f of list) if (!f.raw) { const k = dot(d, f.n); d = [d[0] - k * f.n[0], d[1] - k * f.n[1], d[2] - k * f.n[2]]; } return [p[0] + d[0], p[1] + d[1], p[2] + d[2]]; };
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], along = (a, b, f) => { const A = on.get(key(a)) || [f], B = on.get(key(b)) || [f], both = A.filter((q) => B.includes(q)), L = Math.hypot(...sub(b, a)), rough = both.some((q) => q.raw), n = rough ? Math.max(1, Math.round(L / edge)) : 1, out = [move(a, A)]; for (let i = 1; i < n; i++) out.push(move(lerp(a, b, i / n), both.length ? both : [f])); return out; };
  for (const f of faces) {
    const ring = [], flat = []; f.p.forEach((a, i) => { const b = f.p[(i + 1) % f.p.length], q = along(a, b, f); ring.push(...q); q.forEach((_, k) => flat.push(lerp(a, b, k / q.length))); });
    const c = ring.reduce((s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length, s[2] + p[2] / ring.length], [0, 0, 0]);
    if (!f.raw) { const kind = f.n[1] > 0.8 ? top : f.n[1] < -0.8 ? bottom : side; for (let i = 0; i < ring.length; i++) S.tri(c, ring[i], ring[(i + 1) % ring.length], kind, f.n); continue; }
    if (f.p.length === 4 && slab) { // edge of a floor: rows show screed, concrete, the bars' level and the soffit
      const [a, b, d, e] = f.p, up = b[1] > a[1] || d[1] > a[1], L = Math.hypot(...sub(b, a)), n = Math.max(1, Math.round(L / edge)), rows = [0, 0.35, 0.72, 0.86, 1]; void up;
      const P = rows.map((t) => { const A = lerp(a, e, t), B = lerp(b, d, t), r = []; for (let i = 0; i <= n; i++) { const q = lerp(A, B, i / n); const end = i === 0 || i === n; const m = t === 0 || t === 1 ? (end ? move(q, on.get(key(q)) || [f]) : move(q, [f, faces[t === 1 ? 0 : 1]])) : (() => { const x = disp([q[0], q[1], q[2]]), k = end ? 1 : 1.25; return [q[0] + x[0] * k, q[1] + x[1] * 0.4, q[2] + x[2] * k]; })(); r.push(m); } return r; });
      for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < n; i++) { const kind = r === 3 ? FACE.SCREED : FACE.RAW; S.tri(P[r][i], P[r][i + 1], P[r + 1][i + 1], kind); S.tri(P[r][i], P[r + 1][i + 1], P[r + 1][i], kind); } continue;
    }
    if (f.p.length === 4) { const e1 = Math.hypot(...sub(f.p[1], f.p[0])), e2 = Math.hypot(...sub(f.p[2], f.p[1])); if (Math.min(e1, e2) < 0.3) { for (let i = 0; i < ring.length; i++) { const j = (i + 1) % ring.length; void j; } const k = e1 >= e2 ? 0 : 1, sides = [0, 1, 2, 3].map((q) => { const a = f.p[q], b = f.p[(q + 1) % 4]; return along(a, b, f); }), A = sides[k], B = sides[k + 2], end = (q) => sides[(q + 1) % 4][0], P = [...A, end(k)], Q = [...B, end(k + 2)].reverse(), n = Math.max(P.length, Q.length); for (let i = 0; i < n - 1; i++) { const a = P[Math.min(P.length - 1, i)], b = P[Math.min(P.length - 1, i + 1)], d = Q[Math.min(Q.length - 1, i)], e = Q[Math.min(Q.length - 1, i + 1)]; S.tri(a, b, e, FACE.RAW); S.tri(a, e, d, FACE.RAW); } continue; } }
    const rad = Math.max(...flat.map((p) => Math.hypot(...sub(p, c)))), n = Math.min(4, Math.max(1, Math.round(rad / (edge * 1.9)))); let prev = ring; for (let k = 1; k <= n; k++) { const t = k / n, cur = k === n ? null : flat.map((p, i) => { const h = Math.sin(i * 12.9898 + k * 78.233 + seed) * 43758.5453, j = h - Math.floor(h) - 0.5, next = flat[(i + 1) % flat.length], q = lerp(lerp(p, next, j * 0.9), c, Math.max(0.05, Math.min(0.95, t + (j * 0.9) / n))), d = disp(q); return [q[0] + d[0], q[1] + d[1], q[2] + d[2]]; }), m = ring.length, C = disp(c), cc = [c[0] + C[0], c[1] + C[1], c[2] + C[2]]; for (let i = 0; i < m; i++) { const j = (i + 1) % m; if (cur) { S.tri(prev[i], prev[j], cur[j], FACE.RAW); S.tri(prev[i], cur[j], cur[i], FACE.RAW); } else S.tri(prev[i], prev[j], cc, FACE.RAW); } prev = cur; }
  }
  return S;
}
/** Bars sticking out of a piece: paths (points) with radius, as rings that share their corners. */
export function rodMesh(paths, sides = 5) { const P = [], N = [], F = [], I = []; for (const { p, r } of paths) { const mm = Math.min(255, Math.round(r * 1e4)), base = F.length; let u = null; for (let i = 0; i < p.length; i++) { const t = unit(sub(p[Math.min(p.length - 1, i + 1)], p[Math.max(0, i - 1)])); if (!u) u = unit(cross(t, Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])); u = unit(sub(u, [t[0] * dot(u, t), t[1] * dot(u, t), t[2] * dot(u, t)])); const v = cross(t, u); for (let k = 0; k < sides; k++) { const a = (k / sides) * 6.2832, n = [0, 1, 2].map((q) => u[q] * Math.cos(a) + v[q] * Math.sin(a)); N.push(...n); P.push(p[i][0] + n[0] * r, p[i][1] + n[1] * r, p[i][2] + n[2] * r); F.push(mm); if (i) { const j = (k + 1) % sides, a0 = base + (i - 1) * sides, a1 = base + i * sides; I.push(a0 + k, a0 + j, a1 + j, a0 + k, a1 + j, a1 + k); } } } } return [P, N, F, Uint32Array.from(I)]; }

export function pieceMaterial(batched = true) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.94, metalness: 0, flatShading: true });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tC: { value: TEX.concrete }, tA: { value: TEX.aggregate }, tCar: { value: TEX.carpet }, tPl: { value: TEX.plaster } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFace; varying float vF; varying vec3 vQ; varying vec3 vNq; varying float vId;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vF = aFace; vQ = position; vNq = normal; vId = ' + (batched ? 'fract(getIndirectIndex(gl_DrawID) * 0.6180339)' : '0.37') + ';');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D tC, tA, tCar, tPl; varying float vF; varying vec3 vQ; varying vec3 vNq; varying float vId; float hgt = 0.0;
      float h1(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float vno(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0); return mix(mix(mix(h1(i), h1(i + e.yxx), f.x), mix(h1(i + e.xyx), h1(i + e.yyx), f.x), f.y), mix(mix(h1(i + e.xxy), h1(i + e.yxy), f.x), mix(h1(i + e.xyy), h1(i + e.yyy), f.x), f.y), f.z); }
      vec4 rocks(vec3 p) { vec3 i = floor(p), f = fract(p); float b = 9.0; vec3 id = vec3(0.0); for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 g = vec3(float(x), float(y), float(z)); float h = h1(i + g + 7.0), k = h1(i + g + 19.0), l = h1(i + g + 43.0); vec3 r = g + 0.15 + 0.7 * vec3(h, k, l) - f; float d = length(r) / (0.28 + 0.34 * k); if (d < b) { b = d; id = vec3(h, k, l); } } return vec4(id, b); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 a = abs(normalize(cross(dFdx(vQ), dFdy(vQ)) + 1e-9)), q = vQ + vId * 5.0; vec2 uv = a.y > 0.6 ? q.xz : a.x > a.z ? q.zy : q.xy; int k = int(vF + 0.5); vec3 c; float far = smoothstep(7.0, 26.0, length(vViewPosition));
        float lum = dot(texture2D(tC, uv * 0.35).rgb, vec3(0.333));
        if (k == 1) { vec4 st = far < 1.0 ? rocks(q * 30.0) : vec4(0.5, 0.5, 0.5, 1.1); float s1 = smoothstep(1.02, 0.9, st.w) * (1.0 - far); vec3 mo = vec3(0.555, 0.53, 0.485) * (0.76 + 0.36 * vno(q * 55.0)); vec3 ro = mix(vec3(0.37, 0.35, 0.325), vec3(0.58, 0.54, 0.48), st.x); ro = mix(ro, vec3(0.46, 0.37, 0.30), step(0.84, st.y)); c = mix(mo * 0.92, ro, s1 * 0.8); c = mix(c, vec3(0.53, 0.50, 0.45), 0.3) * (0.82 + 0.3 * vno(q * 5.0)); hgt = s1 * sqrt(max(0.0, 1.0 - st.w * st.w)) * 0.0028 + 0.005 * vno(q * 70.0) + 0.003 * vno(q * 160.0); }
        else if (k == 2) { vec2 g = uv / 0.33, e = abs(fract(g) - 0.5); float jo = smoothstep(0.485, 0.495, max(e.x, e.y)); vec3 t = mix(vec3(0.60, 0.57, 0.51), vec3(0.72, 0.69, 0.63), h1(vec3(floor(g), 2.0))); c = mix(t, vec3(0.36, 0.34, 0.31), jo); hgt = -0.002 * jo; }
        else if (k == 3) { c = vec3(0.36, 0.21, 0.16) * (0.35 + 4.5 * texture2D(tCar, uv * 0.9).rgb); }
        else if (k == 4) { c = diffuseColor.rgb * (0.62 + 0.18 * vno(q * 3.0) + 0.12 * texture2D(tPl, uv * 0.31).rgb / 0.74); }
        else if (k == 5) { vec2 g = uv / vec2(0.25, 0.14); g.x += 0.5 * mod(floor(g.y), 2.0); vec2 e = abs(fract(g) - 0.5); float jo = smoothstep(0.45, 0.48, max(e.x, e.y * 0.95)); c = mix(vec3(0.52, 0.27, 0.17) * (0.7 + 0.5 * h1(vec3(floor(g), 1.0))), vec3(0.55, 0.52, 0.47), jo); }
        else if (k == 6) c = vec3(0.50, 0.485, 0.45) * (0.8 + 0.3 * vno(q * 40.0));
        else { c = vec3(0.60, 0.585, 0.55) * (0.62 + 0.55 * lum) * (0.93 + 0.12 * vno(q * 2.3)) * vec3(0.716, 0.665, 0.552); float sc = smoothstep(0.62, 0.7, vno(q * 1.7) * 0.6 + vno(q * 7.0) * 0.3 + vno(q * 31.0) * 0.1); c = mix(c, vec3(0.47, 0.44, 0.39) * (0.6 + 0.6 * vno(q * 48.0)), sc * 0.75); hgt = -0.004 * sc; c *= 0.8 + 0.3 * vno(q * 0.8 + 3.0); }
        // the dust of the collapse lies on everything, thickest on upward faces
        diffuseColor.rgb = c; }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n { vec3 dx = dFdx(vViewPosition), dy = dFdy(vViewPosition), sx = -dx, sy = -dy, r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2)); }');
  };
  m.customProgramCacheKey = () => 'piece' + batched; return dusty(m, 0.2, 0.5);
}

/** Bars seen from afar stay at least about a pixel wide, or they would vanish. */
export const barPixel = { value: 0.0006 };
export function barMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: '#4b3c32', roughness: 0.7, metalness: 0.35 }); m.onBeforeCompile = (s) => { s.uniforms.uPx = barPixel; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFace; uniform float uPx; varying float vR;').replace('#include <project_vertex>', 'vec4 mv0 = modelViewMatrix * batchingMatrix * vec4(transformed, 1.0); transformed += normal * max(0.0, -mv0.z * uPx - aFace * 0.0001); vR = fract(sin(dot(floor(position * 9.0), vec3(12.9, 78.2, 37.7))) * 43758.5);\n#include <project_vertex>'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vR;').replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = mix(vec3(0.085, 0.07, 0.06), vec3(0.20, 0.10, 0.055), vR);'); }; m.customProgramCacheKey = () => 'bars'; return m;
}
/** Many different geometries, one draw call. */
class Batch {
  constructor(material, items, verts, index, group) { this.mesh = new THREE.BatchedMesh(items, verts, index, material); this.roomI = index; this.usedI = 0; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.perObjectFrustumCulled = true; this.mesh.sortObjects = false; group.add(this.mesh); this.room = verts; this.used = 0; }
  /** Corners that lie together and show the same surface are stored once. */
  add(S, color) {
    const m = S.p.length / 3; if (!m) return -1; const map = new Map(), P = [], N = [], F = [], I = new Uint32Array(m); for (let i = 0; i < m; i++) { const x = S.p[i * 3], y = S.p[i * 3 + 1], z = S.p[i * 3 + 2], k = ((Math.round(x * 512) * 73856093) ^ (Math.round(y * 512) * 19349663) ^ (Math.round(z * 512) * 83492791)) * 8 + (S.i[i] & 7); let j = map.get(k); if (j === undefined) { j = F.length; map.set(k, j); P.push(x, y, z); N.push(0, 0, 0); F.push(S.i[i]); } N[j * 3] += S.n[i * 3]; N[j * 3 + 1] += S.n[i * 3 + 1]; N[j * 3 + 2] += S.n[i * 3 + 2]; I[i] = j; }
    return this.put(P, N, F, I, color);
  }
  put(P, N, F, I, color) {
    const n = F.length; if (this.used + n > this.room || this.usedI + I.length > this.roomI) { this.full = (this.full || 0) + 1; return -1; } const g = new THREE.BufferGeometry(), nn = new Int8Array(n * 4), f = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { const l = 127 / (Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1); for (let k = 0; k < 3; k++) nn[i * 4 + k] = N[i * 3 + k] * l; f[i * 4] = F[i]; }
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 4, true)); g.setAttribute('aFace', new THREE.BufferAttribute(f, 4)); g.setIndex(new THREE.BufferAttribute(I, 1)); const id = this.mesh.addInstance(this.mesh.addGeometry(g)); this.used += n; this.usedI += I.length; if (color) this.mesh.setColorAt(id, color); return id;
  }
/** A finished shape with colours; smooth: neighbouring faces share their normals (cloth). */
  kit(k, smooth = false) {
    const g0 = k.geometry(), A = g0.attributes, m = A.position.count, map = new Map(), pick = [], N = [], I = new Uint32Array(m), q = (v, f) => Math.round(v * f); for (let i = 0; i < m; i++) { const p = A.position, n = A.normal, c = A.color, key = `${q(p.getX(i), 800)},${q(p.getY(i), 800)},${q(p.getZ(i), 800)},${q(c.getX(i), 99)},${q(c.getY(i), 99)}${smooth ? '' : `,${q(n.getX(i), 9)},${q(n.getY(i), 9)},${q(n.getZ(i), 9)}`}`; let j = map.get(key); if (j === undefined) { j = pick.length; map.set(key, j); pick.push(i); N.push(0, 0, 0); } N[j * 3] += n.getX(i); N[j * 3 + 1] += n.getY(i); N[j * 3 + 2] += n.getZ(i); I[i] = j; }
    const n = pick.length; if (this.used + n > this.room || this.usedI + m > this.roomI) { this.full = (this.full || 0) + 1; return -1; } const g = new THREE.BufferGeometry(); for (const name in A) { const a = A[name], out = new a.array.constructor(n * a.itemSize); pick.forEach((i, j) => { for (let c = 0; c < a.itemSize; c++) out[j * a.itemSize + c] = a.array[i * a.itemSize + c]; }); if (name === 'normal') for (let j = 0; j < n; j++) { const l = 1 / (Math.hypot(N[j * 3], N[j * 3 + 1], N[j * 3 + 2]) || 1); for (let c = 0; c < 3; c++) out[j * 3 + c] = N[j * 3 + c] * l; } g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize, a.normalized)); }
    g.setIndex(new THREE.BufferAttribute(I, 1)); const id = this.mesh.addInstance(this.mesh.addGeometry(g)); this.used += n; this.usedI += m; return id;
  }
}

/** A piece that has been through an impact has lost a few corners and lengths of edge. */
function chipped(faces, seed) { const r = rng(seed * 57 + 3), x = extent(faces), m = Math.min(...x.size), n = 4 + Math.floor(r() * 5); let f = faces; for (let i = 0; i < n; i++) { const k = Math.floor(r() * 3), v = [0, 1, 2].map((q) => (q === k ? (r() - 0.5) * 1.1 : (r() < 0.5 ? -1 : 1) * (0.6 + 0.5 * r()))), l = Math.hypot(...v), u = v.map((q) => q / l); let far = -1e9; for (const q of f) for (const p of q.p) far = Math.max(far, u[0] * p[0] + u[1] * p[1] + u[2] * p[2]); const g = clip(f, u, far - Math.min(0.24, m * (0.1 + 0.42 * r() * r()))); if (g.length > 3) f = g; } return f; }
const slabLook = (id) => ({ seed: id % 97, slab: true, amp: 0.075, edge: 0.2, top: id % 3 === 0 ? FACE.TILE : FACE.CARPET });
/** Cracked floors near the camera: they sag, and their cracks are the lines along which they will come apart. */
export class Floors {
  constructor(group, material) { this.group = new THREE.Group(); group.add(this.group); this.mat = material; this.near = new Map(); this.shape = new Map(); this.n = 0; }
  update(X, f, camera, nodes) {
    if (this.n++ % 8 === 0) { const c = camera.position, list = []; for (let p = 0; p < f.panel.length; p++) if (f.crack[p] > 30 && f.panel[p] !== 2) { const a = nodes[p][0] * 3, d = (X[a] - c.x) ** 2 + (X[a + 1] - c.y) ** 2 + (X[a + 2] - c.z) ** 2; if (d < 2500) list.push([d, p]); } list.sort((a, b) => a[0] - b[0]); const keep = new Set(list.slice(0, 36).map((q) => q[1])); for (const [p, m] of this.near) if (!keep.has(p)) { this.group.remove(m); m.geometry.dispose(); this.near.delete(p); } for (const p of keep) if (!this.near.has(p)) this.make(p); }
    const o = [0, 0, 0], q = [0, 0, 0]; for (const [p, m] of this.near) {
      const S = this.shape.get(p), { w, d } = panelInfo(p), c = []; for (const n of nodes[p]) c.push(X[n * 3], X[n * 3 + 1], X[n * 3 + 2]); const at = placer({ type: 'slab', c, w, d, sag: 0.16 * (f.crack[p] / 240) ** 2 }), P = m.geometry.attributes.position.array, N = m.geometry.attributes.normal.array;
      for (let i = 0; i < S.p.length; i += 3) { at(S.p[i], S.p[i + 1], S.p[i + 2], 0, o); at(S.p[i] + S.n[i] * 0.02, S.p[i + 1] + S.n[i + 1] * 0.02, S.p[i + 2] + S.n[i + 2] * 0.02, 0, q); for (let k = 0; k < 3; k++) { P[i + k] = o[k]; N[i + k] = (q[k] - o[k]) * 50; } } m.geometry.attributes.position.needsUpdate = m.geometry.attributes.normal.needsUpdate = true;
    }
  }
  make(p) {
    let S = this.shape.get(p); if (!S) { S = new Soup(); const { w, d } = panelInfo(p); for (const s of slabParts(p)) { const q = roughen(prism(s.poly, 0.2, s.raw), slabLook(p)); for (let i = 0; i < q.p.length; i++) { S.p.push(q.p[i]); S.n.push(q.n[i]); } for (const v of q.i) S.i.push(v); }
      const a = w / 2, b = d / 2, e = 0.25; for (const r of [[[-a, -b], [a, -b], [a, -b + e], [-a, -b + e]], [[-a, b - e], [a, b - e], [a, b], [-a, b]], [[-a, -b + e], [-a + e, -b + e], [-a + e, b - e], [-a, b - e]], [[a - e, -b + e], [a, -b + e], [a, b - e], [a - e, b - e]]]) { const q = roughen(prism(r, 0.198, [0, 0, 0, 0]), slabLook(p)); for (let i = 0; i < q.p.length; i++) { S.p.push(q.p[i]); S.n.push(q.n[i]); } for (const v of q.i) S.i.push(v); } this.shape.set(p, S); }
    const g = new THREE.BufferGeometry(), n = S.p.length / 3; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); const f = new Uint8Array(n * 4); S.i.forEach((v, i) => { f[i * 4] = v; }); g.setAttribute('aFace', new THREE.BufferAttribute(f, 4)); const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; this.group.add(m); this.near.set(p, m);
  }
}

const LOOK = { [MAT.PARTITION]: '#d9d2c2', [MAT.FACADE]: '#cfc8b8', [MAT.BALCONY]: '#c4bdae', [MAT.CORE]: '#c9c2b3' };
export class Pieces {
  constructor(app) {
    this.group = new THREE.Group(); this.app = app; this.roots = new Map(); this.list = new Map(); this.solid = new Batch(pieceMaterial(), 20000, 2200000, 9000000, this.group); this.bars = new Batch(barMaterial(), 20000, 1500000, 7500000, this.group); this.stuff = new Batch(surfaceMaterial({ side: THREE.DoubleSide, most: 0.34 }), 2200, 1100000, 4500000, this.group); this.wires = new Map(); this.drapes = new Map(); this.c = new THREE.Color(); this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.p = new THREE.Vector3(); this.one = new THREE.Vector3(1, 1, 1);
  }
  root(e) { this.roots.set(e.id, { ...e, at: placer(e.src, e.p0, e.q0), n: 0 }); }
  /** Builds the visible shape of a piece in its own axes. */
  add(e, look) {
    const R = this.roots.get(e.root); if (!R) return; if (e.mat === MAT.THING) { this.list.set(e.id, { id: -1, bar: -1, stuff: this.stuff.kit(thingKit(R.src.thing, e.size, e.id, look), ['mattress', 'curtain', 'sheet'].includes(R.src.thing)), e, R }); this.show(e.id, false); return; } let faces = unpack(e.poly); const seed = R.id % 97, slab = e.mat === MAT.SLAB, iq = [-R.q0[0], -R.q0[1], -R.q0[2], R.q0[3]], w = [0, 0, 0], turn = (v) => { const [x, y, z, k] = iq, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + k * tx + y * tz - z * ty, v[1] + k * ty + z * tx - x * tz, v[2] + k * tz + x * ty - y * tx]; }, place = (p) => { R.at(p[0], p[1], p[2], e.part, w); const l = turn([w[0] - R.p0[0], w[1] - R.p0[1], w[2] - R.p0[2]]); return [l[0] - e.off[0], l[1] - e.off[1], l[2] - e.off[2]]; };
    const wall = e.mat >= MAT.CORE, src = R.src, baked = src.type === 'rc' && !R.done?.has(e.part) ? this.app.members?.bake(src.raw, src.pose, e.part) : null; const hurt = !slab && !baked; if (src.type === 'rc') (R.done ||= new Set()).add(e.part);
    if (baked) { const T = (i) => { const a = turn([baked.p[i] - R.p0[0], baked.p[i + 1] - R.p0[1], baked.p[i + 2] - R.p0[2]]), n = turn([baked.n[i], baked.n[i + 1], baked.n[i + 2]]); for (let k = 0; k < 3; k++) { baked.p[i + k] = a[k] - e.off[k]; baked.n[i + k] = n[k]; } }; for (let i = 0; i < baked.p.length; i += 3) T(i); }
    if (hurt) faces = chipped(faces, e.id);
    const S = baked || roughen(faces, slab ? slabLook(R.src.p) : { seed, slab, amp: slab ? 0.075 : wall ? 0.03 : 0.045, edge: Math.max(0.15, 0.02 * Math.cbrt(e.size[0] * e.size[1] * e.size[2]) + 0.14), top: slab ? (R.id % 3 === 0 ? FACE.TILE : FACE.CARPET) : wall ? FACE.PAINT : FACE.CAST, side: wall ? FACE.PAINT : FACE.CAST, bottom: wall ? FACE.PAINT : FACE.CAST });
    if (!baked) for (let i = 0; i < S.p.length; i += 3) { const p = [S.p[i], S.p[i + 1], S.p[i + 2]], n = [S.n[i], S.n[i + 1], S.n[i + 2]], a = place(p), b = place([p[0] + n[0] * 0.02, p[1] + n[1] * 0.02, p[2] + n[2] * 0.02]), m = unit(sub(b, a)); S.p[i] = a[0]; S.p[i + 1] = a[1]; S.p[i + 2] = a[2]; S.n[i] = m[0]; S.n[i + 1] = m[1]; S.n[i + 2] = m[2]; }
    const color = this.c.set(wall ? (e.mat === MAT.FACADE ? look.wall : LOOK[e.mat]) : '#ffffff'), id = this.solid.add(S, color), paths = e.mat <= MAT.SLAB ? this.barsOf(e, R, faces, place) : [], bar = paths.length ? this.bars.put(...rodMesh(paths, slab ? 3 : 4)) : -1; R.n++; this.list.set(e.id, { id, bar, e }); this.show(e.id, false);
  }
  /** Bars that cross a broken face stick out of it: in rows from floors, as a bent bundle from members. */
  barsOf(e, R, faces, place) {
    const r = rng(e.id * 31 + 7), out = []; if (e.mat === MAT.SLAB) {
      for (const f of faces) { if (!f.raw || f.p.length !== 4) continue; const [a, b] = f.p, L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.min(16, Math.floor(L / 0.19)); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; if (r() < 0.3) continue; const y = r() < 0.6 ? -0.06 : 0.045, long = f.raw === 2 ? 0.2 + 0.9 * r() * r() : 0.12 + 0.6 * r() * r(), x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t, dx = (r() - 0.5) * 0.35, dy = -0.25 - 0.75 * r(), p = []; for (let k = -1; k <= 3; k++) { const s = Math.max(-0.2, (k / 3) * long); p.push(place([x + f.n[0] * s + dx * s * s, y + dy * 0.55 * Math.max(0, s) ** 2, z + f.n[2] * s - dx * s * s * 0.6])); } out.push({ p, r: 0.0055 }); } }
      return out; }
    const sec = this.app.bars?.(R.src.raw?.e); if (!sec) return out; const lo = Math.min(...faces.flatMap((f) => f.p.map((p) => p[0]))), hi = Math.max(...faces.flatMap((f) => f.p.map((p) => p[0])));
    for (const f of faces) { if (!f.raw || Math.abs(f.n[0]) < 0.3) continue; const sg = Math.sign(f.n[0]); for (const q of sec.bars) { const u = (f.d - f.n[1] * q.y - f.n[2] * q.z) / f.n[0]; if (u < lo - 0.02 || u > hi + 0.02 || !faces.every((g) => g === f || g.n[0] * u + g.n[1] * q.y + g.n[2] * q.z <= g.d + 0.03)) continue; const l = 0.12 + 0.75 * r() * r(), a = Math.hypot(q.y, q.z) || 1, by = (q.y / a) * 0.5 * r() + (r() - 0.5) * 0.4, bz = (q.z / a) * 0.5 * r() + (r() - 0.5) * 0.4, p = []; for (let k = -1; k <= 4; k++) { const s = Math.max(-0.15, (k / 4) * l), c = s > 0 ? s * s / l : 0; p.push(place([u + sg * s * (1 - 0.25 * Math.max(0, s / l)), q.y + by * c, q.z + bz * c])); } out.push({ p, r: q.d / 2 }); } }
    // ends that were torn out of a joint
    return out;
  }
  show(id, on) { const s = this.list.get(id); if (!s) return; if (s.id >= 0) this.solid.mesh.setVisibleAt(s.id, on); if (s.bar >= 0) this.bars.mesh.setVisibleAt(s.bar, on && !this.wires.get(id)?.on); if (s.stuff >= 0) this.stuff.mesh.setVisibleAt(s.stuff, on && !this.drapes.get(id)?.on); const W = this.wires.get(id), D = this.drapes.get(id); if (W) this.bars.mesh.setVisibleAt(W.k, on && W.on); if (D) this.stuff.mesh.setVisibleAt(D.k, on && D.on); s.on = on; }
  /** Final shapes: bars that have sagged onto the heap, cloth that lies on it. Shown from the moment they are reached. */
  mark(e) { const M = e.k === 'wires' ? this.wires : this.drapes; let q = M.get(e.id); if (!q) { const s = this.list.get(e.id); if (!s) return; q = { t: e.t, k: e.k === 'wires' ? this.bars.put(...rodMesh(e.list.map((w) => ({ r: w.d / 2, p: Array.from({ length: w.p.length / 3 }, (_, i) => [w.p[i * 3], w.p[i * 3 + 1], w.p[i * 3 + 2]]) })), 3)) : this.stuff.kit(soft(s.R.src.thing, s.e.size, e.id, e.h), true) }; if (q.k < 0) return; M.set(e.id, q); } q.on = true; const s = this.list.get(e.id); this.show(e.id, s.on); if (s.at) this.set(e.id, s.at, 0); }
  unmark() { for (const M of [this.wires, this.drapes]) for (const [id, q] of M) { q.on = false; const s = this.list.get(id); if (s) this.show(id, s.on); } }
  set(id, c, o) { const s = this.list.get(id); if (!s) return; this.m.compose(this.p.set(c[o], c[o + 1], c[o + 2]), this.q.set(c[o + 3], c[o + 4], c[o + 5], c[o + 6]), this.one); if (s.id >= 0) this.solid.mesh.setMatrixAt(s.id, this.m); if (s.bar >= 0) this.bars.mesh.setMatrixAt(s.bar, this.m); if (s.stuff >= 0) this.stuff.mesh.setMatrixAt(s.stuff, this.m); const W = this.wires.get(id), D = this.drapes.get(id); if (W) this.bars.mesh.setMatrixAt(W.k, this.m); if (D) this.stuff.mesh.setMatrixAt(D.k, this.m); (s.at ||= new Float32Array(7)).set(c.subarray(o, o + 7)); }
  dispose() { this.solid.mesh.dispose(); this.bars.mesh.dispose(); this.stuff.mesh.dispose(); }
}
