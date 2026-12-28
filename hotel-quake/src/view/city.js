// Everything around the hotel: sky, street, trees, lamps, neighbouring buildings.
import { mergeStatic, shortList } from './lean.js';
import * as THREE from 'three';
import { Kit, SURF as S } from './kit.js';
import { TEX, surfaceMaterial, swayDepth } from './materials.js';
import { dusty } from './dust.js';
import { LAMPS, TREES } from '../physics/street.js';
import { B as BD } from '../physics/building.js';
import { rng } from '../physics/rng.js';

export const SUN_DIR = (() => { const el = (47.86 * Math.PI) / 180, az = (0.138 - 0.5) * 2 * Math.PI; return new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize(); })();

export function makeSky() {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { t: { value: TEX.sky } }, vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: 'uniform sampler2D t; varying vec3 d; void main(){ vec3 n = normalize(d); float u = atan(n.z, n.x) * 0.15915494 + 0.5, v = acos(clamp(n.y, -1.0, 1.0)) * 0.31830989 / 0.53; vec3 c = textureGrad(t, vec2(u, 1.0 - min(v, 0.93)), vec2(0.0004), vec2(0.0004)).rgb; vec3 haze = vec3(0.50, 0.565, 0.63); c = mix(c, haze, smoothstep(0.10, -0.01, n.y) * 0.75); c = mix(c, vec3(0.292, 0.371, 0.462) / 1.25, smoothstep(0.03, -0.012, n.y)); gl_FragColor = vec4(c * 1.25, 1.0); }' });
  const s = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), m); s.frustumCulled = false; s.renderOrder = -10; return s;
}

