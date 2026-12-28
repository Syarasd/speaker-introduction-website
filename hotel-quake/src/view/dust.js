// Dust that has settled. Every cloud carries a certain amount and lays it down where it drifts to, so the coat is
// thickest at the hotel and thins out along the street. All materials read the same map; only faces that look up collect it.
import * as THREE from 'three';
import { B } from '../physics/building.js';
const W = 192, H = 160;
export const coat = { tDustMap: { value: null }, uDustBox: { value: new THREE.Vector4(0, 0, 1, 1) } };
/** Adds the coat to a material. over: how much a face that looks sideways still collects. */
export function dusty(m, over = 0.3, most = 0.86) {
  const old = m.onBeforeCompile, key = m.customProgramCacheKey?.bind(m); m.onBeforeCompile = (s, r) => {
    old?.call(m, s, r); Object.assign(s.uniforms, coat); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D tDustMap; uniform vec4 uDustBox; float dn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7)), dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }`)
      .replace('#include <normal_fragment_begin>', `
      { vec3 wp = transpose(mat3(viewMatrix)) * (-vViewPosition) + cameraPosition; vec3 fn = normalize(transpose(mat3(viewMatrix)) * cross(dFdx(-vViewPosition), dFdy(-vViewPosition)));
        float ct = texture2D(tDustMap, (wp.xz - uDustBox.xy) * uDustBox.zw).r; if (ct > 0.004) { float up = smoothstep(-0.05, 0.75, fn.y), n = dn(wp.xz * 0.6 + wp.y) * 0.4 + dn(wp.xz * 2.7 + wp.y) * 0.3 + dn(wp.xz * 13.0 + wp.y * 5.0) * 0.3; float k = clamp(ct * (${over.toFixed(2)} + ${(1.25 - over).toFixed(2)} * up) * (0.35 + 1.25 * n), 0.0, ${most.toFixed(2)}); vec3 dc = vec3(0.385, 0.335, 0.262) * (0.62 + 0.66 * n); diffuseColor.rgb = mix(diffuseColor.rgb, dc, k); metalnessFactor *= 1.0 - k; roughnessFactor = mix(roughnessFactor, 0.97, k); } }
      #include <normal_fragment_begin>`); };
  m.customProgramCacheKey = () => (key ? key() : '') + '-dust' + over + most; return m;
}
export class DustMap {
  constructor() { this.a = new Float32Array(W * H); this.px = new Uint8Array(W * H); this.tex = new THREE.DataTexture(this.px, W, H, THREE.RedFormat, THREE.UnsignedByteType); this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.tex.needsUpdate = true; coat.tDustMap.value = this.tex; this.reset(); }
  /** Covers the block around the current building. */
  reset() { const r = 95; this.x0 = B.x0 - r; this.z0 = -r; this.sx = (B.length + 2 * r) / W; this.sz = (B.depth + 2 * r) / H; coat.uDustBox.value.set(this.x0, this.z0, 1 / (W * this.sx), 1 / (H * this.sz)); this.list = []; this.a.fill(0); this.t = -1; this.next = 0; this.paint(); }
  add(t, life, x, z, r, amount) { this.list.push({ t, life, x, z, r, amount, done: 0 }); }
  to(t) {
    if (t < this.t - 1e-3) { this.a.fill(0); for (const q of this.list) q.done = 0; } this.t = t; let any = false, cells = 2600;      // a little per picture: a cloud takes seconds to settle
    for (let n = this.list.length; n > 0 && cells > 0; n--) { const q = this.list[this.next = (this.next + 1) % this.list.length], f = Math.min(1, Math.max(0, (t - q.t - 0.5) / (q.life * 0.8))), d = f - q.done; if (d < 0.08 && !(f === 1 && d > 0)) continue; q.done = f; any = true; const rx = Math.ceil((2.2 * q.r) / this.sx), rz = Math.ceil((2.2 * q.r) / this.sz), ci = (q.x - this.x0) / this.sx, cj = (q.z - this.z0) / this.sz; cells -= 4 * rx * rz; for (let j = Math.max(0, Math.floor(cj - rz)); j <= Math.min(H - 1, cj + rz); j++) for (let i = Math.max(0, Math.floor(ci - rx)); i <= Math.min(W - 1, ci + rx); i++) { const e = (((i + 0.5 - ci) * this.sx) ** 2 + ((j + 0.5 - cj) * this.sz) ** 2) / (q.r * q.r); if (e < 4.8) this.a[j * W + i] += d * q.amount * Math.exp(-e); } }
    this.wet ||= any; if (this.wet && (this.n = (this.n || 0) + 1) % 10 === 0) { this.wet = false; this.paint(); }
  }
  paint() { for (let i = 0; i < this.a.length; i++) this.px[i] = 255 * (1 - Math.exp(-this.a[i])); this.tex.needsUpdate = true; }
}
