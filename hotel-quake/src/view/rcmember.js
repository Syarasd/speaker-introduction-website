// Draws one reinforced concrete member from the solver's state: a bent solid with real missing parts, every bar and every tie.
import * as THREE from 'three';
import { MemberField, JointField, polygonise, lostPieces } from './rcfield.js';
import { TEX } from './materials.js';
import { rng } from '../physics/rng.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---- materials ----------------------------------------------------------------------------------
/** Cast concrete outside, broken concrete with its stones inside. aAt: place in the undamaged member; aRaw: 0 cast face .. 1 broken; aCr: crack widths in mm (across, slanting) and distance to the slanting crack. */
export function concreteMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tC: { value: TEX.concrete }, tA: { value: TEX.aggregate }, tN: { value: TEX.aggregateN } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aAt; attribute float aRaw; attribute vec4 aCr; varying vec3 vAt; varying float vRaw; varying vec4 vCr; varying vec3 vNo;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vAt = aAt; vRaw = aRaw; vCr = aCr; vNo = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D tC, tA, tN; varying vec3 vAt; varying float vRaw; varying vec4 vCr; varying vec3 vNo; float gStone = 0.0;
      vec3 h3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
      float vn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0);
        return mix(mix(mix(h3(i).x, h3(i + e.yxx).x, f.x), mix(h3(i + e.xyx).x, h3(i + e.yyx).x, f.x), f.y), mix(mix(h3(i + e.xxy).x, h3(i + e.yxy).x, f.x), mix(h3(i + e.xyy).x, h3(i + e.yyy).x, f.x), f.y), f.z); }
      // stones set in mortar: nearest random centre, irregular radius
      vec4 stones(vec3 p) { vec3 i = floor(p), f = fract(p); float b = 9.0; vec3 id = vec3(0.0); for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 g = vec3(float(x), float(y), float(z)), h = h3(i + g + 7.0), r = g + 0.15 + 0.7 * h - f; r *= 0.75 + 0.5 * h.zxy; float d = length(r) / (0.28 + 0.34 * h.y); if (d < b) { b = d; id = h; } } return vec4(id, b); }
      vec3 tri(sampler2D t, vec3 p, vec3 n) { vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z; return texture2D(t, p.yz).rgb * w.x + texture2D(t, p.xz).rgb * w.y + texture2D(t, p.xy).rgb * w.z; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 fn = normalize(cross(dFdx(vAt), dFdy(vAt)) + 1e-9); float raw = smoothstep(0.25, 0.7, vRaw);
      vec3 formed = tri(tC, vAt * 0.42 + 0.13, fn); float lum = dot(formed, vec3(0.333)); vec3 col = vec3(0.60, 0.585, 0.55) * (0.62 + 0.55 * lum); col *= 0.93 + 0.12 * vn(vAt * 2.3);
      // formwork joints and a few air bubbles
      float bub = vn(vAt * 95.0) * vn(vAt * 41.0 + 3.0); col *= 1.0 - 0.45 * smoothstep(0.66, 0.74, bub);
      vec4 st = stones(vAt * 34.0 + 0.6 * vec3(vn(vAt * 19.0), vn(vAt * 23.0 + 4.0), vn(vAt * 21.0 + 8.0))), sb = stones(vAt * 82.0 + 5.0); float in1 = smoothstep(1.02, 0.9, st.w), in2 = smoothstep(1.0, 0.82, sb.w);
      vec3 mortar = vec3(0.555, 0.53, 0.485) * (0.78 + 0.34 * vn(vAt * 60.0)) * (0.9 + 0.2 * vn(vAt * 260.0)); vec3 rock = mix(vec3(0.30, 0.285, 0.27), vec3(0.60, 0.555, 0.49), st.x); rock = mix(rock, vec3(0.47, 0.36, 0.29), step(0.82, st.y)); rock *= 0.82 + 0.3 * vn(vAt * 140.0);
      vec3 inside = mix(mortar, mix(vec3(0.36, 0.34, 0.31), vec3(0.58, 0.54, 0.49), sb.x), in2 * 0.7); inside = mix(inside, rock, in1); inside *= 1.0 - 0.38 * smoothstep(0.86, 1.02, st.w) * smoothstep(1.22, 1.02, st.w); inside = mix(inside, vec3(0.62, 0.595, 0.55), 0.24);
      gStone = raw * (in1 * sqrt(max(0.0, 1.0 - st.w * st.w)) + 0.35 * in2 * (1.0 - in1));
      // cracks on the cast face: fine ones square across the member, and the slanting one before it opens
      float wob = (vn(vAt * vec3(3.0, 5.5, 5.5)) - 0.5) * 0.11 + (vn(vAt * 21.0) - 0.5) * 0.022, q = (vAt.x + wob) / 0.155, near = abs(fract(q) - 0.5) * 0.155, on = step(0.22, h3(vec3(floor(q), 3.0, 1.0)).x);
      float px = 0.8 * fwidth(vAt.x) + fwidth(vAt.y) + fwidth(vAt.z), wd = vCr.x * 0.0005 * (0.4 + 1.2 * vn(vAt * 7.0 + 9.0)); float line = on * clamp((wd + px * 0.5 - near) / max(px, 1e-5), 0.0, 1.0) * clamp(wd / max(px * 0.3, 1e-5), 0.35, 1.0) * smoothstep(0.02, 0.12, vCr.x);
      float s2 = abs(vCr.z + (vn(vAt * 6.0) - 0.5) * 0.10 + (vn(vAt * 26.0) - 0.5) * 0.02), w2 = vCr.y * 0.0005; line = max(line, clamp((w2 + px * 0.5 - s2) / max(px, 1e-5), 0.0, 1.0) * min(1.0, w2 / max(px * 0.35, 1e-5)) * step(0.01, vCr.y));
      float s3 = abs(vCr.w + (vn(vAt * 6.0 + 4.0) - 0.5) * 0.10 + (vn(vAt * 26.0) - 0.5) * 0.02); line = max(line, clamp((w2 * 0.8 + px * 0.5 - s3) / max(px, 1e-5), 0.0, 1.0) * min(1.0, w2 / max(px * 0.35, 1e-5)) * step(0.01, vCr.y));
      col *= 1.0 - 0.8 * line; diffuseColor.rgb = mix(col, inside, raw);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 dx = dFdx(vViewPosition), dy = dFdy(vViewPosition); vec3 flat_ = normalize(cross(dx, dy)); if (dot(flat_, normal) < 0.0) flat_ = -flat_; float r = smoothstep(0.25, 0.7, vRaw); normal = normalize(mix(normal, flat_, r * 0.55));
        float hgt = gStone * 0.007 + r * 0.004 * vn(vAt * 150.0); vec3 sx = -dx, sy = -dy, r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); vec3 g = sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2); normal = normalize(abs(det) * normal - g); }`);
  };
  m.customProgramCacheKey = () => 'rc-concrete'; return m;
}
/** Ribbed bars with mill scale and a little rust; brighter where they were torn. */
export function steelMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.55, color: '#ffffff' });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aRod; varying vec3 vRod; varying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vRod = aRod; vP = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRod; varying vec3 vP; float hh(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); } float vv(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0); return mix(mix(mix(hh(i), hh(i + e.yxx), f.x), mix(hh(i + e.xyx), hh(i + e.yyx), f.x), f.y), mix(mix(hh(i + e.xxy), hh(i + e.yxy), f.x), mix(hh(i + e.xyy), hh(i + e.yyy), f.x), f.y), f.z); }')
      .replace('#include <color_fragment>', '#include <color_fragment>\n float rib = smoothstep(0.62, 0.8, abs(fract(vRod.x / (vRod.y * 0.62) + 0.22 * sin(vRod.z * 2.0)) - 0.5) * 2.0) * step(0.011, vRod.y); float ru = vv(vP * 34.0) * 0.6 + vv(vP * 120.0) * 0.4; diffuseColor.rgb = mix(vec3(0.27, 0.25, 0.235), vec3(0.40, 0.235, 0.14), smoothstep(0.42, 0.72, ru)); diffuseColor.rgb *= 0.8 + 0.4 * rib; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.475, 0.44), 0.22 + 0.35 * smoothstep(0.62, 0.8, vv(vP * 60.0 + 7.0)));')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n { vec3 dx = dFdx(vViewPosition), dy = dFdy(vViewPosition); float hgt = rib * vRod.y * 0.07; vec3 sx = -dx, sy = -dy, r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2)); }');
  };
  m.customProgramCacheKey = () => 'rc-steel'; return m;
}

// ---- the bent axis --------------------------------------------------------------------------------
const NS = 57;
/**
 * The line of a member between its two joints, with section axes, from the solver's end positions, end rotations,
 * hinge rotations and slip. Two versions: held at the lower end and at the upper end; across a crack they differ
 * by exactly the slip and the drop, elsewhere they are the same line.
 */
export class Curve {
  constructor() { this.lo = new Float64Array(NS * 12); this.up = new Float64Array(NS * 12); this.u = new Float64Array(NS); }
  /** p0, p1: end points; Y0, Y1: section y axis at both ends; th, p: rotations against the chord [y: 0,1 | z: 2,3]; g: slip angle [y, z] */
  set({ L, p0, p1, Y0, Y1, th, p, g, Lp, split }) {
    this.L = L; let cx = p1[0] - p0[0], cy = p1[1] - p0[1], cz = p1[2] - p0[2]; const len = Math.hypot(cx, cy, cz) || 1e-6; cx /= len; cy /= len; cz /= len;
    let yx = Y0[0] + Y1[0], yy = Y0[1] + Y1[1], yz = Y0[2] + Y1[2]; const d = yx * cx + yy * cy + yz * cz; yx -= d * cx; yy -= d * cy; yz -= d * cz; const q = 1 / (Math.hypot(yx, yy, yz) || 1); yx *= q; yy *= q; yz *= q; const zx = cy * yz - cz * yy, zy = cz * yx - cx * yz, zz = cx * yy - cy * yx;
    const u = this.u, R = [new Float64Array(NS), new Float64Array(NS)], reach = 2 * Lp;
    for (let i = 0; i < NS; i++) { const t = i / (NS - 1); u[i] = L * (t < 0.5 ? 0.5 * Math.pow(2 * t, 1.6) : 1 - 0.5 * Math.pow(2 - 2 * t, 1.6)); }
    for (let a = 0; a < 2; a++) { const t1 = th[a * 2], t2 = th[a * 2 + 1], h1 = p[a * 2], h2 = p[a * 2 + 1], e1 = t1 - h1 - g[a], e2 = t2 - h2 - g[a];
      for (let i = 0; i < NS; i++) { const x = u[i] / L, k1 = clamp(1 - u[i] / reach, 0, 1), k2 = clamp(1 - (L - u[i]) / reach, 0, 1); R[a][i] = g[a] + e1 * (1 - 4 * x + 3 * x * x) + e2 * (3 * x * x - 2 * x) + h1 * k1 * k1 * (3 - 2 * k1) + h2 * k2 * k2 * (3 - 2 * k2); } }
    // directions along the member, then the line itself from either end
    const dir = new Float64Array(NS * 3), step = (len - 0) / L, squeeze = split ? 1 : step;
    for (let i = 0; i < NS; i++) { const a = R[0][i], b = -R[1][i], n = 1 / Math.sqrt(1 + a * a + b * b); dir[i * 3] = (cx + a * yx + b * zx) * n; dir[i * 3 + 1] = (cy + a * yy + b * zy) * n; dir[i * 3 + 2] = (cz + a * yz + b * zz) * n; }
    const run = (o, from) => { let x = from ? p1[0] : p0[0], y = from ? p1[1] : p0[1], z = from ? p1[2] : p0[2]; for (let n = 0; n < NS; n++) { const i = from ? NS - 1 - n : n; if (n) { const j = from ? i + 1 : i - 1, h = (u[i] - u[j]) * squeeze * 0.5; x += (dir[i * 3] + dir[j * 3]) * h; y += (dir[i * 3 + 1] + dir[j * 3 + 1]) * h; z += (dir[i * 3 + 2] + dir[j * 3 + 2]) * h; }
      const tx = dir[i * 3], ty = dir[i * 3 + 1], tz = dir[i * 3 + 2]; let ax = yx, ay = yy, az = yz; const s = ax * tx + ay * ty + az * tz; ax -= s * tx; ay -= s * ty; az -= s * tz; const m = 1 / Math.hypot(ax, ay, az); ax *= m; ay *= m; az *= m; const k = i * 12; o[k] = x; o[k + 1] = y; o[k + 2] = z; o[k + 3] = tx; o[k + 4] = ty; o[k + 5] = tz; o[k + 6] = ax; o[k + 7] = ay; o[k + 8] = az; o[k + 9] = ty * az - tz * ay; o[k + 10] = tz * ax - tx * az; o[k + 11] = tx * ay - ty * ax; } };
    run(this.lo, 0); run(this.up, 1);
    if (!split) for (let i = 0; i < NS; i++) { const w = u[i] / L; for (let k = 0; k < 3; k++) { const v = this.lo[i * 12 + k] * (1 - w) + this.up[i * 12 + k] * w; this.lo[i * 12 + k] = this.up[i * 12 + k] = v; } }
  }
  /** World position of the point (u, y, z). part: -1 below the crack, +1 above it. */
  at(u, y, z, part, o, k = 0) {
    const a = part > 0 ? this.up : this.lo, U = this.u, L = this.L; let i, f, ext = 0; if (u <= 0) { i = 0; f = 0; ext = u; } else if (u >= L) { i = NS - 2; f = 1; ext = u - L; } else { const t = u / L; const x = t < 0.5 ? 0.5 * Math.pow(2 * t, 0.625) : 1 - 0.5 * Math.pow(2 - 2 * t, 0.625); i = Math.min(NS - 2, Math.floor(x * (NS - 1))); while (i > 0 && U[i] > u) i--; while (i < NS - 2 && U[i + 1] < u) i++; f = (u - U[i]) / (U[i + 1] - U[i]); }
    const p = i * 12, q = p + 12, e = 1 - f; for (let n = 0; n < 3; n++) o[k + n] = a[p + n] * e + a[q + n] * f + ext * (a[p + 3 + n] * e + a[q + 3 + n] * f) + y * (a[p + 6 + n] * e + a[q + 6 + n] * f) + z * (a[p + 9 + n] * e + a[q + 9 + n] * f);
  }
  /** Turns a direction of the member (along, y, z) into the world at height u. */
  dir(u, x, y, z, part, o, k = 0) { const a = part > 0 ? this.up : this.lo, U = this.u; let i = 0, j = NS - 1; while (j - i > 1) { const m = (i + j) >> 1; if (U[m] > u) j = m; else i = m; } const p = i * 12; for (let n = 0; n < 3; n++) o[k + n] = x * a[p + 3 + n] + y * a[p + 6 + n] + z * a[p + 9 + n]; }
}

// ---- tubes for bars and ties ------------------------------------------------------------------------
export class Rods {
  constructor(material, max = 60000) {
    this.max = max; this.g = new THREE.BufferGeometry(); for (const [n, k] of [['position', 3], ['normal', 3], ['aRod', 3]]) { const a = new THREE.BufferAttribute(new Float32Array(max * k), k); a.setUsage(THREE.DynamicDrawUsage); this.g.setAttribute(n, a); }
    this.idx = new THREE.BufferAttribute(new Uint32Array(max * 6), 1); this.idx.setUsage(THREE.DynamicDrawUsage); this.g.setIndex(this.idx); this.mesh = new THREE.Mesh(this.g, material); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.start();
  }
  start() { this.v = 0; this.i = 0; }
  /** pts: flat positions; rad: radius per point; cap ends closed with a cone. */
  rod(pts, rad, n, d, sides = 8, along0 = 0) {
    if (n < 2 || this.v + (n + 2) * (sides + 1) > this.max) return; const P = this.g.attributes.position.array, N = this.g.attributes.normal.array, A = this.g.attributes.aRod.array, I = this.idx.array, base = this.v; let ux = 0, uy = 0, uz = 0, s = along0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3; let tx = pts[b] - pts[a], ty = pts[b + 1] - pts[a + 1], tz = pts[b + 2] - pts[a + 2]; const l = 1 / (Math.hypot(tx, ty, tz) || 1); tx *= l; ty *= l; tz *= l;
      if (!i) { if (Math.abs(ty) < 0.9) { ux = -tz; uy = 0; uz = tx; } else { ux = 0; uy = tz; uz = -ty; } } const q = ux * tx + uy * ty + uz * tz; ux -= q * tx; uy -= q * ty; uz -= q * tz; const m = 1 / (Math.hypot(ux, uy, uz) || 1); ux *= m; uy *= m; uz *= m; const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
      if (i) s += Math.hypot(pts[i * 3] - pts[i * 3 - 3], pts[i * 3 + 1] - pts[i * 3 - 2], pts[i * 3 + 2] - pts[i * 3 - 1]);
      for (let k = 0; k <= sides; k++) { const w = (k / sides) * Math.PI * 2, c = Math.cos(w), e = Math.sin(w), o = (this.v + k) * 3, nx = c * ux + e * vx, ny = c * uy + e * vy, nz = c * uz + e * vz; P[o] = pts[i * 3] + nx * rad[i]; P[o + 1] = pts[i * 3 + 1] + ny * rad[i]; P[o + 2] = pts[i * 3 + 2] + nz * rad[i]; N[o] = nx; N[o + 1] = ny; N[o + 2] = nz; A[o] = s; A[o + 1] = d; A[o + 2] = w; }
      this.v += sides + 1;
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) { const a = base + i * (sides + 1) + k, b = a + sides + 1; I[this.i++] = a; I[this.i++] = b; I[this.i++] = a + 1; I[this.i++] = b; I[this.i++] = b + 1; I[this.i++] = a + 1; }
    for (const e of [0, n - 1]) { const r = base + e * (sides + 1); for (let k = 1; k < sides - 1; k++) { I[this.i++] = r; I[this.i++] = e ? r + k : r + k + 1; I[this.i++] = e ? r + k + 1 : r + k; } }
  }
  finish() { this.g.setDrawRange(0, this.i); for (const n in this.g.attributes) { const a = this.g.attributes[n]; a.clearUpdateRanges(); a.addUpdateRange(0, this.v * a.itemSize); a.needsUpdate = true; } this.idx.clearUpdateRanges(); this.idx.addUpdateRange(0, this.i); this.idx.needsUpdate = true; }
}

// ---- concrete surfaces --------------------------------------------------------------------------------
class Skin {
  constructor(material, group) { this.g = new THREE.BufferGeometry(); this.mesh = new THREE.Mesh(this.g, material); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; group.add(this.mesh); }
  fill(m, raw, cracks, half) {
    this.g.dispose(); this.g = new THREE.BufferGeometry(); this.at = m.pos; { const w = raw(m.pos), p = m.pos, h = (i) => { const v = Math.sin(i * 12.9898) * 43758.5453; return v - Math.floor(v) - 0.5; }; for (let i = 0; i < w.length; i++) if (w[i] > 0.5) for (let k = 0; k < 3; k++) p[i * 3 + k] += h(i * 3 + k) * m.a * 0.75; } const n = m.pos.length / 3; this.n = n; this.nor = normals(m); if (half) for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) if (half[k] && half[k] - Math.abs(m.pos[i * 3 + k]) < 0.004) { this.nor[i * 3] = this.nor[i * 3 + 1] = this.nor[i * 3 + 2] = 0; this.nor[i * 3 + k] = Math.sign(m.pos[i * 3 + k]); break; } this.g.setIndex(new THREE.BufferAttribute(m.tri, 1));
    this.g.setAttribute('aAt', new THREE.BufferAttribute(m.pos, 3)); this.g.setAttribute('aRaw', new THREE.BufferAttribute(raw(m.pos), 1)); this.cr = new THREE.BufferAttribute(new Float32Array(n * 4), 4); this.g.setAttribute('aCr', this.cr); this.p = new THREE.BufferAttribute(new Float32Array(n * 3), 3); this.q = new THREE.BufferAttribute(new Float32Array(n * 3), 3); this.g.setAttribute('position', this.p); this.g.setAttribute('normal', this.q); this.mesh.geometry = this.g; cracks(m.pos, this.cr.array);
  }
}
function normals(m) { const n = new Float32Array(m.pos.length), p = m.pos, t = m.tri; for (let i = 0; i < t.length; i += 3) { const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const q of [a, b, c]) { n[q] += x; n[q + 1] += y; n[q + 2] += z; } } for (let i = 0; i < n.length; i += 3) { const l = 1 / (Math.hypot(n[i], n[i + 1], n[i + 2]) || 1); n[i] *= l; n[i + 1] *= l; n[i + 2] *= l; } return n; }

/** Stones that stick out of broken faces. */
let pebble = null;
export function stoneGeometry(seed = 5) { const g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position, r = rng(seed), map = new Map(); for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`; let s = map.get(k); if (!s) map.set(k, (s = 0.72 + 0.5 * r())); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * 0.8, p.getZ(i) * s); } g.computeVertexNormals(); return g; }