/** Ground material that blends two scales of a photo texture and adds stains, so no tiling shows. */
function groundMaterial(map, nrm, scale, { rough = 0.95, tint = '#ffffff', nScale = 0.7, stain = 0.35 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: tint, roughness: rough, metalness: 0 });
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { tA: { value: map }, tN: { value: nrm }, tC: { value: TEX.cracks } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = (modelMatrix * vec4(position, 1.0)).xz;').replace('#include <project_vertex>', '#include <project_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tA, tN, tC; varying vec2 vG;').replace('#include <color_fragment>', `#include <color_fragment>
      vec2 g = vG * ${scale.toFixed(4)}; vec3 a = texture2D(tA, g).rgb, b = texture2D(tA, g * 0.37 + 0.31).rgb; vec3 n1 = texture2D(tC, vG * 0.013).rgb, n2 = texture2D(tC, vG * 0.071 + 0.2).rgb;
      diffuseColor.rgb *= mix(a, b, 0.32) * (1.0 - ${stain.toFixed(2)} * (0.6 * (1.0 - n1.b) + 0.5 * n2.g * n2.g));`)
      .replace('#include <normal_fragment_maps>', nrm ? `{ vec3 t = texture2D(tN, vG * ${scale.toFixed(4)}).xyz * 2.0 - 1.0; vec3 wn = normalize(vec3(t.x * ${nScale.toFixed(2)}, 1.0, -t.y * ${nScale.toFixed(2)})); normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz); }` : ''); };
  m.customProgramCacheKey = () => `ground-${scale}-${stain}-${!!nrm}-${nScale}`;
  return dusty(m, 0.4, 0.8);
}
const rect = (x0, z0, x1, z1, y, mat, group) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, Math.ceil((x1 - x0) / 90), Math.ceil((z1 - z0) / 90)); /* in squares: one huge triangle has too coarse a depth close to the eye */ g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, y, (z0 + z1) / 2); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; group.add(m); return m; };

const cached = {}, once = (key, make) => (cached[key] ||= make());
function neighbourTexture(seed, style) {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d'), r = rng(seed), walls = ['#b9ab97', '#a9a49a', '#94614c', '#c8bfae', '#8d8f8e', '#a98a6d'], w = walls[style % walls.length]; x.fillStyle = w; x.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${r() * 0.035})`; x.fillRect(r() * 1024, r() * 1024, 4 + r() * 60, 2 + r() * 10); }
  const nx = 8, ny = 6, cw = 1024 / nx, ch = 1024 / ny;
  for (let j = 0; j < ny; j++) { x.fillStyle = 'rgba(0,0,0,.13)'; x.fillRect(0, j * ch + ch - 6, 1024, 5); x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(0, j * ch + ch - 11, 1024, 5);
    for (let i = 0; i < nx; i++) { const X = i * cw + cw * 0.2, Y = j * ch + ch * 0.2, W = cw * 0.6, H = ch * 0.56; x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(X - 4, Y - 4, W + 8, H + 8); const g = x.createLinearGradient(0, Y, 0, Y + H), t = r(); g.addColorStop(0, t < 0.3 ? '#4f6272' : '#1b2329'); g.addColorStop(1, t < 0.3 ? '#8399a8' : '#36424a'); x.fillStyle = g; x.fillRect(X, Y, W, H); if (r() < 0.55) { x.fillStyle = `rgba(222,214,196,${0.5 + r() * 0.4})`; x.fillRect(X, Y, W, H * (0.15 + r() * 0.6)); } x.fillStyle = '#d6d1c6'; x.fillRect(X + W / 2 - 3, Y, 6, H); x.fillRect(X, Y + H * 0.45, W, 4); x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(X - 6, Y + H + 4, W + 12, 7); x.fillStyle = 'rgba(0,0,0,.22)'; x.fillRect(X - 6, Y + H + 11, W + 12, 5); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

function treeGeometry(seed) {
  const r = rng(seed + 5), trunk = new Kit(), leaf = { p: [], n: [], u: [], i: [] }, H = 1, col = '#8d8171'; // unit height
  const limb = (a, dir, len, rad, depth) => { const b = [a[0] + dir[0] * len, a[1] + dir[1] * len, a[2] + dir[2] * len]; trunk.push(); const d = new THREE.Vector3(...dir).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); trunk.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(...a), q, new THREE.Vector3(1, 1, 1))); trunk.nm.getNormalMatrix(trunk.m); trunk.cyl(0, 0, 0, rad, len, rad * 0.68, col, S.WOOD, depth ? 5 : 8, false); trunk.pop();
    if (depth < 3) { const n = depth === 0 ? 5 : 3; for (let i = 0; i < n; i++) { const an = r() * 6.28, up = depth === 0 ? 0.75 + r() * 0.5 : 0.25 + r() * 0.6; const nd = [Math.cos(an) + dir[0] * 0.5, up, Math.sin(an) + dir[2] * 0.5], l = Math.hypot(...nd); limb(b, nd.map((q2) => q2 / l), len * (depth === 0 ? 0.5 : 0.68) * (0.8 + r() * 0.4), rad * 0.55, depth + 1); } }
  };
  limb([0, 0, 0], [0.02, 1, 0.01], H * 0.34, 0.021, 0);
  const lobes = [[0, 0.72, 0, 0.2]]; for (let i = 0; i < 9; i++) { const a = i * 2.4 + r(), q = 0.13 + r() * 0.1, y = 0.5 + r() * 0.36; lobes.push([Math.cos(a) * q, y, Math.sin(a) * q, 0.1 + r() * 0.075]); }
  const N = 330;
  for (let i = 0; i < N; i++) { // leaf clusters around uneven lobes, normals point outwards for soft shading
    const u = 1 - 2 * r(), a = r() * 6.28, s = Math.sqrt(1 - u * u), L = lobes[i % lobes.length], rr = L[3] * (0.72 + 0.36 * r()), n0 = [Math.cos(a) * s, u, Math.sin(a) * s], p = [L[0] + n0[0] * rr, L[1] + n0[1] * rr * 0.85, L[2] + n0[2] * rr]; const c0 = [p[0], (p[1] - 0.62) * 1.1, p[2]], cl = Math.hypot(...c0) || 1, n = n0.map((v, k) => v * 0.55 + (c0[k] / cl) * 0.6), size = 0.045 + r() * 0.04;
    const f = new THREE.Vector3(n[0] + (r() - 0.5) * 1.3, n[1] + (r() - 0.5) * 1.3 + 0.2, n[2] + (r() - 0.5) * 1.3).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), f), ro = r() * 6.28, half = r() < 0.5 ? 0 : 0.5, b = leaf.p.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const v = new THREE.Vector3((x * Math.cos(ro) - y * Math.sin(ro)) * size, (x * Math.sin(ro) + y * Math.cos(ro)) * size, 0).applyQuaternion(q); leaf.p.push(p[0] + v.x, p[1] + v.y, p[2] + v.z); const m = new THREE.Vector3(n[0] + f.x * 0.25, n[1] + 0.25 + f.y * 0.25, n[2] + f.z * 0.25).normalize(); leaf.n.push(m.x, m.y, m.z); leaf.u.push(half + (x + 1) / 4, (y + 1) / 2); }
    leaf.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(leaf.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(leaf.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(leaf.u, 2)); g.setIndex(leaf.i);
  return [trunk.geometry(), g];
}

