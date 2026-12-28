// Dust, glass and grit. Each particle is a pure function of (birth event, time), evaluated on the GPU, so the
// replay can be scrubbed in both directions and shows exactly what was seen live.
import * as THREE from 'three';
import { SUN_DIR } from './city.js';
import { B as BD, PER_FLOOR } from '../physics/building.js';

const MAX_DUST = 5200, MAX_SHARD = 14000, MAX_GRIT = 11000;
const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

function dustSprite() {
  const n = 128, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), d = x.createImageData(n, n), g = (i, j, s) => hash(i * 7.13 + j * 131.7 + s * 17.3);
  const noise = (u, v, s) => { const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b); return (g(i, j, s) * (1 - p) + g(i + 1, j, s) * p) * (1 - q) + (g(i, j + 1, s) * (1 - p) + g(i + 1, j + 1, s) * p) * q; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const u = (i / n - 0.5) * 2, v = (j / n - 0.5) * 2; let f = 0, a = 0.5, s = 3; for (let o = 0; o < 4; o++) { f += a * noise((u + 1) * s, (v + 1) * s, o); a *= 0.5; s *= 2.1; } const r = Math.hypot(u, v) + (f - 0.47) * 0.8, k = Math.max(0, Math.min(1, (0.92 - r) / 0.75)), o = (j * n + i) * 4; d.data[o] = 255 * f; d.data[o + 1] = 255; d.data[o + 2] = 255; d.data[o + 3] = 255 * k * k * (0.55 + 0.6 * f); }
  x.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); return t;
}

