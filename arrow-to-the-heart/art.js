/* ============================================================
   art.js : the drawings. Big rounded things (heart, hearts, hands)
   are shaded from their outlines into a five-tone ramp, the way
   pre-rendered 16-colour sprites were; small things are typed out.
   ============================================================ */
const RED = [C.r0, C.r1, C.r2, C.r3, C.r4, C.r5], BLUE = [C.n, C.b0, C.b1, C.b2, C.b3, C.b3],
  PLUM = [C.r0, C.r0, C.r1, C.r1, C.r2, C.r3], VIO = [C.K, C.v, C.p, C.P, C.P, C.l];

/* closed curve through points */
function smooth(pts, n = 7) {
  const o = [], L = pts.length;
  for (let i = 0; i < L; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map(k => pts[(i + k + L) % L]);
    for (let j = 0; j < n; j++) {
      const t = j / n, f = k => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
      o.push([f(0), f(1)]);
    }
  }
  return o;
}
function smoothOpen(pts, n = 8) {
  const o = [], L = pts.length;
  for (let i = 0; i < L - 1; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map(k => pts[Math.max(0, Math.min(L - 1, i + k))]);
    for (let j = 0; j < n; j++) {
      const t = j / n, f = k => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
      o.push([f(0), f(1)]);
    }
  }
  o.push(pts[L - 1]); return o;
}
const segD = (x, y, a, b) => { const vx = b[0] - a[0], vy = b[1] - a[1], k = clamp(((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy || 1)); return Math.hypot(x - a[0] - vx * k, y - a[1] - vy * k); };
/* how deep inside a closed curve (negative = outside) */
function polyDepth(P) {
  return (x, y) => {
    let d = 1e9, ins = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      d = Math.min(d, segD(x, y, P[j], P[i]));
      if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) ins = !ins;
    }
    return ins ? d : -d;
  };
}
function tubeDepth(L, r) { return (x, y) => { let d = 1e9; for (let i = 1; i < L.length; i++) d = Math.min(d, segD(x, y, L[i - 1], L[i])); return r - d; }; }

function canvas(w, h) { return { w, h, d: new Uint8Array(w * h) }; }
/* paint one shaded solid into a sprite */
function solid(s, depth, R, ramp, o = {}) {
  const { w, h } = s, D = new Float32Array(w * h), hh = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = depth(x + .5, y + .5); D[y * w + x] = d;
    if (d > 0) { const e = Math.min(1, d / R); hh[y * w + x] = R * Math.sqrt(1 - (1 - e) ** 2); }
  }
  for (let k = 0; k < (o.blur ?? 2); k++) {
    const q = hh.slice();
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (D[i] > 0) hh[i] = (q[i] * 2 + q[i - 1] + q[i + 1] + q[i - w] + q[i + w]) / 6; }
  }
  const lx = -.52, ly = -.62, lz = .59;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (D[i] <= 0) continue;
    if (D[i] < 1.05) { s.d[i] = o.out ?? ramp[0]; continue; }
    const dx = (hh[i + 1] || 0) - (hh[i - 1] || 0), dy = (hh[i + w] || 0) - (hh[i - w] || 0);
    const nx = -dx / 2, ny = -dy / 2, l = Math.hypot(nx, ny, 1);
    let v = (nx * lx + ny * ly + lz) / l;
    v = .16 + v * .86 + (o.lift || 0); if (o.tone) v += o.tone(x, y);
    const f = v * 5 + (bay(x, y) - .5) * (o.dither ?? .8);
    s.d[i] = ramp[Math.max(1, Math.min(5, Math.round(f)))];
  }
  return s;
}
const lineIn = (s, P, c, w = 1) => { for (let i = 1; i < P.length; i++) { const n = Math.ceil(Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) * 2) || 1; for (let j = 0; j <= n; j++) { const x = Math.round(lerp(P[i - 1][0], P[i][0], j / n)), y = Math.round(lerp(P[i - 1][1], P[i][1], j / n)); for (let k = 0; k < w; k++) if (s.d[y * s.w + x + k]) s.d[y * s.w + x + k] = c; } } };