/**
 * One column or beam. state (all from the solver):
 *  curve inputs, loss[2][36], strain[2][4] (largest bar tension per face), bars[s][i] {flag, bow, emax, snap}, ties[], ck, health
 */
export class Member {
  constructor({ h, b, L, bars, tie, seed, cell = 0.025, mats, group, legs = 2, over = 0, embed = [0.5, 0.5] }) {
    Object.assign(this, { h, b, L, bars, tie, seed, cell, legs, embed }); this.curve = new Curve(); this.field = new MemberField({ h, b, L, seed, over }); this.group = group; this.skins = [new Skin(mats.concrete, group), new Skin(mats.concrete, group)]; this.key = ''; this.r = rng(seed * 977 + 5); this.jit = Float32Array.from({ length: 400 }, () => this.r());
    pebble ||= stoneGeometry(); this.stones = new THREE.InstancedMesh(pebble, mats.stone, 2600); this.stones.castShadow = this.stones.receiveShadow = true; this.stones.frustumCulled = false; this.stones.count = 0; group.add(this.stones); this.spots = [];
  }
  /** Re-carves the solid when the damage has changed enough to see. Returns the pieces that came off. */
  carve(st) {
    const ck = st.ck && { ...st.ck, spall: st.ck.spall }, key = st.loss.map((l) => Array.from(l, (v) => Math.round(v * 5)).join('')).join('|') + (ck ? `${Math.round(ck.w * 60)},${Math.round(ck.crush * 40)},${Math.round(ck.spall * 20)},${ck.split}` : '');
    if (key === this.key) { this.tint(st); return []; } this.key = key; this.field.set({ loss: st.loss, ck }); let pieces = [];
    const parts = ck?.split ? [-1, 1] : [0], old = this.solid; this.solid = parts.map((s) => polygonise(this.field, this.cell, s)); const f = this.field, hy = this.h / 2, hz = this.b / 2;
    parts.forEach((s, i) => { this.skins[i].part = s; this.skins[i].fill(this.solid[i], (p) => { const r = new Float32Array(p.length / 3); for (let q = 0; q < r.length; q++) r[q] = smooth(0.014, 0.022, Math.min(hy - Math.abs(p[q * 3 + 1]), hz - Math.abs(p[q * 3 + 2]))) ; return r; }, () => {}, [0, hy, hz]); }); this.skins[1].mesh.visible = parts.length > 1;
    if (old) { const join = (l) => (l.length === 1 ? l[0] : { ...l[0], vol: l[0].vol + l[1].vol, val: l[0].val.map((v, q) => Math.max(v, l[1].val[q])) }); pieces = lostPieces(join(old), join(this.solid), Math.round(this.jit[0] * 1e6) + this.spots.length); }
    // stones on the broken faces
    this.spots = []; for (const k of this.skins.slice(0, parts.length)) { const raw = k.g.attributes.aRaw.array, r = this.r; for (let q = 0; q < raw.length && this.spots.length < 2600; q++) if (raw[q] > 0.9 && r() < 0.13) this.spots.push([k, q, 0.005 + 0.012 * r() * r(), r() * 6.28, r(), (r() - 0.5) * 0.026, (r() - 0.5) * 0.026, (r() - 0.5) * 0.026]); }
    this.tint(st); return pieces;
  }
  tint(st) {
    const ck = st.ck, L = this.L, f = this.field; for (const k of this.skins) { if (!k.mesh.visible || !k.at) continue; const c = k.cr.array, p = k.at; for (let i = 0, n = k.n; i < n; i++) { const u = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], fy = Math.abs(y) / this.h > Math.abs(z) / this.b; let w = 0;
      for (let s = 0; s < 2; s++) { const r = s ? L - u : u, e = st.strain[s], t1 = 0.5 + z / this.b, t2 = 0.5 + y / this.h, a = fy ? (y < 0 ? e[0] : e[1]) : (e[0] * (1 - t2) + e[1] * t2) * 0.6 + (z < 0 ? e[2] : e[3]) * 0.4, b = fy ? (e[2] * (1 - t1) + e[3] * t1) * 0.6 + a * 0.4 : (z < 0 ? e[2] : e[3]), q = Math.max(fy ? a : 0, fy ? b * (1 - Math.min(t1, 1 - t1) * 1.2) : b); w = Math.max(w, 230 * q * Math.max(0, 1 - r / (L * 0.36))); }
      c[i * 4] = Math.min(w, 2.2); if (ck) { const d = (u - f.dmg.ck.at * L + ck.tan * (ck.ny * y + ck.nz * z)) / Math.sqrt(1 + ck.tan * ck.tan); c[i * 4 + 1] = Math.max(0.5, Math.min(3, ck.w * 1000)); c[i * 4 + 2] = d; c[i * 4 + 3] = (u - f.dmg.ck.at * L - ck.tan * (ck.ny * y + ck.nz * z)) / Math.sqrt(1 + ck.tan * ck.tan) + (ck.second > 0.15 ? 0 : 9); } else { c[i * 4 + 1] = 0; c[i * 4 + 2] = c[i * 4 + 3] = 9; } } k.cr.needsUpdate = true; }
  }
  /** Puts everything where the solver has it now. */
  pose(st, rods) {
    const C = this.curve, split = !!st.ck?.split; C.set({ ...st.pose, L: this.L, split });
    for (const k of this.skins) { if (!k.mesh.visible || !k.at) continue; const p = k.p.array, q = k.q.array, a = k.at, nr = k.nor; for (let i = 0; i < k.n; i++) { const o = i * 3; C.at(a[o], a[o + 1], a[o + 2], k.part, p, o); C.dir(a[o], nr[o], nr[o + 1], nr[o + 2], k.part, q, o); } k.p.needsUpdate = k.q.needsUpdate = true; }
    const m = new THREE.Matrix4(), e = new THREE.Euler(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(); this.spots.forEach(([k, q, r, a, b, jx, jy, jz], i) => { const o = q * 3, p = k.p.array; e.set(a, b * 6, a * 2); P.set(p[o] + jx, p[o + 1] + jy, p[o + 2] + jz); S.setScalar(r); m.compose(P, Q.setFromEuler(e), S); this.stones.setMatrixAt(i, m); }); this.stones.count = this.spots.length; this.stones.instanceMatrix.needsUpdate = true;
    this.steel(st, rods);
  }
  /** How far bar i stands out of line at height u, and in which direction. */
  bow(st, i, u, o) {
    const q = this.bars[i], n = Math.hypot(q.y, q.z) || 1; let w = 0; const face = q.corner ? 0.7071 : 1, oy = q.corner ? Math.sign(q.y) * face : Math.abs(q.y) >= Math.abs(q.z) ? Math.sign(q.y) : 0, oz = q.corner ? Math.sign(q.z) * face : Math.abs(q.y) >= Math.abs(q.z) ? 0 : Math.sign(q.z);
    for (let s = 0; s < 2; s++) { const b = st.bars[s][i]; if (b.bow <= 0) continue; const r = s ? this.L - u : u, u0 = 0.02 + 0.05 * this.jit[i + s * 40], t = (r - u0) / st.Lb; if (t > 0 && t < 1) { const f = Math.sin(Math.PI * t); w += 0.6366 * Math.sqrt(st.Lb * b.bow * st.Lp) * f * f * 1.15; } }
    if (st.sink) for (let s = 0; s < 2; s++) { const r = s ? u - this.L : -u; if (st.sink[s] > 0.002 && r > -0.1) { const H = st.block - st.sink[s], t = (r + 0.05) / H; if (t > 0 && t < 1) { const f = Math.sin(Math.PI * t); w += 0.6366 * Math.sqrt(H * st.sink[s]) * f * f * (0.55 + 0.6 * this.jit[i + s * 40]); } } }
    const k = st.ck; if (k && k.split) { const c = k.at * this.L - k.tan * (k.ny * q.y + k.nz * q.z), Lk = Math.max(0.45, st.openLen), t = (u - c) / Lk + 0.5; if (t > 0 && t < 1) { const f = Math.sin(Math.PI * t); w += 0.6366 * Math.sqrt(Lk * (Math.max(0, k.drop) + 0.0004)) * f * f * (0.85 + 0.3 * this.jit[i]); } }
    o[0] = oy * w; o[1] = oz * w; return w;
  }
  /** 1 where the cover around a tie at height u is off, 0 where it still sits in sound concrete. */
  bare(st, u) { let m = 0; for (let s = 0; s < 2; s++) { let c = 0; for (const v of st.loss[s]) c = Math.max(c, v); if (c >= 0.8) m = Math.max(m, smooth(0, 0.08, this.b * (0.2 + 0.2 * c) - (s ? this.L - u : u))); } const k = st.ck; if (k?.split) m = Math.max(m, smooth(0, 0.1, (k.spall * Math.sqrt(1 + k.tan * k.tan)) * 0.8 - Math.abs(u - k.at * this.L))); return m; }
  barPoint(st, i, u, o, k) {
    const q = this.bars[i], C = this.curve, w = [0, 0]; this.bow(st, i, u, w); const c = st.ck; if (!c?.split) { C.at(u, q.y + w[0], q.z + w[1], -1, o, k); return; }
    const uc = c.at * this.L - c.tan * (c.ny * q.y + c.nz * q.z), W = Math.max(0.16, st.openLen * 0.7, c.drop * 1.1), t = smooth(-0.5, 0.5, (u - uc) / W); C.at(u, q.y + w[0], q.z + w[1], -1, o, k); if (t > 0) { const v = [0, 0, 0]; C.at(u, q.y + w[0], q.z + w[1], 1, v); for (let n = 0; n < 3; n++) o[k + n] = o[k + n] * (1 - t) + v[n] * t; }
  }
  steel(st, rods) {
    const L = this.L, em0 = this.embed[0] - (st.sink?.[0] || 0), em1 = this.embed[1] - (st.sink?.[1] || 0), n = 72, pts = new Float32Array((n + 8) * 3), rad = new Float32Array(n + 8);
    for (let i = 0; i < this.bars.length; i++) {
      const R = this.bars[i].d / 2, cuts = []; for (let s = 0; s < 2; s++) { const b = st.bars[s][i]; if (b.flag & 4) { const r = 0.02 + 0.05 * this.jit[i + s * 40] + st.Lb * (b.flag & 2 ? 0.5 : 0.2 + 0.3 * this.jit[i + 90]); cuts.push({ u: s ? L - r : r, gap: Math.max(0.006, b.open) }); } } cuts.sort((a, b) => a.u - b.u);
      let from = -em0; for (const c of [...cuts, null]) {
        const to = c ? c.u - c.gap / 2 : L + em1; let m = 0; for (let k = 0; k < n; k++) { const t = k / (n - 1), x = 0.5 - 0.5 * Math.cos(Math.PI * t), u = from + (to - from) * (0.35 * t + 0.65 * x); this.barPoint(st, i, u, pts, m * 3); let r = R; for (let s = 0; s < 2; s++) { const b = st.bars[s][i], q = 0.02 + 0.05 * this.jit[i + s * 40] + st.Lb * (b.flag & 2 ? 0.5 : 0.2 + 0.3 * this.jit[i + 90]), d = Math.abs((s ? L - u : u) - q); r *= 1 - (b.flag & 4 ? 0.42 : 0.4 * smooth(0.7, 1.05, b.emax / st.esu)) * Math.exp(-((d / (R * 3.2)) ** 2)); } rad[m++] = r; }
        rods.rod(pts, rad, m, R * 2, 9, from + em0); if (c) from = c.u + c.gap / 2;
      }
    }
    // ties: each side runs along the outside of the bars it holds; an open hook swings out
    const T = this.tie, hy = this.h / 2 - 0.05, hz = this.b / 2 - 0.05, rt = T.d / 2, w = [0, 0], c = [[-1, -1], [-1, 1], [1, 1], [1, -1]], corner = c.map(([a, b]) => this.bars.findIndex((q) => q.corner && Math.sign(q.y) === a && Math.sign(q.z) === b));
    const all = st.ties.length, more = st.inJoint || []; for (let k = 0; k < all + more.length; k++) {
      const u = k < all ? (k + 0.5) * T.s : more[k - all][0], free = this.bare(st, u), op = k < all ? st.ties[k] * free : more[k - all][1], hook = Math.floor(this.jit[(k * 7) % 400] * 4), part = st.ck?.split && u > st.ck.at * L ? 1 : -1, out = (q) => { if (corner[q] < 0) return [0, 0]; const o = [0, 0]; this.bow(st, corner[q], u, o); return o; };
      const P = c.map(([a, b], q) => { const o = out(q); return [a * hy + o[0], b * hz + o[1]]; }), order = [0, 1, 2, 3].map((q) => (q + hook) % 4), line = []; const first = P[order[0]], last = P[order[3]];
      // the loop starts and ends at the hook; opening turns the free leg about its last corner
      for (let q = 0; q < 4; q++) { const a = P[order[q]], b = q < 3 ? P[order[q + 1]] : first; const seg = 7; for (let t = 0; t < seg; t++) { const f = t / seg; let y = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f; if (q === 3 && op > 0) { const an = op * (1.1 + 0.5 * this.jit[k]) * Math.min(1, f * 2.2 + 0.25), cy = y - a[0], cz = z - a[1], side = Math.sign((b[0] - a[0]) * (a[1] + b[1]) * 0.5 - (b[1] - a[1]) * (a[0] + b[0]) * 0.5) || 1; y = a[0] + cy * Math.cos(an) + side * cz * Math.sin(an); z = a[1] + cz * Math.cos(an) - side * cy * Math.sin(an); } line.push(y, z); } }
      if (op < 0.02) line.push(first[0], first[1]); const m = line.length / 2, pt = new Float32Array(m * 3), rr = new Float32Array(m).fill(rt); for (let t = 0; t < m; t++) C_at(this.curve, u + (op > 0.02 ? 0.02 * op * Math.sin(t) : 0), line[t * 2], line[t * 2 + 1], part, pt, t * 3, st, this); rods.rod(pt, rr, m, T.d, 6);
      if (op < 0.02) { const h0 = P[order[0]], h1 = this.legs > 2 ? [-0.6 * h0[0], -0.6 * h0[1]] : [0, 0]; void h1; const inw = 0.09, a = new Float32Array(6); const dy = -Math.sign(h0[0]) * inw, dz = -Math.sign(h0[1]) * inw; C_at(this.curve, u, h0[0], h0[1], part, a, 0, st, this); C_at(this.curve, u + 0.012, h0[0] + (this.legs > 2 ? dy : 0), h0[1] + dz, part, a, 3, st, this); rods.rod(a, new Float32Array([rt, rt]), 2, T.d, 6); }
      if (this.legs > 2) for (let q = 1; q <= 3; q++) for (const ax of [0, 1]) { const f = -1 + q / 2, a = new Float32Array(6), y0 = ax ? f * hy : -hy, z0 = ax ? -hz : f * hz, y1 = ax ? f * hy : hy, z1 = ax ? hz : f * hz; if (op > 0.6 && this.jit[(k * 5 + q + ax * 3) % 400] < op) { C_at(this.curve, u, y0, z0, part, a, 0, st, this); C_at(this.curve, u - 0.05, y0 * 0.2 + y1 * 0.8, z0 * 0.2 + z1 * 0.8, part, a, 3, st, this); } else { C_at(this.curve, u + 0.008 * (ax + 1), y0, z0, part, a, 0, st, this); C_at(this.curve, u + 0.008 * (ax + 1), y1, z1, part, a, 3, st, this); } rods.rod(a, new Float32Array([rt, rt]), 2, T.d, 6); }
    }
  }
}
const C_at = (C, u, y, z, part, o, k) => C.at(u, y, z, part, o, k);

