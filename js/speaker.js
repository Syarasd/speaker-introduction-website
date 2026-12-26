// The speaker, built from the proportions recovered from the photo.
import * as THREE from 'three';
import { materials, STRAP_SEEN, KEYS } from './surface.js';

const R2D = Math.PI / 180;

/* A surface of revolution. `profile` is a list of [radius, height]; corners sharper than ~30 degrees stay sharp. */
export function revolve(profile, { axis = 'y', segs = 160, from = 0, to = Math.PI * 2 } = {}) {
  const pts = [];
  const seg = profile.slice(1).map((p, i) => { const a = profile[i], x = p[0] - a[0], y = p[1] - a[1], l = Math.hypot(x, y) || 1; return [-y / l, x / l]; });
  profile.forEach((p, i) => {
    const a = seg[i - 1], b = seg[i];
    if (a && b && a[0] * b[0] + a[1] * b[1] < 0.86) { pts.push([p, a, true]); pts.push([p, b, false]); }
    else { const n = a && b ? [a[0] + b[0], a[1] + b[1]] : a || b, l = Math.hypot(n[0], n[1]) || 1; pts.push([p, [n[0] / l, n[1] / l], false]); }
  });
  const pos = [], nor = [], uv = [], idx = [], m = pts.length;
  for (let i = 0; i <= segs; i++) {
    const t = from + (to - from) * i / segs, c = Math.cos(t), s = Math.sin(t);
    pts.forEach(([p, n], j) => {
      if (axis === 'y') { pos.push(p[0] * s, p[1], p[0] * c); nor.push(n[0] * s, n[1], n[0] * c); }
      else { pos.push(p[1], p[0] * c, p[0] * s); nor.push(n[1], n[0] * c, n[0] * s); }
      uv.push(i / segs, j / (m - 1));
    });
  }
  // Orientation: make the triangles agree with the normals, whichever way the profile was drawn.
  for (let i = 0; i < segs; i++) for (let j = 0; j < m - 1; j++) {
    if (pts[j][2]) continue;
    const a = i * m + j, b = a + 1, c = a + m, d = c + 1; idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const P = new THREE.Vector3(), Q = new THREE.Vector3(), W = new THREE.Vector3(), N = new THREE.Vector3(); let flip = 0;
  for (let k = 0; k < idx.length; k += Math.max(3, Math.floor(idx.length / 300) * 3)) {
    P.fromArray(pos, idx[k] * 3); Q.fromArray(pos, idx[k + 1] * 3).sub(P); W.fromArray(pos, idx[k + 2] * 3).sub(P); N.fromArray(nor, idx[k] * 3); flip += Math.sign(Q.cross(W).dot(N));
  }
  if (flip < 0) for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
  g.setIndex(idx); return g;
}
// Points on a circle of radius `r`, from height angle a to b (degrees above the equator plane of the axis).
export const arc = (r, a, b, n) => Array.from({ length: n + 1 }, (_, i) => { const t = (a + (b - a) * i / n) * R2D; return [r * Math.cos(t), r * Math.sin(t)]; });

// Profiles run clockwise: from the centre of the visible face outward, then back underneath.
const rev = (a) => a.slice().reverse();

/* ---------- the strap ---------- */

const PATH = [[0.930, 0.505], [0.900, 0.552], [0.866, 0.601], [0.818, 0.670], [0.747, 0.758], [0.685, 0.872], [0.608, 1.052], [0.518, 1.196], [0.424, 1.289], [0.325, 1.350], [0.215, 1.402], [0.110, 1.428], [0, 1.434],
  [-0.110, 1.418], [-0.205, 1.385], [-0.316, 1.323], [-0.411, 1.252], [-0.508, 1.135], [-0.573, 1.046], [-0.640, 0.924], [-0.691, 0.812], [-0.750, 0.728], [-0.812, 0.662], [-0.866, 0.601], [-0.900, 0.552], [-0.930, 0.505]];
const HALF = 0.115, THICK = 0.036;

function strapFrames(n) {
  const curve = new THREE.CatmullRomCurve3(PATH.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal'); curve.arcLengthDivisions = 1200;
  const len = curve.getLength(), F = [];
  for (let i = 0; i <= n; i++) { const u = i / n, p = curve.getPointAt(u), t = curve.getTangentAt(u); F.push({ s: u * len, p, t, n: new THREE.Vector3(-t.y, t.x, 0).multiplyScalar(-1) }); }
  // outward normal: away from the ball
  F.forEach((f) => { if (f.n.dot(f.p.clone().sub(new THREE.Vector3(0, 0.5, 0))) < 0) f.n.negate(); });
  return { F, len };
}
const widthAt = (s, len) => { const d = Math.min(s, len - s); return d < HALF ? Math.sqrt(Math.max(0, HALF * HALF - (HALF - d) ** 2)) : HALF; };

function strapGeometry() {
  const N = 260, { F, len } = strapFrames(N);
  // a third of the stations are spent on the two rounded ends
  const st = []; for (let i = 0; i <= 26; i++) st.push(HALF * (1 - Math.cos(i / 26 * Math.PI / 2)) + 1e-4); for (let i = 1; i < 190; i++) st.push(HALF + (len - 2 * HALF) * i / 190); for (let i = 26; i >= 0; i--) st.push(len - HALF * (1 - Math.cos(i / 26 * Math.PI / 2)) - 1e-4);
  const sample = (s) => { const x = s / len * N, i = Math.min(N - 1, Math.floor(x)), k = x - i, a = F[i], b = F[i + 1]; return { p: a.p.clone().lerp(b.p, k), n: a.n.clone().lerp(b.n, k).normalize() }; };
  // cross-section, going round once: outer face, rolled edge, inner face, rolled edge.  [across, out, u, nAcross, nOut]
  const sec = [], E = 8, EDGE = 0.49;
  for (let i = 0; i <= 10; i++) { const a = -1 + 2 * i / 10; sec.push([a, 1, a, 0, 1]); }
  for (let i = 1; i < E; i++) { const t = i / E * Math.PI; sec.push([1, Math.cos(t), 1 + EDGE * i / E, Math.sin(t), Math.cos(t)]); }
  for (let i = 0; i <= 10; i++) { const a = 1 - 2 * i / 10; sec.push([a, -1, 1 + EDGE + (1 - a), 0, -1]); }
  for (let i = 1; i <= E; i++) { const t = Math.PI + i / E * Math.PI; sec.push([-1, Math.cos(t), 3 + EDGE * (1 + i / E), Math.sin(t), Math.cos(t)]); }
  const pos = [], nor = [], uv = [], idx = [], m = sec.length, h = THICK / 2;
  st.forEach((s) => {
    const { p, n } = sample(s), w = Math.max(1e-4, widthAt(s, len) - h);
    sec.forEach(([a, o, u, na, no]) => {
      const bulge = h * na, out = -h + o * h;
      pos.push(p.x + n.x * out, p.y + n.y * out, a * w + bulge);
      const N3 = new THREE.Vector3(n.x * no, n.y * no, na).normalize(); nor.push(N3.x, N3.y, N3.z); uv.push(u, s);
    });
  });
  for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < m - 1; j++) { const k = j + 1, a = i * m + j, b = i * m + k, c = a + m, d = b + m; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  // check winding once
  const A = new THREE.Vector3().fromArray(pos, idx[3000] * 3), B = new THREE.Vector3().fromArray(pos, idx[3001] * 3).sub(A), C = new THREE.Vector3().fromArray(pos, idx[3002] * 3).sub(A), Nn = new THREE.Vector3().fromArray(nor, idx[3000] * 3);
  if (B.cross(C).dot(Nn) < 0) for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
  g.setIndex(idx);
  return { g, len, sample };
}

function stitches(sample, len, thread, hole) {
  const pitch = 0.0405, rad = 0.0041, long = 0.0170, spots = [], row = 0.80 * HALF;       // [along, across, direction]
  const n = Math.round((len - 2 * HALF) / pitch), arcN = Math.round(Math.PI * row / pitch);
  for (const side of [1, -1]) for (let i = 0; i <= n; i++) spots.push([HALF + (len - 2 * HALF) * i / n, side * row, 0]);
  for (const end of [0, 1]) for (let i = 1; i < arcN; i++) { const t = -Math.PI / 2 + Math.PI * i / arcN, s = HALF - Math.cos(t) * row; spots.push([end ? len - s : s, Math.sin(t) * row, end ? Math.PI / 2 + t : Math.PI / 2 - t]); }
  const g = new THREE.CapsuleGeometry(rad, long, 4, 8), gh = new THREE.CircleGeometry(0.0032, 8);
  const T = new THREE.InstancedMesh(g, thread, spots.length * 2), Ho = new THREE.InstancedMesh(gh, hole, spots.length * 4);
  const M = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 0.7); let a = 0, b = 0;
  spots.forEach(([s, z, turn]) => {
    const { p, n: N } = sample(s), along = new THREE.Vector3(-N.y, N.x, 0), across = new THREE.Vector3(0, 0, 1);
    for (const f of [1, -1]) {
      Z.copy(N).multiplyScalar(f); Y.copy(along).multiplyScalar(Math.cos(turn + 0.13)).addScaledVector(across, Math.sin(turn + 0.13)).normalize(); X.crossVectors(Y, Z).normalize();
      P.copy(p).addScaledVector(N, f > 0 ? 0.0008 : -THICK - 0.0008); P.z = z; M.makeBasis(X, Y, Z).scale(S).setPosition(P); T.setMatrixAt(a++, M);
      for (const e of [1, -1]) { const q = P.clone().addScaledVector(Y, e * (long / 2 + 0.0060)).addScaledVector(Z, -0.0004); M.makeBasis(X, Y, Z).setPosition(q); Ho.setMatrixAt(b++, M); }
    }
  });
  return [T, Ho];
}

/* ---------- assembly ---------- */

export function buildSpeaker() {
  const M = materials(), root = new THREE.Group(), part = {};
  const mesh = (g, m, parent, { cast = true, receive = true } = {}) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = receive; parent.add(o); return o; };
  const group = (name, parent = root) => { const g = new THREE.Group(); g.name = name; parent.add(g); part[name] = g; return g; };
  const asin = (v) => Math.asin(v) / R2D;

  /* cloth: two shells with a visible thickness */
  const shell = (y0, y1, n) => [...arc(1.0, asin(y1), asin(y0), n), ...arc(0.968, asin(y0), asin(y1), Math.round(n / 2))];
  mesh(revolve(shell(0.128, 0.7300, 44), { segs: 192 }), M.cloth, group('clothTop'));
  mesh(revolve(shell(-0.745, -0.095, 46), { segs: 192 }), M.cloth, group('clothBot'));

  /* the band */
  const belt = group('belt'), b0 = asin(-0.108), b1 = asin(0.142);
  mesh(revolve([[0.972, 0.142], [0.985, 0.1423], ...arc(1.0025, b1, b0, 16), [0.985, -0.1083], [0.972, -0.108]], { segs: 224 }), M.belt, belt);
  for (const t of [0, Math.PI]) mesh(revolve([...arc(0.962, 14, -13, 10)], { segs: 72, from: t - 0.85, to: t + 0.85 }), M.black, belt, { cast: false });

  /* top: turned shoulder, light, glass */
  const top = group('top');
  const sh = [], lip = 0.0072; for (let i = 0; i <= 14; i++) { const t = i / 14; sh.push([0.5340 + 0.1505 * t, 0.8250 - 0.0935 * t - 0.0070 * Math.sin(Math.PI * t)]); }
  { const [r, y] = sh[14], c = [r - 0.40 * lip, y - 0.917 * lip]; for (let i = 1; i <= 9; i++) { const t = (66.4 - 17 * i) * R2D; sh.push([c[0] + lip * Math.cos(t), c[1] + lip * Math.sin(t)]); } }
  mesh(revolve([[0.5240, 0.7900], [0.5240, 0.8245], [0.5255, 0.8280], [0.5285, 0.8292], [0.5315, 0.8285], ...sh, [0.655, 0.712]], { segs: 224 }), M.shoulder, top);
  mesh(revolve([[0.4865, 0.79], [0.4870, 0.8130], [0.5060, 0.8195], [0.5240, 0.8175]], { segs: 192 }), M.light, top, { cast: false, receive: false });
  const glass = [[0.4868, 0.786], [0.4868, 0.8080], [0.4845, 0.8108], [0.4800, 0.8120], [0.30, 0.8126], [0.1, 0.8128], [0.0, 0.8128]];
  part.glass = mesh(revolve(rev(glass), { segs: 160 }), M.glass, top);
  mesh(revolve([[0, 0.76], [0.52, 0.76], [0.655, 0.70]], { segs: 96 }), M.black, top);

  /* sides: plate, ring, surround, disc. The left is the right one mirrored. */
  const side = (name, sx) => {
    const g = group(name); g.scale.x = sx;
    const pl = group(name + 'Plate', g), ri = group(name + 'Ring', g), di = group(name + 'Disc', g);
    const pt = (rho, r = 1) => [r * Math.sin(rho * R2D), r * Math.cos(rho * R2D)];
    const plate = [pt(39.6, 0.972), pt(39.35, 0.992)]; for (let i = 0; i <= 14; i++) plate.push(pt(39.15 - (39.15 - 28.98) * i / 14, 1.0032)); plate.push(pt(28.82, 1.0010), pt(28.76, 0.985));
    mesh(revolve(rev(plate), { axis: 'x', segs: 256 }), M.plate, pl);
    mesh(revolve([pt(39.4, 0.955), pt(28.6, 0.955)], { axis: 'x', segs: 64 }), M.black, pl);
    // saddle: only the arc under the strap
    const sad = []; for (let i = 0; i <= 26; i++) sad.push(pt(51.5 - (51.5 - 27.9) * i / 26, 1.0078));
    mesh(revolve(rev(sad), { axis: 'x', segs: 48, from: -0.62, to: 0.62 }), M.saddle, group(name + 'Saddle', g));
    // raised ring with an outer band and an inner bevel
    mesh(revolve(rev([[0.4800, 0.840], [0.4800, 0.8765], [0.4785, 0.8840], [0.4760, 0.8880], [0.4520, 0.9005], [0.4470, 0.9025], [0.4425, 0.9015], [0.4120, 0.8800], [0.4085, 0.8770], [0.4075, 0.8720], [0.4075, 0.800]]), { axis: 'x', segs: 224 }), M.ring, ri);
    // well and rubber surround
    mesh(revolve([[0.4075, 0.872], [0.4070, 0.812], [0.3400, 0.806]], { axis: 'x', segs: 128 }), M.black, ri);
    const roll = []; for (let i = 0; i <= 14; i++) { const t = Math.PI * i / 14; roll.push([0.3795 + 0.0255 * Math.cos(t), 0.826 + 0.024 * Math.sin(t)]); }
    mesh(revolve(rev(roll), { axis: 'x', segs: 128 }), M.rubber, ri);
    // the disc: chamfer, then a face that is very slightly domed
    const face = []; for (let i = 0; i <= 14; i++) { const r = 0.3440 * (1 - i / 14); face.push([r, 0.8860 + 0.0165 * (1 - (r / 0.344) ** 2)]); }
    mesh(revolve(rev([[0.3560, 0.826], [0.3560, 0.8715], [0.3545, 0.8752], [0.3465, 0.8848], ...face]), { axis: 'x', segs: 224 }), M.disc, di);
    mesh(revolve([[0.356, 0.83], [0, 0.83]], { axis: 'x', segs: 64 }), M.black, di);
    return g;
  };
  side('right', 1); side('left', -1);

  /* foot */
  const base = group('base');
  mesh(revolve([[0.640, -0.735], [0.6690, -0.7380], [0.6728, -0.7415], ...arc(1.0045, asin(-0.743), asin(-0.866), 10), [0.5040, -0.8705], [0.4900, -0.8715]], { segs: 192 }), M.foot, base);
  mesh(revolve([[0.4960, -0.868], [0.4960, -0.8960], [0.4900, -0.9020], [0, -0.9020]], { segs: 128 }), M.rubber, base);

  /* strap, stitching, pins */
  const strap = group('strap'), { g: sg, len, sample } = strapGeometry(); M.uLeather.uLen.value = len;
  mesh(sg, M.leather, strap); strap.add(...stitches(sample, len, M.thread, M.hole));
  const pinG = revolve(rev([[0.0800, -0.016], [0.0800, 0.010], [0.0782, 0.0142], [0.0745, 0.0162], [0.0560, 0.0176], [0.03, 0.0186], [0, 0.019]]), { segs: 96 });
  for (const s of [0.172, len - 0.172]) { const { p, n } = sample(s); const o = mesh(pinG, M.pin, strap); o.position.copy(p); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n); }
  part.strapSample = sample; part.strapLen = len;

  /* the rim light also lights what is around it */
  const lamp = new THREE.PointLight(0xffa04a, 0, 2.4, 1.8); lamp.position.set(0, 0.93, 0); top.add(lamp);

  root.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; } });
  return { root, part, M, lamp, KEYS };
}
export { STRAP_SEEN };