export class Effects {
  constructor(dust) {
    this.settled = dust;
    this.group = new THREE.Group(); this.bucket = new Map(); this.lost = new Set(); this.u = { uTime: { value: 0 }, uSun: { value: SUN_DIR.clone() }, uMap: { value: dustSprite() }, uGround: { value: new THREE.Vector3() }, uAmount: { value: 1 } };
    // dust
    const q = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv; this.d = { n: 0, a: new Float32Array(MAX_DUST * 4), b: new Float32Array(MAX_DUST * 4), c: new Float32Array(MAX_DUST * 4) };
    for (const k of 'abc') g.setAttribute(k + 'D', new THREE.InstancedBufferAttribute(this.d[k], 4)); g.instanceCount = 0; this.dustGeo = g;
    const dm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: this.u, vertexShader: `attribute vec4 aD, bD, cD; uniform float uTime, uAmount; varying vec2 vUv; varying float vA; varying vec3 vC; varying float vR;
      void main() { float t = uTime - aD.w, life = cD.x; if (t < 0.0 || t > life || fract(cD.w * 13.7) > uAmount) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        float k = 1.3, s = 1.0 - exp(-k * t), grow = 1.0 - exp(-t * 0.55); vec3 p = aD.xyz + bD.xyz * s / k; p.x += 0.35 * t + sin(t * 0.3 + cD.w * 40.0) * 0.3 * grow; p.y += (0.45 * grow * cD.y * 0.55) - 0.05 * t; float size = bD.w + cD.y * grow; p.y = max(p.y, size * 0.26);
        float an = cD.w * 6.28 + t * (cD.w - 0.5) * 0.25; vec2 c = position.xy * mat2(cos(an), -sin(an), sin(an), cos(an)); vec4 v = viewMatrix * modelMatrix * vec4(p, 1.0); float dist = -v.z; v.xy += c * size; gl_Position = projectionMatrix * v; vUv = uv; vR = an;
        vA = cD.z * smoothstep(0.0, 0.18, t) * pow(1.0 - t / life, 1.4) * smoothstep(0.6, 3.5, dist); vC = mix(vec3(0.50, 0.455, 0.395), vec3(0.64, 0.605, 0.55), fract(cD.w * 5.3)); }`,
      fragmentShader: `uniform sampler2D uMap; uniform vec3 uSun; varying vec2 vUv; varying float vA, vR; varying vec3 vC; void main() { vec4 m = texture2D(uMap, vUv); vec2 n = (vUv - 0.5) * 2.0; n = n * mat2(cos(vR), -sin(vR), sin(vR), cos(vR)); vec3 N = vec3(n, sqrt(max(0.0, 1.0 - dot(n, n)))); vec3 S = normalize((viewMatrix * vec4(uSun, 0.0)).xyz); float l = 0.62 + 0.42 * clamp(dot(N, S) * 0.7 + 0.3, 0.0, 1.0) + (m.r - 0.45) * 0.35; float a = m.a * vA; if (a < 0.004) discard; gl_FragColor = vec4(vC * l * 1.05, a); }` });
    this.dust = new THREE.Mesh(g, dm); this.dust.frustumCulled = false; this.dust.renderOrder = 6; this.group.add(this.dust);
    this.shard = this.flying(MAX_SHARD, this.shardGeometry(), new THREE.MeshStandardMaterial({ color: '#a9bdbd', roughness: 0.08, metalness: 0.45, side: THREE.DoubleSide, envMapIntensity: 1.6 }), true);
    this.grit = this.flying(MAX_GRIT, this.gritGeometry(), new THREE.MeshStandardMaterial({ color: '#a59f93', roughness: 0.95, flatShading: true }), false);
  }
  shardGeometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.35, 0.55, 0, -0.2, 0.05, 0, 0.6], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); return g; }
  gritGeometry() { const g = new THREE.TetrahedronGeometry(0.6, 1).toNonIndexed(); g.scale(1, 0.7, 0.85); g.computeVertexNormals(); return g; }
  /** Particles on ballistic paths with one bounce; the landing time is solved when they are born. */
  flying(max, base, mat, flat) {
    const s = { n: 0, max, a: new Float32Array(max * 4), b: new Float32Array(max * 4), c: new Float32Array(max * 4), e: new Float32Array(max).fill(1e9), lying: [] }, g = new THREE.InstancedBufferGeometry(); g.attributes.position = base.attributes.position; g.attributes.normal = base.attributes.normal; for (const k of 'abc') g.setAttribute(k + 'D', new THREE.InstancedBufferAttribute(s[k], 4)); g.setAttribute('eD', new THREE.InstancedBufferAttribute(s.e, 1)); g.instanceCount = 0;
    const u = this.u; mat.onBeforeCompile = (sh) => { sh.uniforms.uTime = u.uTime;
      const move = `float t = uTime - aD.w, th = bD.w, tb = cD.y; float alive = step(0.0, t) * step(uTime, eD); float f = min(t, th), h = clamp(t - th, 0.0, tb); vec3 ctr = aD.xyz + bD.xyz * f; ctr.y -= 4.905 * f * f; ctr.xz += bD.xz * 0.3 * h; if (t > th) ctr.y = cD.w + h * (tb * 4.905) - 4.905 * h * h; float rest = step(th + tb, t); float an = cD.z * (f + h) * (1.0 - ${flat ? 'rest' : '0.0'}); vec3 ax = normalize(vec3(sin(cD.z * 3.1), ${flat ? '0.2' : '0.6'}, cos(cD.z * 5.7))); float ca = cos(an), sa = sin(an);`;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aD, bD, cD; attribute float eD; uniform float uTime; vec3 rot3(vec3 v, vec3 a, float c, float s) { return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c); }')
        .replace('#include <beginnormal_vertex>', `${move}\n vec3 objectNormal = rot3(normal, ax, ca, sa);`).replace('#include <begin_vertex>', 'vec3 transformed = rot3(position * cD.x * alive, ax, ca, sa) + ctr;'); };
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; this.group.add(m); s.geo = g; return s;
  }
  throw(s, x, y, z, vx, vy, vz, t, size, floor = 0.012, level = 0) {
    const i = s.n % s.max; s.n++; s.e[i] = 1e9; if (level > 0 && this.lost.has(level)) { level = 0; floor = 0.012; } if (level > 0) s.lying.push({ i, n: s.n, level, size }); const h = y - floor, th = (vy + Math.sqrt(Math.max(0, vy * vy + 19.62 * h))) / 9.81, vh = 9.81 * th - vy, tb = Math.min(0.7, (2 * vh * 0.13) / 9.81);
    s.a.set([x, y, z, t], i * 4); s.b.set([vx, vy, vz, th], i * 4); s.c.set([size, tb, 3 + hash(s.n) * 14 * (hash(s.n + 0.5) < 0.5 ? -1 : 1), floor], i * 4); s.dirty = true;
  }
  /** A floor has dropped: whatever lay on it falls. The old particle ends and a new one starts there. */
  floorGone(level, t) {
    this.lost.add(level);
    for (const s of [this.shard, this.grit]) { const keep = []; for (const q of s.lying) { if (q.level !== level) { keep.push(q); continue; } if (s.n - q.n >= s.max) continue; const o = q.i * 4, th = s.b[o + 3], h = s.c[o + 1]; if (t < s.a[o + 3] + th) { s.c[o + 3] = 0.012; const vy = s.b[o + 1], y = s.a[o + 1]; s.b[o + 3] = (vy + Math.sqrt(vy * vy + 19.62 * y)) / 9.81; s.dirty = true; continue; } s.e[q.i] = t; const x = s.a[o] + s.b[o] * (th + 0.3 * h), z = s.a[o + 2] + s.b[o + 2] * (th + 0.3 * h), r = hash(q.i * 3.1); if (r < 0.6) this.throw(s, x, s.c[o + 3] + 0.05, z, (hash(q.i) - 0.5) * 2, 0, (hash(q.i + 9) - 0.5) * 2, t + r * 0.4, q.size); } s.lying = keep; s.dirty = true; }
  }
  puff(x, y, z, vx, vy, vz, t, size0, size1, life, alpha) { const D = this.d, i = D.n % MAX_DUST; D.n++; D.a.set([x, y, z, t], i * 4); D.b.set([vx, vy, vz, size0], i * 4); D.c.set([life, size1, alpha, hash(D.n * 0.77)], i * 4); D.dirty = true; this.settled?.add(t, life, x + vx * 1.3, z + vz * 1.3, 2.5 + size1 * 1.25, alpha * 0.32); }

  /** Turns one solver event into visible effects. Amounts follow the energy the event released. */
  event(e, modules) {
    const s = e.t * 977 + (e.id ?? 0) * 13.1, r = (k) => hash(s + k * 1.37), E = e.e || 0;
    if (e.k === 'floor') return this.floorGone(e.id, e.t);
    if (e.k === 'crush' || e.k === 'impact' || e.k === 'slab' || e.k === 'hit' || e.k === 'snap' || e.k === 'beam') {
      const scale = { crush: 1, impact: 0.9, slab: 1, hit: 0.55, snap: 0.7, beam: 0.5 }[e.k], q = Math.sqrt(E / 1e5) * scale;
      // Dust is paid for with energy: every place saves up what is released there and lets go of a cloud
      // each time it has enough. Bigger releases make bigger, faster and longer-lasting clouds.
      const key = `${Math.floor(e.x / 7)},${Math.floor(e.y / 4)},${Math.floor(e.z / 6)}`, B = this.bucket; let sum = (B.get(key) || 0) + Math.min(E, 2.5e6) * scale; const unit = 7.5e5;
      const big = e.k === 'crush' || e.k === 'impact', first = !B.has(key) && E > 1.2e5 && big;
      if (sum > unit || first) { const n = first ? 1 : Math.min(2, Math.floor(sum / unit)); sum = first ? sum : Math.min(unit, sum - n * unit);
        for (let i = 0; i < n; i++) { const a = r(i + 1) * 6.28, w = big ? 0.8 : 0.25, v = (big ? 4.5 : 2) * (0.5 + r(i + 9) * 0.9); let dx = Math.cos(a) * 0.8 + ((e.x - (BD.x0 + BD.x1) / 2) / (BD.length / 2)) * w * 1.2, dz = Math.sin(a) * 0.8 + ((e.z - BD.depth / 2) / (BD.depth / 2)) * w * 1.7; const l = Math.hypot(dx, dz) || 1, s1 = first ? 5.5 + r(3) * 4 : 7.5 + r(i + 8) * 8;
          this.puff(e.x + (r(i + 3) - 0.5) * 5, Math.max(0.5, e.y + (r(i + 4) - 0.4) * 2), e.z + (r(i + 5) - 0.5) * 5, (dx / l) * v * 1.6, 0.8 + r(i + 6) * 2.4, (dz / l) * v * 1.6, e.t + r(i + 7) * 0.2, 1.4 + r(i + 2) * 1.6, s1, first ? 7 + r(i + 12) * 6 : 12 + r(i + 12) * 20, first ? 0.2 : 0.3 + r(i + 13) * 0.2); } }
      B.set(key, sum);
      const m = 0; for (let i = 0; i < m; i++) { const a = r(i + 20) * 6.28, v = 1 + r(i + 40) * 4; this.throw(this.grit, e.x + (r(i + 30) - 0.5) * 1.4, Math.max(0.2, e.y + r(i + 50)), e.z + (r(i + 35) - 0.5) * 1.4, Math.cos(a) * v, r(i + 60) * 2.5, Math.sin(a) * v, e.t, 0.05 + r(i + 70) ** 3 * 0.32); }
    } else if (e.k === 'shear') { for (let i = 0; i < 0; i++) { const a = r(i) * 6.28; this.throw(this.grit, e.x + Math.cos(a) * 0.45, e.y + (r(i + 9) - 0.3) * 1.5, e.z + Math.sin(a) * 0.45, Math.cos(a) * (0.6 + r(i + 3) * 1.6), r(i + 5), Math.sin(a) * (0.6 + r(i + 3) * 1.6), e.t + r(i + 8) * 0.2, 0.03 + r(i + 11) * 0.09, e.y - 1.5 + 0.02, Math.floor((e.id ?? 0) / PER_FLOOR)); } this.puff(e.x, e.y, e.z, 0, 0.2, 0, e.t, 0.6, 3, 6, 0.2); }
    else if (e.k === 'partition' || e.k === 'wallout') { if (r(1) < (e.k === 'wallout' ? 0.9 : 0.35)) this.puff(e.x, e.y, e.z, 0, 0.1, 0, e.t, 0.8, 3.4, 7, 0.1); }
    else if (e.k === 'facade') { for (let i = 0; i < 2; i++) this.puff(e.x + r(i) - 0.5, e.y, e.z, 0, -0.4, 0, e.t, 1, 6, 8, 0.1); for (let i = 0; i < 0; i++) this.throw(this.grit, e.x + (r(i) - 0.5) * 3, e.y + r(i + 3) * 2, e.z, (r(i + 5) - 0.5) * 2, 0, (r(i + 6) - 0.5) * 2 + Math.sign(e.z - BD.depth / 2), e.t, 0.04 + r(i + 7) * 0.14); }
    else if (e.k === 'glass') {
      const m = modules[e.id], big = m.kind === 'lobby' || m.kind === 'hall', n = big ? 44 : 30, side = m.side, w = big ? 3.4 : 2.6, h = big ? 3.4 : 2.1, out = side === 0 ? [0, -1] : side === 1 ? [0, 1] : side === 2 ? [-1, 0] : [1, 0];
      const base = side < 2 ? 0.32 : 0.45; for (let i = 0; i < n; i++) { const u = (r(i) - 0.5) * w, y = e.y + (r(i + 50) - 0.45) * h, vo = 0.2 + r(i + 90) ** 2 * 2.4, vl = (r(i + 130) - 0.5) * 1.1, V = e.v || [0, 0, 0]; const inner = r(i + 210) < 0.22, dir = inner ? -1 : 1, fl = m.kind === 'room' && r(i + 250) < 0.35 ? e.y - 1.42 : inner && m.story > 0 ? e.y - 1.42 : 0.012;
        this.throw(this.shard, e.x + (side < 2 ? u : out[0] * base), y, e.z + (side < 2 ? out[1] * base : u), V[0] * 0.8 + (side < 2 ? vl : out[0] * vo * dir), V[1] * 0.5, V[2] * 0.8 + (side < 2 ? out[1] * vo * dir : vl), e.t + r(i + 170) * 0.35, 0.05 + r(i + 190) ** 2 * 0.34, Math.max(0.012, fl), fl > 0.1 ? m.story : 0); }
    }
  }
  flush() {
    for (const s of [this.shard, this.grit]) if (s.dirty) { s.geo.instanceCount = Math.min(s.n, s.max); for (const k of 'abc') s.geo.attributes[k + 'D'].needsUpdate = true; s.geo.attributes.eD.needsUpdate = true; s.dirty = false; }
    if (this.d.dirty) { this.dustGeo.instanceCount = Math.min(this.d.n, MAX_DUST); for (const k of 'abc') this.dustGeo.attributes[k + 'D'].needsUpdate = true; this.d.dirty = false; }
  }
  setTime(t) { this.u.uTime.value = t; }
  reset() { this.bucket = new Map(); this.lost = new Set(); for (const s of [this.shard, this.grit]) { s.n = 0; s.lying = []; s.e.fill(1e9); s.geo.instanceCount = 0; } this.d.n = 0; this.dustGeo.instanceCount = 0; }
}