/** The block where column and beams meet. Column faces turn with the column, beam faces with the beams: it shears. */
export class Joint {
  constructor({ bx, bz, h, seed, cell = 0.025, mats, group }) { Object.assign(this, { bx, bz, h, cell }); this.field = new JointField({ bx, bz, h, seed }); this.skin = new Skin(mats.concrete, group); this.key = ''; this.r = rng(seed * 311 + 9); this.stones = new THREE.InstancedMesh((pebble ||= stoneGeometry()), mats.stone, 1400); this.stones.frustumCulled = false; this.stones.castShadow = this.stones.receiveShadow = true; this.stones.count = 0; group.add(this.stones); this.spots = []; }
  carve(st) {
    const key = [Math.round(st.k * 25), Math.round(st.top * 60), Math.round(st.bottom * 60)].join(); if (key === this.key) { this.tint(st); return []; } this.key = key; this.field.set(st); const old = this.solid; this.solid = polygonise(this.field, this.cell); const b = this;
    this.skin.part = 0; this.skin.fill(this.solid, (p) => { const r = new Float32Array(p.length / 3); for (let q = 0; q < r.length; q++) r[q] = smooth(0.014, 0.022, Math.min(b.bx / 2 - Math.abs(p[q * 3]), b.bz / 2 - Math.abs(p[q * 3 + 2]), b.h / 2 - Math.abs(p[q * 3 + 1]))); return r; }, () => {}, [b.bx / 2, b.h / 2, b.bz / 2]);
    this.spots = []; const raw = this.skin.g.attributes.aRaw.array; for (let q = 0; q < raw.length && this.spots.length < 1400; q++) if (raw[q] > 0.9 && this.r() < 0.13) this.spots.push([q, 0.005 + 0.012 * this.r() * this.r(), this.r() * 6.28, this.r(), (this.r() - 0.5) * 0.026, (this.r() - 0.5) * 0.026]); this.tint(st); return old ? lostPieces(old, this.solid, this.spots.length + 1) : [];
  }
  tint(st) { const k = this.skin, c = k.cr.array, p = k.at; for (let i = 0; i < k.n; i++) { const X = p[i * 3] / (this.bx / 2), U = p[i * 3 + 1] / (this.h / 2); c[i * 4] = 0; c[i * 4 + 1] = Math.abs(p[i * 3 + 2]) > this.bz / 2 - 0.03 ? Math.min(3, st.width) : 0; c[i * 4 + 2] = (X - U) * 0.3; c[i * 4 + 3] = (X + U) * 0.3; } k.cr.needsUpdate = true; }
  /** o: centre; up, side: directions of the column and of the beams through the block */
  pose({ o, up, side }) {
    const k = this.skin, p = k.p.array, q = k.q.array, a = k.at, n = k.nor, z = [side[1] * up[2] - side[2] * up[1], side[2] * up[0] - side[0] * up[2], side[0] * up[1] - side[1] * up[0]], s = z[2] < 0 ? -1 : 1;
    for (let i = 0; i < k.n; i++) { const j = i * 3; for (let c = 0; c < 3; c++) { p[j + c] = o[c] + a[j] * side[c] + a[j + 1] * up[c] + s * a[j + 2] * z[c]; q[j + c] = n[j] * side[c] + n[j + 1] * up[c] + s * n[j + 2] * z[c]; } } k.p.needsUpdate = k.q.needsUpdate = true;
    const m = new THREE.Matrix4(), e = new THREE.Euler(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(); this.spots.forEach(([v, r, x, y, jx, jy], i) => { P.set(p[v * 3] + jx, p[v * 3 + 1] + jy, p[v * 3 + 2]); S.setScalar(r); m.compose(P, Q.setFromEuler(e.set(x, y * 6, x * 2)), S); this.stones.setMatrixAt(i, m); }); this.stones.count = this.spots.length; this.stones.instanceMatrix.needsUpdate = true;
  }
}