/* ---------- the real heart, seen from the front ----------
   c = how far through a squeeze (0..1), z = how crushed by the
   blood around it (0..1). Viewer's left is the patient's right. */
const HW = 128, HH = 136, heartCache = {};
const HEART = { cx: 72, cy: 86, wound: [55, 85] };
function heartPoint(p, c, z) {
  const s = 1 - .085 * c - .2 * z, sx = s - .03 * z, dx = p[0] - HEART.cx, dy = p[1] - 50;
  return [HEART.cx + dx * sx, 50 + dy * (s + .02 * z)];
}
function heartSprite(c, z) {
  c = Math.round(clamp(c) * 4) / 4; z = Math.round(clamp(z) * 8) / 8;
  const key = c + '/' + z; if (heartCache[key]) return heartCache[key];
  const s = canvas(HW, HH), q = p => heartPoint(p, c, z), at = (1 - c) * 1.4 - z * 4, push = c * 1.3;
  // vessels behind
  solid(s, tubeDepth([[42, 8], [42, 62]], 7.2 - z), 7, BLUE);                              // superior vena cava
  solid(s, tubeDepth([[52, 74], [46, 96], [44, 126]].map(p => [p[0], p[1] - 4 * z]), 6.5), 6, BLUE); // inferior vena cava
  for (const y of [47, 57]) solid(s, tubeDepth([[98, y], [118, y - 3]], 3.6), 3.5, RED, { lift: .1 });
  for (const [x, l] of [[62, 1], [73, -1], [84, 2]]) solid(s, tubeDepth([[x, 22], [x + l, 2]], 3.8), 3.6, RED);
  solid(s, tubeDepth(smoothOpen([[62, 62], [57, 42], [61, 25], [75, 18], [90, 23], [97, 38], [97, 58]]), 9 + push), 9, RED); // aorta
  solid(s, polyDepth(smooth([[92, 50], [104, 48], [110, 57], [104, 66], [92, 66]].map(q))), 8, PLUM, { lift: .1 });         // left atrium
  solid(s, tubeDepth(smoothOpen([[76, 66], [75, 50], [84, 39], [102, 35], [116, 36]]), 7.8 + push * .8), 7.5, BLUE);        // pulmonary artery
  solid(s, polyDepth(smooth([[34, 44], [48, 42], [57, 54], [56, 74], [46, 88], [34, 84], [27, 66]].map(p => [p[0] + (p[0] < 44 ? -at : at) * .6, p[1]]).map(q))), 13, PLUM, { lift: .08 }); // right atrium
  // ventricles
  const V = smooth([[46, 62], [60, 55], [78, 55], [96, 59], [109, 74], [113, 94], [107, 114], [96, 126], [80, 122], [60, 111], [43, 97], [38, 78]].map(q));
  solid(s, polyDepth(V), 26, RED, { tone: (x, y) => ((x - 78) * .55 + (y - 88) * .2) * -.0032 });
  const vein = (P, hi) => { const L = smoothOpen(P.map(q)); lineIn(s, L.map(p => [p[0] + 1, p[1]]), C.r0); lineIn(s, L, hi); };
  // fat and coronary arteries along the grooves
  const fat = smoothOpen([[46, 62], [60, 59], [76, 59]].map(q)); lineIn(s, fat, C.r5, 2); lineIn(s, fat.map(p => [p[0], p[1] + 1]), C.y3, 1);
  vein([[80, 58], [86, 72], [92, 88], [96, 104], [97, 119]], C.r4);
  vein([[87, 75], [98, 82], [104, 93]], C.r4); vein([[92, 90], [101, 99], [104, 109]], C.r4);
  vein([[90, 84], [80, 93], [74, 104]], C.r3); vein([[52, 62], [47, 76], [50, 92], [62, 105]], C.r4);
  return heartCache[key] = s;
}
function drawHeart(x, y, c, z = 0) { spr(heartSprite(c, z), x, y); }
const RV = [[49, 66], [62, 61], [77, 61], [83, 76], [88, 92], [92, 108], [90, 119], [78, 117], [60, 107], [46, 93], [43, 78]];
/* the stretchy bag round it */
const SAC = [[52, 46], [40, 52], [26, 66], [23, 88], [34, 112], [58, 128], [88, 135], [112, 126], [122, 104], [122, 78], [110, 54], [92, 46], [72, 50]];

