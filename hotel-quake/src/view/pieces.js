// Broken pieces: each one is built from its own cut outline, with rough broken faces, layered slab edges and torn bars.
// All of them share two draw calls (concrete and steel).
import { budget } from './budget.js';
import * as THREE from 'three';
import { unpack, clip, extent, measure } from '../physics/poly.js';
import { placer } from '../physics/place.js';
import { MAT, slabParts } from '../physics/shapes.js';
import { prism } from '../physics/poly.js';
import { panelInfo, PANELS_PER_FLOOR } from '../physics/building.js';
import { STAIR } from '../physics/stairs.js';
import { coarse, fine } from './rcfield.js';
import { rng } from '../physics/rng.js';
import { TEX, surfaceMaterial } from './materials.js';
import { dusty } from './dust.js';
import { thingKit, thingPlain, soft } from './things.js';
import { Swarm } from './swarm.js';
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** What a face shows: 0 cast concrete, 1 broken concrete, 2 tiles, 3 carpet, 4 painted plaster, 5 brick, 6 screed. */
export const FACE = { CAST: 0, RAW: 1, TILE: 2, CARPET: 3, PAINT: 4, BRICK: 5, SCREED: 6 };

export class Soup { // triangle soup with flat or given normals
  constructor() { this.p = []; this.n = []; this.i = []; }
  tri(a, b, c, face, n) { const m = n || unit(cross(sub(b, a), sub(c, a))); for (const v of [a, b, c]) { this.p.push(v[0], v[1], v[2]); this.n.push(m[0], m[1], m[2]); this.i.push(face); } }
}
/** Rough version of a convex outline. Points on a broken face move by a function of their place only, so neighbours match. */
export function roughen(faces, { amp = 0.045, edge = 0.13, seed = 0, top = FACE.CAST, bottom = FACE.CAST, side = FACE.CAST, slab = false, worn = 0 } = {}) {
  const S = new Soup(), o = [seed * 3.1, seed * 1.7, seed * 2.3], disp = (p) => { const x = p[0] + o[0], y = p[1] + o[1], z = p[2] + o[2], f = slab ? 0.35 : 1, k = 1.9; return [amp * (k * coarse(x, y * f, z) + 0.5 * fine(x, y, z)), amp * (slab ? 0.25 : 1) * (k * coarse(x + 0.37, y, z + 0.11) + 0.4 * fine(x, y + 0.3, z)), amp * (k * coarse(x + 0.71, y * f, z + 0.53) + 0.5 * fine(x + 0.2, y, z))]; };
  const key = (p) => `${p[0].toFixed(3)},${p[1].toFixed(3)},${p[2].toFixed(3)}`, on = new Map(); faces.forEach((f) => { for (const p of f.p) { const k = key(p); if (!on.has(k)) on.set(k, []); on.get(k).push(f); } });
  const move = (p, list) => { if (!list.some((f) => f.raw)) return p; let d = disp(p); for (const f of list) if (!f.raw) { const k = dot(d, f.n); d = [d[0] - k * f.n[0], d[1] - k * f.n[1], d[2] - k * f.n[2]]; } return [p[0] + d[0], p[1] + d[1], p[2] + d[2]]; };
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], along = (a, b, f) => { const A = on.get(key(a)) || [f], B = on.get(key(b)) || [f], both = A.filter((q) => B.includes(q)), L = Math.hypot(...sub(b, a)), rough = both.some((q) => q.raw), n = rough || (worn && both.length > 1) ? Math.max(1, Math.round(L / edge)) : 1, out = [inset(f, a, A)]; for (let i = 1; i < n; i++) out.push(inset(f, lerp(a, b, i / n), both.length ? both : [f])); return out; };
  // where two outside faces met there is no sharp edge any more: each face ends a little earlier, and broken concrete shows between them
  const wear = (p) => { const x = p[0] + o[0], y = p[1] + o[1], z = p[2] + o[2], a = 0.5 + 0.5 * Math.min(1, Math.max(-1, 2 * coarse(x * 0.8, y * 0.8, z * 0.8))), c = 0.5 + 0.5 * Math.min(1, Math.max(-1, 2 * coarse(x * 1.9 + 4.1, y * 1.9, z * 1.9 + 2.7))); return worn * (0.18 + 0.55 * c + 2.6 * a ** 5); };
  function inset(f, p, list) { const q = move(p, list); if (!worn || f.raw) return q; const w = wear(p), out = q.slice(); for (const g of list) { if (g === f || g.raw) continue; const c = f.n[0] * g.n[0] + f.n[1] * g.n[1] + f.n[2] * g.n[2], d = [f.n[0] * c - g.n[0], f.n[1] * c - g.n[1], f.n[2] * c - g.n[2]], l = Math.hypot(...d); if (l < 0.3) continue; for (let k = 0; k < 3; k++) out[k] += (d[k] / l) * w; } return out; }
  if (worn) { const facing = (a, b, c, n) => { const m = cross(sub(b, a), sub(c, a)); if (dot(m, n) >= 0) S.tri(a, b, c, FACE.RAW); else S.tri(a, c, b, FACE.RAW); }, near = (F) => unit(F.reduce((s, g) => [s[0] + g.n[0], s[1] + g.n[1], s[2] + g.n[2]], [0, 0, 0])), done = new Set();
    for (const f of faces) { if (f.raw) continue; f.p.forEach((a, i) => { const b = f.p[(i + 1) % f.p.length], A = on.get(key(a)), B = on.get(key(b)), both = A.filter((q) => B.includes(q)), g = both.find((q) => q !== f && !q.raw); if (!g || both.length !== 2) return; const id = [key(a), key(b)].sort().join('|'); if (done.has(id)) return; done.add(id); const L = Math.hypot(...sub(b, a)), n = Math.max(1, Math.round(L / edge)), N = near([f, g]), at = (k) => (k === 0 ? [a, A] : k === n ? [b, B] : [lerp(a, b, k / n), both]); let p0 = null, p1 = null; for (let k = 0; k <= n; k++) { const [p, l] = at(k), q0 = inset(f, p, l), q1 = inset(g, p, l); if (p0) { facing(p0, q0, q1, N); facing(p0, q1, p1, N); } p0 = q0; p1 = q1; } }); }
    for (const [, L] of on) { const F = L.filter((g) => !g.raw); if (F.length < 2 || L.length < 3) continue; const p = L[0].p.find((q) => on.get(key(q)) === L); if (!p) continue; const Q = F.map((g) => inset(g, p, L)), N = near(L); if (F.length < L.length) Q.push(move(p, L)); for (let i = 1; i + 1 < Q.length; i++) facing(Q[0], Q[i], Q[i + 1], N); } }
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
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${batched ? 'varying vec3 vPaint;' : 'attribute float aFace;'} varying float vF; varying vec3 vQ; varying vec3 vNq; varying float vId;`).replace('#include <begin_vertex>', '#include <begin_vertex>\n ' + (batched ? 'vF = aTag.x; vPaint = aTag.yzw * aTag.yzw / 65025.0;' : 'vF = aFace;') + ' vQ = position; vNq = normal; vId = ' + (batched ? 'fract(aSlot * 0.6180339)' : '0.37') + ';');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      ${batched ? 'varying vec3 vPaint;' : ''} uniform sampler2D tC, tA, tCar, tPl; varying float vF; varying vec3 vQ; varying vec3 vNq; varying float vId; float hgt = 0.0;
      float h1(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float vno(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0); return mix(mix(mix(h1(i), h1(i + e.yxx), f.x), mix(h1(i + e.xyx), h1(i + e.yyx), f.x), f.y), mix(mix(h1(i + e.xxy), h1(i + e.yxy), f.x), mix(h1(i + e.xyy), h1(i + e.yyy), f.x), f.y), f.z); }
      vec4 rocks(vec3 p) { vec3 i = floor(p), f = fract(p); float b = 9.0; vec3 id = vec3(0.0); for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 g = vec3(float(x), float(y), float(z)); float h = h1(i + g + 7.0), k = h1(i + g + 19.0), l = h1(i + g + 43.0); vec3 r = g + 0.15 + 0.7 * vec3(h, k, l) - f; float d = length(r) / (0.28 + 0.34 * k); if (d < b) { b = d; id = vec3(h, k, l); } } return vec4(id, b); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      ${batched ? 'diffuseColor.rgb *= vPaint;' : ''} { vec3 a = abs(normalize(cross(dFdx(vQ), dFdy(vQ)) + 1e-9)), q = vQ + vId * 5.0; vec2 uv = a.y > 0.6 ? q.xz : a.x > a.z ? q.zy : q.xy; int k = int(vF + 0.5); vec3 c; float far = smoothstep(7.0, 26.0, length(vViewPosition));
        float lum = dot(texture2D(tC, uv * 0.35).rgb, vec3(0.333));
        if (k == 1) { vec4 st = far < 1.0 ? rocks(q * 30.0) : vec4(0.5, 0.5, 0.5, 1.1); float s1 = smoothstep(1.02, 0.9, st.w) * (1.0 - far); vec3 mo = vec3(0.555, 0.53, 0.485) * (0.76 + 0.36 * vno(q * 55.0)); vec3 ro = mix(vec3(0.37, 0.35, 0.325), vec3(0.58, 0.54, 0.48), st.x); ro = mix(ro, vec3(0.46, 0.37, 0.30), step(0.84, st.y)); c = mix(mo * 0.92, ro, s1 * 0.8); c = mix(c, vec3(0.53, 0.50, 0.45), 0.3) * (0.82 + 0.3 * vno(q * 5.0)); hgt = s1 * sqrt(max(0.0, 1.0 - st.w * st.w)) * 0.0028 + 0.005 * vno(q * 70.0) + 0.003 * vno(q * 160.0); }
        else if (k == 2) { vec2 g = uv / 0.33, e = abs(fract(g) - 0.5); float jo = smoothstep(0.485, 0.495, max(e.x, e.y)); vec3 t = mix(vec3(0.60, 0.57, 0.51), vec3(0.72, 0.69, 0.63), h1(vec3(floor(g), 2.0))); c = mix(t, vec3(0.36, 0.34, 0.31), jo); hgt = -0.002 * jo; }
        else if (k == 3) { c = vec3(0.36, 0.21, 0.16) * (0.35 + 4.5 * texture2D(tCar, uv * 0.9).rgb); }
        else if (k == 4) { c = diffuseColor.rgb * (0.62 + 0.18 * vno(q * 3.0) + 0.12 * texture2D(tPl, uv * 0.31).rgb / 0.74); }
        else if (k == 5) { vec2 g = uv / vec2(0.25, 0.14); g.x += 0.5 * mod(floor(g.y), 2.0); vec2 e = abs(fract(g) - 0.5); float jo = smoothstep(0.45, 0.48, max(e.x, e.y * 0.95)); c = mix(vec3(0.52, 0.27, 0.17) * (0.7 + 0.5 * h1(vec3(floor(g), 1.0))), vec3(0.55, 0.52, 0.47), jo); }
        else if (k == 6) c = vec3(0.50, 0.485, 0.45) * (0.8 + 0.3 * vno(q * 40.0));
        else { c = vec3(0.60, 0.585, 0.55) * (0.62 + 0.55 * lum) * (0.93 + 0.12 * vno(q * 2.3)) * vec3(0.716, 0.665, 0.552); float sc = smoothstep(0.62, 0.7, vno(q * 1.7) * 0.6 + vno(q * 7.0) * 0.3 + vno(q * 31.0) * 0.1); c = mix(c, vec3(0.47, 0.44, 0.39) * (0.6 + 0.6 * vno(q * 48.0)), sc * 0.75); hgt = -0.004 * sc; c *= 0.8 + 0.3 * vno(q * 0.8 + 3.0);  c *= diffuseColor.rgb; }
        // the dust of the collapse lies on everything, thickest on upward faces
        diffuseColor.rgb = c; }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n { vec3 dx = dFdx(vViewPosition), dy = dFdy(vViewPosition), sx = -dx, sy = -dy, r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2)); }');
  };
  m.customProgramCacheKey = () => 'piece' + batched; return dusty(m, 0.2, 0.5);
}

/** Bars seen from afar stay at least about a pixel wide, or they would vanish. */
export const barPixel = { value: 0.0006 };
export function barMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: '#4b3c32', roughness: 0.7, metalness: 0.35 }); m.onBeforeCompile = (s) => { s.uniforms.uPx = barPixel; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uPx; varying float vR;').replace('#include <project_vertex>', 'vec4 mv0 = modelViewMatrix * vec4(transformed, 1.0); transformed += objectNormal * max(0.0, -mv0.z * uPx - aTag.x * 0.0001); vR = fract(sin(dot(floor(position * 9.0), vec3(12.9, 78.2, 37.7))) * 43758.5);\n#include <project_vertex>'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vR;').replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = mix(vec3(0.085, 0.07, 0.06), vec3(0.20, 0.10, 0.055), vR);'); }; m.customProgramCacheKey = () => 'bars'; return m;
}
/** The material of rooms and street, with colour and kind of surface from the tag. */
function stuffMaterial() {
  const m = surfaceMaterial({ side: THREE.DoubleSide, most: 0.34 }), old = m.onBeforeCompile, key = m.customProgramCacheKey?.bind(m); m.vertexColors = false; m.onBeforeCompile = (s, r) => { old.call(m, s, r); s.vertexShader = s.vertexShader.replace('attribute float surf;', 'varying vec3 vPaint;').replace('vSurf = surf;', 'vSurf = aTag.x; vPaint = aTag.yzw * aTag.yzw / 65025.0;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPaint;').replace('#include <color_fragment>', 'diffuseColor.rgb *= vPaint;\n#include <color_fragment>'); }; m.customProgramCacheKey = () => 'stuff' + (key ? key() : ''); return m;
}
/** Corners that lie together and show the same surface are stored once. */
function weld(S, paint) {
  const m = S.p.length / 3, map = new Map(), P = [], N = [], T = [], I = new Uint32Array(m); for (let i = 0; i < m; i++) { const x = S.p[i * 3], y = S.p[i * 3 + 1], z = S.p[i * 3 + 2], k = ((Math.round(x * 512) * 73856093) ^ (Math.round(y * 512) * 19349663) ^ (Math.round(z * 512) * 83492791)) * 8 + (S.i[i] & 7); let j = map.get(k); if (j === undefined) { j = P.length / 3; map.set(k, j); P.push(x, y, z); N.push(0, 0, 0); T.push(S.i[i], paint[0], paint[1], paint[2]); } N[j * 3] += S.n[i * 3]; N[j * 3 + 1] += S.n[i * 3 + 1]; N[j * 3 + 2] += S.n[i * 3 + 2]; I[i] = j; }
  return [P, N, T, I];
}
/** A finished shape with colours; smooth: neighbouring faces share their normals (cloth). */
function weldKit(k, smooth = false) {
  const m = k.p.length / 3, map = new Map(), P = [], N = [], T = [], I = new Uint32Array(m), q = (v, f) => Math.round(v * f); for (let i = 0; i < m; i++) { const o = i * 3, key = `${q(k.p[o], 800)},${q(k.p[o + 1], 800)},${q(k.p[o + 2], 800)},${q(k.c[o], 99)},${q(k.c[o + 1], 99)}${smooth ? '' : `,${q(k.n[o], 9)},${q(k.n[o + 1], 9)},${q(k.n[o + 2], 9)}`}`; let j = map.get(key); if (j === undefined) { j = P.length / 3; map.set(key, j); P.push(k.p[o], k.p[o + 1], k.p[o + 2]); N.push(0, 0, 0); T.push(k.s[i], Math.sqrt(k.c[o]) * 255, Math.sqrt(k.c[o + 1]) * 255, Math.sqrt(k.c[o + 2]) * 255); } for (let c = 0; c < 3; c++) N[j * 3 + c] += k.n[o + c]; I[i] = j; }
  return [P, N, T, I];
}

/** A piece that has been through an impact has lost a few corners and lengths of edge. */
function chipped(faces, seed) { const r = rng(seed * 57 + 3), x = extent(faces), m = Math.min(...x.size), n = 4 + Math.floor(r() * 5); let f = faces; for (let i = 0; i < n; i++) { const k = Math.floor(r() * 3), v = [0, 1, 2].map((q) => (q === k ? (r() - 0.5) * 1.1 : (r() < 0.5 ? -1 : 1) * (0.6 + 0.5 * r()))), l = Math.hypot(...v), u = v.map((q) => q / l); let far = -1e9; for (const q of f) for (const p of q.p) far = Math.max(far, u[0] * p[0] + u[1] * p[1] + u[2] * p[2]); const g = clip(f, u, far - Math.min(0.24, m * (0.1 + 0.42 * r() * r()))); if (g.length > 3) f = g; } return f; }
const slabLook = (id) => ({ seed: id % 97, slab: true, amp: 0.075, edge: 0.2, top: id % 3 === 0 ? FACE.TILE : FACE.CARPET });
/** Cracked floors near the camera: they sag, and their cracks are the lines along which they will come apart. */
export class Floors {
  constructor(group, material) { this.group = new THREE.Group(); group.add(this.group); this.mat = material; this.near = new Map(); this.shape = new Map(); this.n = 0; }
  update(X, f, camera, nodes) {
    if (this.n++ % 8 === 0) { const c = camera.position, list = []; for (let p = 0; p < f.panel.length; p++) if (f.crack[p] > 30 && f.panel[p] !== 2 && !(STAIR && p % PANELS_PER_FLOOR === STAIR.panel)) { const a = nodes[p][0] * 3, d = (X[a] - c.x) ** 2 + (X[a + 1] - c.y) ** 2 + (X[a + 2] - c.z) ** 2; if (d < 2500) list.push([d, p]); } list.sort((a, b) => a[0] - b[0]); const keep = new Set(list.slice(0, 36).map((q) => q[1])); for (const [p, m] of this.near) if (!keep.has(p)) { this.group.remove(m); m.geometry.dispose(); this.near.delete(p); } this.want = [...keep].filter((p) => !this.near.has(p)); } if (this.want?.length && (this.exact || !budget.over())) do this.make(this.want.shift()); while (this.exact && this.want.length);
    const o = [0, 0, 0], q = [0, 0, 0], t0 = performance.now(), all = [...this.near], from = (this.turn = (this.turn || 0) + 1) % (all.length || 1); for (let z = 0; z < all.length; z++) { const [p, m] = all[(z + from) % all.length]; {
      // bent anew only when its corners have moved against each other; carried along when there is no time for that now
      const V = [], mid = [0, 0, 0]; for (const n of nodes[p]) for (let k = 0; k < 3; k++) mid[k] += X[n * 3 + k] / 4; for (const n of nodes[p]) for (let k = 0; k < 3; k++) V.push(X[n * 3 + k] - mid[k]); V.push(f.crack[p] * 0.002); const c = camera.position, tol = 0.0012 + 0.0007 * Math.hypot(mid[0] - c.x, mid[1] - c.y, mid[2] - c.z); let far = !m.was; if (m.was) for (let k = 0; k < V.length && !far; k++) if (Math.abs(V[k] - m.was[k]) > tol) far = true; if (m.was && (!far || (!this.exact && performance.now() - t0 > 2.5))) { m.position.set(mid[0] - m.at[0], mid[1] - m.at[1], mid[2] - m.at[2]); continue; } m.was = V; m.at = mid; m.position.set(0, 0, 0); }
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

const LOOK = { [MAT.PARTITION]: '#d9d2c2', [MAT.FACADE]: '#cfc8b8', [MAT.BALCONY]: '#c4bdae', [MAT.CORE]: '#c9c2b3' }, CLOTH = new Set(['mattress', 'curtain', 'sheet']), METAL = new Set(['frame', 'rail', 'sheet', 'pipe']);
const CAST = ['#ffffff', '#efe6d6', '#dfdcd4', '#f6ead4', '#d3cec4', '#e6e9ea', '#ffffff', '#ead9c0'].map((c) => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; });      // no two mixes of concrete are the same grey
/** How large a piece has to look, in pixels, before it gets broken edges (1) and its finest shape (0); and the share of the triangles for each kind. */
const SEEN = [430, 60], SHARE = { solid: 0.68, stuff: 0.14, bars: 0.18 };
export class Pieces {
  constructor(app) {
    this.group = new THREE.Group(); this.app = app; this.roots = new Map(); this.list = new Map(); this.c = new THREE.Color(); this.queue = []; this.frame = 0; this.wait = 0; this.look = null; this.eye = new THREE.Vector3(1e9, 0, 0); this.dir = new THREE.Vector3(); this.limit = 700000; this.count = { solid: 0, stuff: 0, bars: 0 };
    const k = app.small ? 0.12 : 1; this.solid = new Swarm(pieceMaterial(), { slots: 60000 * k, verts: 2200000 * k, index: 6600000 * k, draw: 4200000 * k, shade: 900000 * k }, this.group); this.bars = new Swarm(barMaterial(), { slots: 24000 * k, verts: 700000 * k, index: 3000000 * k, draw: 1200000 * k, shade: 300000 * k }, this.group); this.stuff = new Swarm(stuffMaterial(), { slots: 6000 * k, verts: 900000 * k, index: 2400000 * k, draw: 900000 * k, shade: 90000 * k }, this.group);
  }
  root(e) { this.roots.set(e.id, { ...e, at: placer(e.src, e.p0, e.q0), n: 0 }); }
  add(e, look) {
    const R = this.roots.get(e.root); if (!R) return; const thing = e.mat === MAT.THING, kind = thing ? this.stuff : this.solid, slot = kind.slot(); this.look = look; const s = { uid: e.id, e, R, thing, kind, slot, bslot: -1, size: Math.max(...e.size), r: Math.hypot(...e.size) / 2, on: false, at: null, L: [null, null, null], bar: null, marks: [], first: R.src.type === 'rc' && !(R.done ||= new Set()).has(e.part), W: null, D: null }; if (R.src.type === 'rc') R.done.add(e.part); this.list.set(e.id, s); this.build(s, 2);
  }
  /** From the undamaged part to the axes of the piece. */
  placeOf(s) { const { e, R } = s, iq = [-R.q0[0], -R.q0[1], -R.q0[2], R.q0[3]], w = [0, 0, 0], turn = (v) => { const [x, y, z, k] = iq, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + k * tx + y * tz - z * ty, v[1] + k * ty + z * tx - x * tz, v[2] + k * tz + x * ty - y * tx]; }; return { turn, place: (p) => { R.at(p[0], p[1], p[2], e.part, w); const l = turn([w[0] - R.p0[0], w[1] - R.p0[1], w[2] - R.p0[2]]); return [l[0] - e.off[0], l[1] - e.off[1], l[2] - e.off[2]]; } }; }
  kinds(s) { const slab = s.e.mat === MAT.SLAB, wall = s.e.mat >= MAT.CORE; return { slab, wall, top: slab ? [FACE.TILE, FACE.CARPET, FACE.SCREED, FACE.TILE, FACE.CARPET, FACE.CAST][s.R.id % 6] : wall ? FACE.PAINT : FACE.CAST, side: wall ? FACE.PAINT : FACE.CAST, bottom: wall ? FACE.PAINT : FACE.CAST }; }
  paint(s) { const { e } = s; this.c.set(e.mat >= MAT.CORE ? (e.mat === MAT.FACADE ? this.look.wall : LOOK[e.mat]) : '#ffffff'); if (e.mat < MAT.CORE) { const q = CAST[(s.R.id * 7) % CAST.length], v = 0.86 + 0.2 * ((s.R.id * 0.618) % 1); return q.map((c) => Math.min(255, Math.sqrt(c * v) * 255)); } return [this.c.r, this.c.g, this.c.b].map((v) => Math.sqrt(v) * 255); }
  /** Makes the shape for one level of detail: 2 the plain outline, 1 broken edges, 0 everything. */
  build(s, level) {
    const { e, R } = s; if (s.L[level]) return true; if (s.thing) { const cloth = CLOTH.has(R.src.thing), k = level === 2 ? thingPlain(R.src.thing, e.size, e.id, this.look) : thingKit(R.src.thing, e.size, e.id, this.look, e.bent); s.L[level] = this.stuff.add(s.slot, ...weldKit(k, cloth && level < 2)); return !!s.L[level]; }
    const { turn, place } = this.placeOf(s), K = this.kinds(s), paint = this.paint(s); let faces = s.faces ||= unpack(e.poly);
    if (level === 2) { const P = [], N = [], T = [], I = [], put = [], o = [0, 0, 0]; for (const f of faces) { const kind = f.raw ? FACE.RAW : f.n[1] > 0.8 ? K.top : f.n[1] < -0.8 ? K.bottom : K.side, ring = f.p.map((p) => { for (const q of put) if (q.kind === kind && Math.abs(q.p[0] - p[0]) + Math.abs(q.p[1] - p[1]) + Math.abs(q.p[2] - p[2]) < 2e-3) return q.i; const l = place(p), i = P.length / 3; P.push(l[0], l[1], l[2]); N.push(l[0], l[1], l[2]); T.push(kind, paint[0], paint[1], paint[2]); put.push({ p, kind, i }); return i; }); for (let i = 1; i + 1 < ring.length; i++) I.push(ring[0], ring[i], ring[i + 1]); } void o; s.L[2] = this.solid.add(s.slot, P, N, T, I); return !!s.L[2]; }
    const baked = level === 0 && s.first && R.src.type === 'rc' ? this.app.members?.bake(R.src.raw, R.src.pose, e.part) : null; let S;
    if (baked) { S = baked; for (let i = 0; i < S.p.length; i += 3) { const a = turn([S.p[i] - R.p0[0], S.p[i + 1] - R.p0[1], S.p[i + 2] - R.p0[2]]), n = turn([S.n[i], S.n[i + 1], S.n[i + 2]]); for (let k = 0; k < 3; k++) { S.p[i + k] = a[k] - e.off[k]; S.n[i + k] = n[k]; } } }
    else {
      const v = Math.cbrt(e.size[0] * e.size[1] * e.size[2]), fineEdge = Math.max(0.15, 0.02 * v + 0.14), opt = { seed: R.id % 97, slab: K.slab, amp: K.slab ? 0.075 : K.wall ? 0.03 : 0.045, edge: level === 0 ? (K.slab ? 0.2 : fineEdge) : Math.max(0.3, Math.min(0.55, s.size * 0.24)), top: K.top, side: K.side, bottom: K.bottom, worn: K.wall ? 0.022 : 0.045 }; if (!s.whole) faces = s.chips ||= chipped(faces, e.id);
      S = new Soup(); const { parts, bend } = this.cracked(s, faces); parts.forEach((f, i) => { const q = roughen(f, opt); for (let k = 0; k < q.p.length; k += 3) { const p = bend([q.p[k], q.p[k + 1], q.p[k + 2]], i), n = [q.n[k], q.n[k + 1], q.n[k + 2]], a = place(p), b = place([p[0] + n[0] * 0.02, p[1] + n[1] * 0.02, p[2] + n[2] * 0.02]); S.p.push(...a); S.n.push(...unit(sub(b, a))); } for (const k of q.i) S.i.push(k); });
    }
    s.L[level] = this.solid.add(s.slot, ...weld(S, paint)); return !!s.L[level];
  }
  /** A piece that cracked but did not fall apart: open cracks, and a slight fold at each of them. */
  cracked(s, faces) {
    if (!s.marks.length) return { parts: [faces], bend: (p) => p }; const x = extent(faces), M = s.marks.slice(0, 6).map((m) => { const n = m.n, a = [0, 1, 2].reduce((k, q) => (Math.abs(n[q]) > Math.abs(n[k]) ? q : k), 0), c = [0, 1, 2].map((k) => (x.lo[k] + x.hi[k]) / 2); return { ...m, a, at: (m.d - n[(a + 1) % 3] * c[(a + 1) % 3] - n[(a + 2) % 3] * c[(a + 2) % 3]) / n[a] }; }); let parts = [faces];
    for (const m of M) { const next = []; for (const f of parts) { const A = clip(f, m.n, m.d), B = clip(f, m.n.map((v) => -v), -m.d); if (A.length > 3 && B.length > 3 && A !== f && B !== f) next.push(A, B); else next.push(f); } parts = next; }
    // folds, shared out so that the ends of the piece stay where the solver has them
    const thin = [0, 1, 2].reduce((k, q) => (x.size[q] < x.size[k] ? q : k), 0), v = s.e.mat === MAT.SLAB || s.e.mat === MAT.BEAM ? 1 : thin, folds = [0, 1, 2].map((a) => { const L = M.filter((m) => m.a === a && a !== v).sort((p, q) => p.at - q.at), n = L.length; if (!n) return null; const turn = Math.min(0.05, 0.22 / (n * Math.max(1, x.size[a]))), w = (u) => L.reduce((t, m) => t + turn * Math.max(0, u - m.at), 0), end = w(x.hi[a]); return { L, w, k: end / x.size[a], lo: x.lo[a] }; });
    const mid = parts.map((f) => measure(f).c); return { parts, bend: (p, i) => { const o = p.slice(); for (let a = 0; a < 3; a++) { const f = folds[a]; if (!f) continue; o[v] += f.w(p[a]) - f.k * (p[a] - f.lo); const c = mid[i][a]; let g = 0; for (const m of f.L) g += c > m.at ? 0.5 : -0.5; o[a] += g * 0.011; } return o; } };
  }
  /** Bars that stick out of broken faces. */
  buildBars(s) { if (s.bar || s.noBars || s.thing || s.e.mat > MAT.SLAB) return; const { place } = this.placeOf(s), paths = this.barsOf(s.e, s.R, s.faces ||= unpack(s.e.poly), place); if (!paths.length) { s.noBars = true; return; } if (!this.barSlot(s)) return; s.bar = this.bars.add(s.bslot, ...rodMesh(paths, 3)); }
  barSlot(s) { if (s.bslot < 0) { s.bslot = this.bars.slot(); if (s.bslot >= 0 && s.at && s.on) this.bars.set(s.bslot, s.at, 0); } return s.bslot >= 0; }
  /** Bars that cross a broken face stick out of it: in rows from floors, as a bent bundle from members. */
  barsOf(e, R, faces, place) {
    const r = rng(e.id * 31 + 7), out = []; if (e.mat === MAT.SLAB) {
      for (const f of faces) { if (!f.raw || f.p.length !== 4) continue; const [a, b] = f.p, L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.min(16, Math.floor(L / 0.19)); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; if (r() < 0.3) continue; const y = r() < 0.6 ? -0.06 : 0.045, long = f.raw === 2 ? 0.2 + 0.9 * r() * r() : 0.12 + 0.6 * r() * r(), x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t, dx = (r() - 0.5) * 0.35, dy = -0.25 - 0.75 * r(), p = []; for (let k = -1; k <= 3; k++) { const s = Math.max(-0.2, (k / 3) * long); p.push(place([x + f.n[0] * s + dx * s * s, y + dy * 0.55 * Math.max(0, s) ** 2, z + f.n[2] * s - dx * s * s * 0.6])); } out.push({ p, r: 0.0055 }); } }
      return out; }
    const sec = R.src.bars ? { bars: R.src.bars } : this.app.bars?.(R.src.raw?.e); if (!sec) return out; const lo = Math.min(...faces.flatMap((f) => f.p.map((p) => p[0]))), hi = Math.max(...faces.flatMap((f) => f.p.map((p) => p[0])));
    for (const f of faces) { if (!f.raw || Math.abs(f.n[0]) < 0.3) continue; const sg = Math.sign(f.n[0]); for (const q of sec.bars) { const u = (f.d - f.n[1] * q.y - f.n[2] * q.z) / f.n[0]; if (u < lo - 0.02 || u > hi + 0.02 || !faces.every((g) => g === f || g.n[0] * u + g.n[1] * q.y + g.n[2] * q.z <= g.d + 0.03)) continue; const l = 0.12 + 0.75 * r() * r(), a = Math.hypot(q.y, q.z) || 1, by = (q.y / a) * 0.5 * r() + (r() - 0.5) * 0.4, bz = (q.z / a) * 0.5 * r() + (r() - 0.5) * 0.4, p = []; for (let k = -1; k <= 4; k++) { const s = Math.max(-0.15, (k / 4) * l), c = s > 0 ? s * s / l : 0; p.push(place([u + sg * s * (1 - 0.25 * Math.max(0, s / l)), q.y + by * c, q.z + bz * c])); } out.push({ p, r: q.d / 2 }); } }
    // ends that were torn out of a joint
    return out;
  }
  show(id, on) {
    const s = this.list.get(id); if (!s) return; if (on !== s.on) { if (on) { this.fresh(s); this.wait = Math.min(this.wait, 6); } else { s.kind.hide(s.slot); if (s.bslot >= 0) this.bars.hide(s.bslot); } } s.on = on;
  }
  /** A piece that has just appeared joins the end of the list; the next refresh gives it its place and detail. */
  fresh(s) { const c = s.L[1] || s.L[2]; if (c && s.shownAt !== this.frame) { s.kind.show(c); if (s.size > 0.7) s.kind.cast(s.L[2] || c); s.shownAt = this.frame; } }
  /** Final shapes: bars that have sagged onto the heap, cloth that lies on it, cracks. Shown from the moment they are reached. */
  mark(e, now = false) {
    const s = this.list.get(e.id); if (!s) return;
    if (e.k === 'squash') { s.size0 ||= s.e.size; const lost = e.size.reduce((t, v, k) => t + (s.size0[k] - v) / Math.max(0.3, s.size0[k]), 0); s.e = METAL.has(s.R.src.thing) ? { ...s.e, bent: Math.min(3, lost) } : { ...s.e, size: e.size }; /* light metal keeps its length and buckles */ s.squash = true; this.stale(s); if (s.L[2]) { this.old ||= []; this.old.push([s.kind, s.L[2]]); s.L[2] = null; this.build(s, 2); } return; }
    if (e.k === 'crackline') { s.marks.push({ n: e.n, d: e.d }); this.stale(s); return; }
    if (!now) { (this.later ||= []).push(e); return; }      /* bent bars and draped cloth are shaped a few per picture */
    if (e.k === 'wires') { if (!this.barSlot(s)) return; if (!s.W || s.W.t !== e.t) { const c = this.bars.add(s.bslot, ...rodMesh(e.list.map((w) => ({ r: w.d / 2, p: Array.from({ length: w.p.length / 3 }, (_, i) => [w.p[i * 3], w.p[i * 3 + 1], w.p[i * 3 + 2]]) })), 3)); if (c) s.W = { t: e.t, c }; } if (s.W) s.W.on = true; }
    else if (!s.D) { const c = this.stuff.add(s.slot, ...weldKit(soft(s.R.src.thing, s.e.size, e.id, e.h), true)); if (c) s.D = { c, on: true }; } else s.D.on = true;
    this.wait = Math.min(this.wait, 4);
  }
  /** Its broken shape has changed: made anew when it is needed. */
  stale(s) { for (const l of [0, 1]) if (s.L[l]) { this.old ||= []; this.old.push([s.kind, s.L[l]]); s.L[l] = null; } this.wait = Math.min(this.wait, 4); }
  unmark() { this.later = []; for (const s of this.list.values()) { if (s.W) s.W.on = false; if (s.D) s.D.on = false; if (s.squash) { s.e = { ...s.e, size: s.size0, bent: 0 }; s.squash = false; this.stale(s); if (s.L[2]) { this.old ||= []; this.old.push([s.kind, s.L[2]]); s.L[2] = null; this.build(s, 2); } } if (s.marks.length) { s.marks = []; this.stale(s); } } this.wait = 0; }
  set(id, c, o) { const s = this.list.get(id); if (!s) return; s.kind.set(s.slot, c, o); if (s.bslot >= 0) this.bars.set(s.bslot, c, o); (s.at ||= new Float32Array(7)).set(c.subarray(o, o + 7)); }
  /** Once per picture: sends what moved; now and then chooses anew what is drawn and how finely, within the limit of triangles. */
  update(camera, height, limit, force = false) {
    this.frame++; const C = camera.position, d = camera.getWorldDirection(this.dir), turned = this.was ? 1 - d.dot(this.was) > 0.006 || this.eye.distanceToSquared(C) > 0.04 * Math.max(4, this.nearest || 4) : true;
    const work = (most) => { const t0 = performance.now(); let any = false; while (this.queue.length && performance.now() - t0 < most && (most > 1e6 || !any || !budget.over())) { const [s, l] = this.queue.pop(); if (!this.list.has(s.uid)) continue; if (l === 3) this.buildBars(s); else this.build(s, l); any = true; } return any; };
    if (this.later?.length) { const t0 = performance.now(); let n = 0; while (n < this.later.length && (force || performance.now() - t0 < 2.5)) this.mark(this.later[n++], true); this.later.splice(0, n); }
    if (force) { this.refresh(camera, height, limit); for (let i = 0; i < 3 && this.queue.length; i++) { work(1e9); this.refresh(camera, height, limit); } }      // for pictures: nothing is left for later
    else { if (this.queue.length && work(3.5) && !this.queue.length) this.wait = Math.min(this.wait, 2); if (--this.wait <= 0 || (turned && this.wait < 10)) { (this.was ||= new THREE.Vector3()).copy(d); this.eye.copy(C); this.wait = 16; this.refresh(camera, height, limit); } }
    this.solid.flush(); this.bars.flush(); this.stuff.flush();
  }
  refresh(camera, height, limit) {
    if (this.old) { for (const [k, c] of this.old) k.drop(c); this.old = null; } const C = camera.position, K = height / (2 * Math.tan((camera.fov * Math.PI) / 360)), F = (this.fr ||= new THREE.Frustum()).setFromProjectionMatrix((this.pm ||= new THREE.Matrix4()).multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)), pl = F.planes, L = (this.shown ||= []); L.length = 0; let near = 1e9;
    for (const s of this.list.values()) { if (!s.on || !s.at) continue; const p = s.at, dx = p[0] - C.x, dy = p[1] - C.y, dz = p[2] - C.z, d = Math.max(0.4, Math.sqrt(dx * dx + dy * dy + dz * dz) - s.r); let out = 0; for (let i = 0; i < 5; i++) { const q = pl[i]; out = Math.max(out, -(q.normal.x * p[0] + q.normal.y * p[1] + q.normal.z * p[2] + q.constant)); } s.out = out > s.r + 0.3 + 0.12 * d; s.d = d; s.px = (s.size * K) / d; if (d < near) near = d; L.push(s); } this.nearest = near;
    // the same rule for all, made stricter until the sum stays within the limit
    const T = (c) => c.k / 3, guess = (s, l) => (s.L[l] ? T(s.L[l]) : l === 2 ? 24 : s.thing ? 700 : l === 1 ? 70 + 60 * s.size : 260 + 330 * s.size * s.size); let f = 1; const F2 = [1, 1]; for (let pass = 0; pass < 14; pass++) { let sum = 0, stuff = 0; for (const s of L) { f = F2[s.thing ? 1 : 0]; s.l = s.out || s.px < 1.4 * Math.sqrt(f) ? -1 : s.px > SEEN[0] * f ? 0 : s.px > SEEN[1] * f ? 1 : 2; if (s.thing && s.l === 0) s.l = 1; if (s.l >= 0) { if (s.thing) stuff += guess(s, s.l); else sum += guess(s, s.l); } } const a = sum > limit * SHARE.solid, b = stuff > limit * SHARE.stuff; if (!a && !b) break; if (a) F2[0] *= 1.3; if (b) F2[1] *= 1.3; } this.strict = F2;
    const S = this.solid, B = this.bars, U = this.stuff; S.start(); B.start(); U.start(); this.queue.length = 0; const roomB = limit * SHARE.bars * 3;
    for (const s of L) {
      s.shownAt = this.frame; if (s.size > 0.7 / (this.k ?? 1) && s.L[2]) s.kind.cast(s.L[2]); if (s.l < 0) continue; if (s.D?.on) { U.show(s.D.c); continue; } const c = s.L[s.l] || s.L[1] || s.L[2]; if (c) s.kind.show(c); if (!s.L[s.l]) this.queue.push([s, s.l]);
      if (s.W?.on) { if (B.n < roomB && s.d < 160) { B.show(s.W.c); if (s.d < 60) B.cast(s.W.c); } } else if (s.d < 48 && !s.thing && !s.noBars) { if (s.bar) { if (B.n < roomB) B.show(s.bar); } else this.queue.push([s, 3]); }
    }
    this.queue.sort((a, b) => a[0].px - b[0].px); this.count = { solid: S.n / 3, stuff: U.n / 3, bars: B.n / 3, shadow: (S.m + B.m + U.m) / 3 };
    // room is getting short: give up the finest shapes that are not on view
    for (const Q of [S, U, B]) if (Q.full || Q.V.used > 0.85 * Q.V.size || Q.X.used > 0.85 * Q.X.size) { Q.full = false; for (const s of this.list.values()) { if (s.kind === Q) { if (s.L[0] && !(s.on && s.l === 0)) { Q.drop(s.L[0]); s.L[0] = null; } if (s.L[1] && !(s.on && s.l >= 0 && s.l < 2)) { Q.drop(s.L[1]); s.L[1] = null; } } if (Q === B && s.bar && !(s.on && s.d < 48)) { Q.drop(s.bar); s.bar = null; } } this.wait = 2; }
  }
  dispose() { this.solid.dispose(); this.bars.dispose(); this.stuff.dispose(); }
}