export class City {
  constructor() {
    const G = (this.group = new THREE.Group()); const uber = surfaceMaterial({}); this.uber = uber;
    // ---- ground ----
    const asphalt = groundMaterial(TEX.asphalt, TEX.asphaltN, 0.16, { tint: '#cfcfcd', nScale: 0.8, stain: 0.3 }), paving = groundMaterial(TEX.paving, TEX.pavingN, 0.24, { tint: '#d6d2ca', nScale: 0.5, stain: 0.3 }), grass = groundMaterial(TEX.grass, null, 0.28, { tint: '#b9c08e', stain: 0.45 }), plain = groundMaterial(TEX.concrete, TEX.concreteN, 0.12, { tint: '#b7b2a6', stain: 0.4 });
    { /* no grass under the hotel */ const a = BD.x0 + 1.5, b = BD.x1 - 1.5, c = 1.5, d = Math.max(3, 2 * BD.roomDepth + BD.corridor - 1.5); rect(-1400, -1400, 1400, c, -0.06, grass, G); rect(-1400, d, 1400, 1400, -0.06, grass, G); rect(-1400, c, a, d, -0.06, grass, G); rect(b, c, 1400, d, -0.06, grass, G); } rect(-700, -27, 760, -10.9, 0.0, asphalt, G); rect(-700, -10.9, 760, 0.35, 0.0, paving, G); rect(-700, -31.6, 760, -27, 0.004, paving, G);
    // the plot follows the building: paving around it, car park behind it, drive beside it, lawn in the courtyard of an L or U
    const { x0, x1, depth: D, outline } = BD, main = 2 * BD.roomDepth + BD.corridor, bz = D - 17;
    rect(x0 - 6, 0.2, x1 + 6, D + 4, -0.015, paving, G); for (const [a, b, c, e] of outline) rect(a, b, c, e, 0.0, plain, G); if (D > main + 3) for (let ix = 0; ix < BD.NX - 1; ix++) if (BD.panelAt[ix + ',3'] === undefined) rect(BD.gx[ix], main + 2, BD.gx[ix + 1], D + 1, 0.02, grass, G);
    rect(x0 - 14, 21 + bz, x1 + 13.5, 40 + bz, 0.001, asphalt, G); rect(x1 + 9.5, 0.35, x1 + 15.5, 40 + bz, 0.003, asphalt, G); rect(-700, -92, 760, -80, 0.002, asphalt, G);
    const k = new Kit(), line = '#cfccc0', paint = (x0, z0, x1, z1, c = line, y = 0.012) => k.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], c, S.PAINT);
    for (let x = -398; x < 458; x += 6) { paint(x, -18.82, x + 3, -18.68); } paint(-400, -14.1, 460, -13.98); paint(-400, -23.6, 460, -23.48); for (let x = -160; x < 220; x += 6.5) { if (Math.abs(x - 45) > 6) { paint(x, -13.98, x + 0.1, -11.1); paint(x, -26.8, x + 0.1, -23.6); } }
    for (let i = 0; i < 9; i++) paint(-22.5 + 0, -26.4 + i * 1.75, -18.5, -25.5 + i * 1.75, '#d8d5ca'); // crossing
    for (let x = x0 - 12; x < x1 + 11.5; x += 2.7) paint(x, 34.4 + bz, x + 0.1, 39.4 + bz); const ex = BD.entranceX - 26.25; 
    k.box(30, 0.05, -10.98, 1400, 0.14, 0.2, '#a8a69f', S.CONCRETE); k.box(30, 0.05, -26.95, 1400, 0.14, 0.2, '#a8a69f', S.CONCRETE); // kerbs
    for (const [x, z] of [[-9, -11.4], [20, -11.4], [49, -11.4], [-9, -26.5], [20, -26.5], [49, -26.5]]) k.box(x, 0.013, z, 0.9, 0.014, 0.45, '#2a2b2b', S.METAL);
    k.cyl(12, 0, -20.6, 0.36, 0.014, 0.36, '#4b4a47', S.METAL, 22); k.cyl(41, 0, -16.6, 0.36, 0.014, 0.36, '#4b4a47', S.METAL, 22);
    // planters, benches, bins, bollards, hydrant, low walls: fixed to the pavement
    for (let x = x0 - 3.5; x < x1 + 4; x += 9.5) { if (Math.abs(x - BD.entranceX) < 7.5) continue; k.box(x, 0.28, -2.6, 3.2, 0.56, 1.1, '#b8b2a4', S.CONCRETE); k.box(x, 0.57, -2.6, 2.96, 0.03, 0.86, '#3e3327', S.DARK); const r = rng(Math.round(x * 10) + 999); for (let i = 0; i < 34; i++) { const a = r() * 6.28, q = 0.16 + r() * 0.2; k.ball(x - 1.35 + r() * 2.7, 0.62 + r() * 0.2, -2.9 + r() * 0.6, q, q * 0.8, q, ['#51662f', '#5d7436', '#465a2a'][i % 3], S.FABRIC, 4); void a; } }
    for (const x of [-12, 34, 64]) { for (let i = 0; i < 4; i++) k.box(x, 0.45, -8.2 + i * 0.12, 1.8, 0.035, 0.1, '#7a5b3e', S.WOOD); for (let i = 0; i < 3; i++) k.box(x, 0.6 + i * 0.13, -7.72 + i * 0.02, 1.8, 0.1, 0.03, '#7a5b3e', S.WOOD); for (const s of [-0.75, 0.75]) { k.box(x + s, 0.22, -8.0, 0.06, 0.44, 0.5, '#3b3d3d', S.METAL); k.box(x + s, 0.62, -7.7, 0.05, 0.6, 0.05, '#3b3d3d', S.METAL); } }
    for (const x of [-10.2, 36.4]) { k.cyl(x, 0, -8, 0.24, 0.85, 0.27, '#4d5552', S.METAL, 16); k.cyl(x, 0.85, -8, 0.28, 0.9, 0.2, '#3d4341', S.METAL, 16); }
    for (let i = 0; i < 7; i++) k.cyl(ex + 20.5 + i * 1.9 + (i > 2 ? 0.2 : 0), 0, -10.3, 0.075, 0.95, 0.07, '#4b4d4d', S.METAL, 12);
    k.cyl(47.8, 0, -10.2, 0.14, 0.55, 0.12, '#8e2f1f', S.PAINT, 14); k.ball(47.8, 0.58, -10.2, 0.13, 0.1, 0.13, '#8e2f1f', S.PAINT, 8); k.box(47.8, 0.38, -10.2, 0.42, 0.12, 0.12, '#8e2f1f', S.PAINT);
    k.box(x0 - 7.2, 0.5, D / 2 + 0.5, 0.25, 1.0, D, '#bdb6a6', S.PLASTER); k.box(x1 + 7.3, 0.5, D / 2 + 0.5, 0.25, 1.0, D, '#bdb6a6', S.PLASTER); k.box((x0 + x1) / 2, 0.9, 41 + bz, x1 - x0 + 31.5, 1.8, 0.25, '#b3ab9a', S.PLASTER);
    k.box(ex + 27.5, 0.02, -5.2, 5.5, 0.03, 8.6, '#7c3129', S.CARPET);
    const details = new THREE.Mesh(k.geometry(), uber); details.castShadow = details.receiveShadow = true; G.add(details);
    this.neighbours(); mergeStatic(G); this.trees(); this.lamps();
  }
  neighbours() {
    const G = this.group, r = rng(31), B = [[-58, 2, 26, 22, 17, 0], [-92, 0, 28, 24, 24, 3], [-130, 4, 30, 22, 14, 2], [82, 3, 24, 22, 20, 1], [112, 0, 30, 26, 13, 4], [148, 3, 32, 22, 27, 5], [-46, 58, 30, 18, 14, 2], [-8, 62, 34, 18, 20, 3], [34, 60, 30, 18, 12, 5], [70, 63, 32, 18, 17, 0], [108, 60, 30, 18, 22, 2],
      [-120, -112, 34, 18, 20, 1], [-80, -112, 30, 18, 14, 2], [-44, -113, 28, 20, 24, 3], [-10, -112, 30, 18, 17, 5], [26, -112, 32, 20, 13, 0], [64, -113, 30, 18, 27, 4], [100, -112, 34, 18, 17, 2], [142, -112, 34, 18, 20, 3], [-10, 98, 50, 20, 34, 4], [70, 104, 40, 20, 41, 1], [-80, 100, 40, 20, 30, 0], [10, -160, 44, 20, 45, 1], [80, -165, 36, 20, 52, 4], [-70, -160, 40, 20, 38, 5], [-160, 60, 40, 30, 30, 3], [170, 80, 40, 30, 36, 0]];
    for (let i = 0; i < 64; i++) { const a = (i / 64) * 6.283 + r() * 0.07, d = 215 + r() * 230, w = 28 + r() * 34, x = 26 + Math.cos(a) * d, z = 6 + Math.sin(a) * d; if (Math.abs(z + 18) < 32) continue; B.push([x - w / 2, z - 14, w, 22 + r() * 12, 10 + r() * r() * 58, i % 6]); }
    // Buildings beside and behind the plot make room for a longer or deeper hotel.
    const wl = Math.min(0, BD.x0), wr = Math.max(0, BD.x1 - 52.5), back = Math.max(0, BD.depth - 17); for (const q of B) { if (q[1] > 40) q[1] += back; else if (q[1] > -5 && q[0] < 0) q[0] += wl; else if (q[1] > -5 && q[0] > 60) q[0] += wr; }
    const tex = [0, 1, 2, 3, 4, 5].map((s) => once('n' + s, () => neighbourTexture(s * 7 + 3, s))); const roofMat = new THREE.MeshStandardMaterial({ color: '#8d8a83', roughness: 0.95 }), sides = []; const k = new Kit();
    B.forEach(([x, z, w, d, h, s]) => { const g = new THREE.BoxGeometry(w, h, d), u = g.attributes.uv, n = g.attributes.normal; for (let i = 0; i < u.count; i++) { const along = Math.abs(n.getX(i)) > 0.5 ? d : w; u.setXY(i, (u.getX(i) * Math.round(along / 3.2)) / 8, (u.getY(i) * Math.round(h / 3.3)) / 6); } g.translate(x + w / 2, h / 2, z + d / 2); const side = (sides[s] ||= new THREE.MeshStandardMaterial({ map: tex[s], roughness: 0.85 })); const m = new THREE.Mesh(g, [side, side, roofMat, roofMat, side, side]); m.castShadow = Math.abs(x) < 100 && z > -20; m.receiveShadow = true; G.add(m);
      k.box(x + w / 2, h + 0.35, z + 0.1, w + 0.3, 0.7, 0.3, '#a59d8e', S.CONCRETE); k.box(x + w / 2, h + 0.35, z + d - 0.1, w + 0.3, 0.7, 0.3, '#a59d8e', S.CONCRETE); k.box(x + 0.1, h + 0.35, z + d / 2, 0.3, 0.7, d, '#a59d8e', S.CONCRETE); k.box(x + w - 0.1, h + 0.35, z + d / 2, 0.3, 0.7, d, '#a59d8e', S.CONCRETE); k.box(x + w * (0.3 + r() * 0.4), h + 1.3, z + d * 0.5, 4, 2.6, 3.4, '#a19a8d', S.PLASTER); k.box(x + w * 0.2, h + 0.6, z + d * 0.4, 2, 1.2, 1.4, '#a6a8a6', S.METAL); });
    const m = new THREE.Mesh(k.geometry(), this.uber); m.receiveShadow = true; G.add(m);
  }
  trees() {
    const far = [...Array(110)].map((_, i) => { const r = rng(i + 500); return { x: -190 + (i * 430) / 110 + r() * 5, z: i % 3 ? -48 - r() * 28 : 44 + r() * 8, h: 9 + r() * 5, seed: i + 100, fixed: true }; }), side = [...Array(20)].map((_, i) => { const r = rng(i + 900); return { x: i < 10 ? -20 - r() * 14 : 68 + r() * 12, z: 4 + (i % 10) * 4.6 + r() * 2, h: 7 + r() * 4, seed: i + 200, fixed: true }; });
    const wl = BD.x0, wr = BD.x1 - 52.5, back = BD.depth - 17; far.forEach((t) => { if (t.z > 40) t.z += back; }); side.forEach((t) => { t.x += t.x < 0 ? wl : wr; });
    this.treeList = [...TREES.map((t) => ({ ...t, x: t.x + (t.beside < 0 ? wl : t.beside > 0 ? wr : 0) })), ...far, ...side]; const n = this.treeList.length, V = 4;
    const leafMat = new THREE.MeshStandardMaterial({ map: TEX.leaves, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.85, color: '#d2cfb4' }); const sh = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aSway;').replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float b = position.y; transformed.xz += aSway.xy * b * b / aSway.z; }').replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>'); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(vNormal);').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.indirectDiffuse *= 0.85; reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.10, 0.12, 0.03);'); }; leafMat.onBeforeCompile = sh;
    const barkMat = surfaceMaterial({ sway: false }); this.leafMat = leafMat; void V; const dep = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: TEX.leaves, alphaTest: 0.42 }); dep.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aSway;').replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float b = position.y; transformed.xz += aSway.xy * b * b / aSway.z; }'); };
    this.treeSets = [];
    dusty(leafMat, 0.75);
    for (let v = 0; v < V; v++) { const list = this.treeList.map((t, i) => i).filter((i) => i % V === v), [tg, lg] = once('t' + v, () => treeGeometry(v * 17 + 3)).map((g) => g.clone()); const sw = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3); lg.setAttribute('aSway', sw); const L = new THREE.InstancedMesh(lg, leafMat, list.length), T = new THREE.InstancedMesh(tg, barkMat, list.length); L.customDepthMaterial = dep; const m = new THREE.Matrix4(), c = new THREE.Color();
      list.forEach((ti, i) => { const t = this.treeList[ti], ro = (t.seed * 1.7) % 6.28, wide = 0.95 + ((t.seed * 0.37) % 1) * 0.3; m.compose(new THREE.Vector3(t.x, 0, t.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3(t.h * wide, t.h, t.h * wide)); void ro; L.setMatrixAt(i, m); T.setMatrixAt(i, m); const q = (t.seed * 0.713) % 1; L.setColorAt(i, c.setRGB(0.95 + q * 0.35, 0.92 + q * 0.12, 0.95 + q * 0.2)); sw.array[i * 3 + 2] = t.h * wide; });
      L.castShadow = T.castShadow = true; L.receiveShadow = T.receiveShadow = true; L.frustumCulled = T.frustumCulled = false; this.group.add(L, T); this.treeSets.push({ list, sw, L, T }); }
    void n;
    // far away: a third of the leaves, each larger, and only the trunk and the thick branches
    for (const t of this.treeSets) { const lg = t.L.geometry, tg = t.T.geometry, P = lg.attributes.position, idx = lg.index, quad = idx ? 4 : 6, few = new THREE.BufferGeometry(), keep = []; for (let q = 0; q * quad < P.count; q += 4) keep.push(q); for (const k of ['position', 'normal', 'uv']) { const a = lg.attributes[k], out = []; for (const q of keep) { const c = [0, 0, 0]; for (let i = 0; i < quad; i++) for (let d = 0; d < 3; d++) c[d] += P.getComponent(q * quad + i, d) / quad; const order = idx ? [0, 1, 2, 3].map((i) => q * quad + i) : [0, 1, 2, 3, 4, 5].map((i) => q * quad + i); for (const v of order) for (let d = 0; d < a.itemSize; d++) out.push(k === 'position' ? c[d] + (a.getComponent(v, d) - c[d]) * 1.85 : a.getComponent(v, d)); } few.setAttribute(k, new THREE.Float32BufferAttribute(out, a.itemSize)); } if (idx) { const I = []; for (let q = 0; q < keep.length; q++) for (let i = 0; i < 6; i++) I.push(q * 4 + (idx.getX(i) - idx.getX(0) + (idx.getX(0) % 4))); few.setIndex(I); }
      const N = t.list.length, sw = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); few.setAttribute('aSway', sw); t.fsw = sw; t.FL = new THREE.InstancedMesh(few, leafMat, N); t.FL.customDepthMaterial = dep; const thin = tg.clone(); shortList(thin, 0.62, 90); const all = thin.drawRange.count; thin.setDrawRange(all, thin.index.count - all); t.FT = new THREE.InstancedMesh(thin, barkMat, N); for (const m of [t.FL, t.FT]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; this.group.add(m); } t.FL.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
      t.M = t.L.instanceMatrix.array.slice(); t.C = t.L.instanceColor.array.slice(); t.tall = t.list.map((ti, i) => t.sw.array[i * 3 + 2]); t.now = t.list.map((_, i) => i); t.next = []; }
    this.seen = new THREE.Vector3(1e9, 0, 0); this.look = new THREE.Vector3();
  }
  /** Every leaf on the trees near the camera, fewer on the others, none on those behind it that throw no shadow into the picture. */
  sortTrees(eye, dir) {
    if (eye.distanceTo(this.seen) < 3 && dir.dot(this.look) > 0.985) return; this.seen.copy(eye); this.look.copy(dir); for (const t of this.treeSets) {
      const near = [], far = []; t.list.forEach((ti, i) => { const q = this.treeList[ti], x = q.x - eye.x, z = q.z - eye.z, d = Math.hypot(x, z), ahead = (x * dir.x + z * dir.z) / (d || 1); if (d > 26 && ahead < 0.25) return; (d < 48 ? near : far).push(i); }); t.now = near; t.next = far; const fill = (L, T, list) => { list.forEach((i, k) => { L.instanceMatrix.array.set(t.M.subarray(i * 16, i * 16 + 16), k * 16); T.instanceMatrix.array.set(t.M.subarray(i * 16, i * 16 + 16), k * 16); L.instanceColor.array.set(t.C.subarray(i * 3, i * 3 + 3), k * 3); }); L.count = T.count = list.length; L.instanceMatrix.needsUpdate = T.instanceMatrix.needsUpdate = L.instanceColor.needsUpdate = true; L.visible = T.visible = this.treesOn !== false && list.length > 0; }; fill(t.L, t.T, near); fill(t.FL, t.FT, far); }
  }
  showTrees(on) { this.treesOn = on; for (const t of this.treeSets) t.L.visible = t.T.visible = t.FL.visible = t.FT.visible = on; this.seen?.set(1e9, 0, 0); }
  lamps() {
    const k = new Kit(), h = 7.4; k.cyl(0, 0, 0, 0.17, 0.7, 0.13, '#4a4f50', S.METAL, 12); k.cyl(0, 0.7, 0, 0.085, h, 0.055, '#4a4f50', S.METAL, 10); k.bar([0, h - 0.05, 0], [0, h + 0.35, -0.7], 0.035, '#4a4f50'); k.bar([0, h + 0.35, -0.7], [0, h + 0.4, -1.7], 0.03, '#4a4f50'); k.soft(0, h + 0.38, -1.95, 0.3, 0.12, 0.75, 0.04, '#53585a', S.METAL); k.box(0, h + 0.315, -1.95, 0.2, 0.02, 0.5, '#e4e2d4', S.PAINT);
    const g = k.geometry(); this.lampSway = new THREE.InstancedBufferAttribute(new Float32Array(LAMPS.length * 3), 3); g.setAttribute('aSway', this.lampSway); const M = new THREE.InstancedMesh(g, surfaceMaterial({ sway: true }), LAMPS.length); M.customDepthMaterial = swayDepth(); const m = new THREE.Matrix4();
    LAMPS.forEach((l, i) => { m.makeRotationY(l.side > 0 ? 0 : Math.PI); m.setPosition(l.x, 0, l.z); M.setMatrixAt(i, m); this.lampSway.array[i * 3 + 2] = h; }); M.castShadow = M.receiveShadow = true; M.frustumCulled = false; this.group.add(M);
  }
  /** Sway comes from the solver's oscillators, which are driven by the same ground motion as the hotel. */
  update(lamp, tree) {
    LAMPS.forEach((l, i) => { const s = l.side > 0 ? 1 : -1; this.lampSway.array[i * 3] = lamp[i * 2] * s; this.lampSway.array[i * 3 + 1] = lamp[i * 2 + 1] * s; }); this.lampSway.needsUpdate = true;
    const nt = tree.length / 2; for (const t of this.treeSets) for (const [list, sw] of [[t.now, t.sw], [t.next, t.fsw]]) { list.forEach((i, k) => { const j = t.list[i] % nt, o = k * 3; sw.array[o] = tree[j * 2]; sw.array[o + 1] = tree[j * 2 + 1]; sw.array[o + 2] = t.tall[i]; }); sw.needsUpdate = true; }
  }
  dispose() { this.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); }
}