/* ---------- the heart everybody draws ---------- */
const iconCache = {};
function iconHeart(r, c = 0, ramp = RED) {
  const key = r + '/' + c + '/' + ramp[2]; if (iconCache[key]) return iconCache[key];
  const S = r * 2 + 8, s = canvas(S, S), k = r / 30 * (1 - .07 * c), P = [];
  for (let i = 0; i < 90; i++) { const a = i / 90 * 2 * Math.PI, x = 16 * Math.sin(a) ** 3, y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a); P.push([S / 2 + x * 1.8 * k * (1 + .05 * c), S / 2 - 2 * k - y * 1.8 * k]); }
  return iconCache[key] = solid(s, polyDepth(P), r * .5, ramp, { blur: 3 });
}
const HP = [['.11.11.', '1w31331', '1333331', '1333331', '.13331.', '..131..', '...1...'], ['.11.11.', '1w31001', '1333001', '1333001', '.13301.', '..131..', '...1...'], ['.11.11.', '1001001', '1000001', '1000001', '.10001.', '..101..', '...1...']]
  .map(r => spriteFrom(r, { 1: C.w, w: C.r5, 3: C.r3, 0: C.K }));

/* ---------- arrow ----------
   from its tail to its tip, any angle. cut = hide this many pixels
   at the tip, where it is inside something. */
function arrow(x0, y0, x1, y1, o = {}) {
  const l = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / l, uy = (y1 - y0) / l, z = o.z || 1, at = (a, b) => [x0 + ux * a - uy * b, y0 + uy * a + ux * b];
  const quad = (a, b, c, d, col) => poly([at(a, c), at(b, c), at(b, d), at(a, d)], col), end = l - (o.cut || 0);
  const s = 1.6 * z;
  quad(3 * z, Math.min(end, l - 5 * z), -s - 1, s + 1, C.k);
  if (!o.cut) { poly([at(l - 9 * z, -2.4 * z - 1), at(l - 7 * z, -2.4 * z - 1), at(l + 1, 0), at(l - 7 * z, 2.4 * z + 1), at(l - 9 * z, 2.4 * z + 1)], C.k); }
  quad(3 * z, Math.min(end, l - 5 * z), -s, s, C.m2); quad(3 * z, Math.min(end, l - 5 * z), -s, -s + z, C.s3); quad(3 * z, Math.min(end, l - 5 * z), s - z * .9, s, C.m1);
  if (!o.cut) { poly([at(l - 9 * z, -2.4 * z), at(l - 7 * z, -2.4 * z), at(l, 0), at(l - 7 * z, 2.4 * z), at(l - 9 * z, 2.4 * z)], C.g); poly([at(l - 9 * z, -2.4 * z), at(l - 7 * z, -2.4 * z), at(l, 0), at(l - 9 * z, 0)], C.w); }
  // feathers
  for (const sgn of [-1, 1]) {
    const F = (i, c) => poly([at(4 * z - i, sgn * s), at(18 * z + i, sgn * s), at(13 * z, sgn * (s + 5 * z + i)), at(1 * z - i, sgn * (s + 6 * z + i))], c);
    F(1, C.k); F(0, sgn < 0 ? C.w : C.l);
    poly([at(8 * z, sgn * s), at(12 * z, sgn * s), at(8 * z, sgn * (s + 5.5 * z)), at(4.5 * z, sgn * (s + 5.8 * z))], sgn < 0 ? C.b2 : C.b1);
  }
  quad(0, 4 * z, -s - 1, s + 1, C.k); quad(1, 4 * z, -s, s, C.b2);
}
