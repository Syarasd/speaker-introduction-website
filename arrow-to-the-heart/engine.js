/* ============================================================
   engine.js : a tiny 8-bit picture machine
   Every frame is a 320 x 180 grid of palette numbers (one byte a
   pixel). Nothing is anti-aliased and no colour outside PAL can
   reach the screen. Plain script: runs in the browser and in Node.
   ============================================================ */
const W = 320, H = 180;
let fb = new Uint8Array(W * H);

/* ---------- palette ---------- */
const PAL = {
  k:'#0a0812', K:'#1a1226',                                           // blacks
  n:'#1c1c48', v:'#38225e', p:'#6c3c92', P:'#a868c8',                 // night, violet
  w:'#ffffff', l:'#cdd6e6', g:'#8490ac', d:'#4c5474', D:'#2c3050',    // white to slate
  r0:'#3e0820', r1:'#7c1030', r2:'#c42038', r3:'#f04c4c', r4:'#ff9880', r5:'#ffd6c4', // heart
  b0:'#14235c', b1:'#2850b4', b2:'#4c90f0', b3:'#a0d8ff',             // veins, sky
  s0:'#5a2c20', s1:'#8c4c30', s2:'#c07848', s3:'#eaa870',             // skin
  e0:'#0c4438', e1:'#1a8040', e2:'#58c040', e3:'#b8ec68',             // grass
  y0:'#7a4410', y1:'#c87418', y2:'#f8b020', y3:'#ffe868',             // yellow
  o:'#f07828',
  t0:'#083e4c', t1:'#10788a', t2:'#38b8b8', t3:'#a4f0dc',             // scrubs
  m0:'#3a2018', m1:'#6e4024', m2:'#a86c38'                            // wood
};
const C = {}, RGB = [];
Object.keys(PAL).forEach((k, i) => {
  C[k] = i + 1;                                                       // 0 = transparent
  RGB[i + 1] = [1, 3, 5].map(j => parseInt(PAL[k].substr(j, 2), 16));
});
RGB[0] = [0, 0, 0];

/* Four steps darker or lighter, the way old consoles faded: whole
   palette at once, never a smooth blend. */
let fade = 0, flash = 0, shakeX = 0, shakeY = 0;
function toRGBA(out) {
  const lut = new Uint32Array(64);
  const f = Math.max(0, Math.min(4, Math.round(fade))) / 4, w = Math.max(0, Math.min(4, Math.round(flash))) / 4;
  for (let i = 0; i < RGB.length; i++) {
    const c = RGB[i].map(v => { v = v * (1 - f); return Math.round(v + (255 - v) * w); });
    lut[i] = (255 << 24 | c[2] << 16 | c[1] << 8 | c[0]) >>> 0;
  }
  const sx = Math.round(shakeX), sy = Math.round(shakeY);
  if (!sx && !sy) { for (let i = 0; i < fb.length; i++) out[i] = lut[fb[i]]; return; }
  for (let y = 0; y < H; y++) {
    const yy = Math.max(0, Math.min(H - 1, y - sy)) * W;
    for (let x = 0; x < W; x++) out[y * W + x] = lut[fb[yy + Math.max(0, Math.min(W - 1, x - sx))]];
  }
}

/* ---------- drawing ---------- */
let cx0 = 0, cy0 = 0, cx1 = W, cy1 = H;                               // clip window
function clip(x, y, w, h) { cx0 = Math.max(0, x); cy0 = Math.max(0, y); cx1 = Math.min(W, x + w); cy1 = Math.min(H, y + h); }
function noclip() { cx0 = 0; cy0 = 0; cx1 = W; cy1 = H; }
const R0 = Math.round;
function px(x, y, c) { x = R0(x); y = R0(y); if (x >= cx0 && y >= cy0 && x < cx1 && y < cy1) fb[y * W + x] = c; }
function rect(x, y, w, h, c) {
  x = R0(x); y = R0(y); w = R0(w); h = R0(h);
  const a = Math.max(cx0, x), b = Math.min(cx1, x + w), t = Math.max(cy0, y), u = Math.min(cy1, y + h);
  if (b > a) for (let j = t; j < u; j++) fb.fill(c, j * W + a, j * W + b);
}
function cls(c) { fb.fill(c); }
function frame(x, y, w, h, c) { rect(x, y, w, 1, c); rect(x, y + h - 1, w, 1, c); rect(x, y, 1, h, c); rect(x + w - 1, y, 1, h, c); }
/* a box with its corner pixels knocked off */
function box(x, y, w, h, c) { rect(x + 1, y, w - 2, h, c); rect(x, y + 1, w, h - 2, c); }
function line(x0, y0, x1, y1, c) {
  x0 = R0(x0); y0 = R0(y0); x1 = R0(x1); y1 = R0(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let e = dx + dy, n = 0;
  for (;;) {
    px(x0, y0, c);
    if ((x0 === x1 && y0 === y1) || ++n > 900) break;
    const e2 = 2 * e;
    if (e2 >= dy) { e += dy; x0 += sx; }
    if (e2 <= dx) { e += dx; y0 += sy; }
  }
}
function thick(x0, y0, x1, y1, r, c) {                                // round-ended bar
  const l = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(l * 1.5));
  for (let i = 0; i <= n; i++) disc(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, r, c);
}
function disc(x, y, r, c) { ell(x, y, r, r, c); }
function ell(x, y, rx, ry, c) {
  for (let j = Math.ceil(y - ry); j <= y + ry; j++) {
    const k = 1 - ((j - y) / ry) ** 2; if (k < 0) continue;
    const s = rx * Math.sqrt(k), a = Math.ceil(x - s), b = Math.floor(x + s);
    rect(a, j, b - a + 1, 1, c);
  }
}
function ring(x, y, r, c, w = 1) {
  for (let j = Math.floor(y - r - 1); j <= y + r + 1; j++) for (let i = Math.floor(x - r - 1); i <= x + r + 1; i++) {
    const d = Math.hypot(i - x, j - y); if (d <= r && d > r - w) px(i, j, c);
  }
}
function poly(pts, c) {
  let t = 1e9, b = -1e9; for (const p of pts) { t = Math.min(t, p[1]); b = Math.max(b, p[1]); }
  for (let y = Math.max(cy0, Math.floor(t)); y <= Math.min(cy1 - 1, Math.ceil(b)); y++) {
    const xs = [], yy = y + .5;
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
      if ((ay <= yy) !== (by <= yy)) xs.push(ax + (yy - ay) / (by - ay) * (bx - ax));
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) { const a = Math.round(xs[i]), e = Math.round(xs[i + 1]); rect(a, y, e - a, 1, c); }
  }
}
/* ordered dither: v 0..1 is how much of c lands */
const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bay = (x, y) => (BAY[(y & 3) * 4 + (x & 3)] + .5) / 16;
function dith(x, y, w, h, c, v) {
  x = R0(x); y = R0(y);
  for (let j = Math.max(cy0, y); j < Math.min(cy1, y + h); j++) for (let i = Math.max(cx0, x); i < Math.min(cx1, x + w); i++)
    if ((typeof v === 'function' ? v(i, j) : v) > bay(i, j)) fb[j * W + i] = c;
}
/* vertical bands of colour with dithered seams */
function sky(y0, y1, cols) {
  const n = cols.length;
  for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) {
    const f = (y - y0) / (y1 - y0) * n - .5, i = Math.floor(f);
    const k = Math.max(0, Math.min(n - 1, (f - i - .5) * 1.8 + .5 > bay(x, y) ? i + 1 : i));
    if (x >= cx0 && x < cx1 && y >= cy0 && y < cy1) fb[y * W + x] = cols[k];
  }
}

/* ---------- sprites ---------- */
function spriteFrom(rows, map) {
  const h = rows.length, w = Math.max(...rows.map(r => r.length)), d = new Uint8Array(w * h);
  rows.forEach((r, y) => [...r].forEach((ch, x) => { d[y * w + x] = map[ch] || 0; }));
  return { w, h, d };
}
function spr(s, x, y, o = {}) {
  x = R0(x); y = R0(y); const z = o.z || 1;
  for (let j = 0; j < s.h * z; j++) {
    const yy = y + j; if (yy < cy0 || yy >= cy1) continue;
    const sy = (o.fy ? s.h - 1 - (j / z | 0) : j / z | 0) * s.w;
    for (let i = 0; i < s.w * z; i++) {
      const c = s.d[sy + (o.fx ? s.w - 1 - (i / z | 0) : i / z | 0)];
      if (!c) continue;
      const xx = x + i;
      if (xx >= cx0 && xx < cx1) fb[yy * W + xx] = o.c || (o.map ? o.map[c] || c : c);
    }
  }
}

/* ---------- type: Press Start 2P (SIL Open Font License), as bitmaps ---------- */
const GLYPHS = '000000000000000038383830300030006c6c6c00000000006cfe6c6c6cfe6c00107cd07c16fc100062a4c810264a8c0070d8d870dacc7e0030303000000000000c18303030180c006030181818306000006c38fe386c00000018187e1818000000000000003030600000007e0000000000000000003030000204081020408000384cc6c6c66438001838181818187e007cc60e3c78e0fe007e0c183c06c67c001c3c6cccfe0c0c00fcc0fc0606c67c003c60c0fcc6c67c00fec60c183030300078c4e4789e867c007cc6c67e060c7800003030003030000000303000303060000c18306030180c000000fe00fe0000006030180c183060007cfec60c380038007c82baaabe807c00386cc6c6fec6c600fcc6c6fcc6c6fc003c66c0c0c0663c00f8ccc6c6c6ccf800fec0c0fcc0c0fe00fec0c0fcc0c0c0003e60c0cec6663e00c6c6c6fec6c6c6007e18181818187e000606060606c67c00c6ccd8f0f8dcce006060606060607e00c6eefed6d6c6c600c6e6f6decec6c6007cc6c6c6c6c67c00fcc6c6c6fcc0c0007cc6c6c6decc7a00fcc6c6cef8dcce007cc6c07c06c67c007e18181818181800c6c6c6c6c6c67c00c6c6c6ee7c381000d6d6d6d6feee4400c6c66c386cc6c6006666663c18181800fe0e1c3870e0fe003c30303030303c0080402010080402007818181818187800386c00000000000000000000000000fe100800000000000000007c067ec67e00c0c0fcc6c6c67c0000007ec0c0c07e0006067ec6c6c67e0000007cc6fec07c000e187e181818180000007ec6c67e067cc0c0fcc6c6c6c6001800381818187e000c001c0c0c0c0c78c0c0c6ccf8ccc6003818181818187e000000fcb6b6b6b6000000fcc6c6c6c60000007cc6c6c67c000000fcc6c6fcc0c000007ec6c67e060600006e706060600000007cc07c06fc0018187e18181818000000c6c6c6c67e0000006666663c18000000d6d6d6d66c000000c66c386cc6000000c6c6c67e067c0000fe1c3870fe000c18183018180c0018181818181818006030301830306000000070ba1c000000';
const glyph = ch => { const i = ch.charCodeAt(0) - 32; return i >= 0 && i < 95 ? i * 16 : 0; };
const rowOf = (g, y) => parseInt(GLYPHS.substr(g + y * 2, 2), 16);
function text(s, x, y, c, o = {}) {
  s = String(s); x = R0(x); y = R0(y);
  if (o.al === 'c') x -= s.length * 4; if (o.al === 'r') x -= s.length * 8;
  if (o.out) for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) text(s, x + a, y + b, o.out);
  if (o.sh) text(s, x + 1, y + 1, o.sh);
  for (let i = 0; i < s.length; i++) {
    if (s[i] === ' ') continue; const g = glyph(s[i]);
    for (let j = 0; j < 8; j++) { const b = rowOf(g, j); for (let k = 0; k < 8; k++) if (b >> (7 - k) & 1) px(x + i * 8 + k, y + j, c); }
  }
}
/* Large lettering: the 8 px face doubled with Scale2x once or twice,
   so the curves are redrawn at screen resolution, not fat blocks. */
const bigCache = {};
function bigMask(s, times) {
  const key = times + s; if (bigCache[key]) return bigCache[key];
  let w = s.length * 8, h = 8, m = new Uint8Array(w * h);
  for (let i = 0; i < s.length; i++) for (let j = 0; j < 8; j++) { const b = rowOf(glyph(s[i]), j); for (let k = 0; k < 8; k++) m[j * w + i * 8 + k] = b >> (7 - k) & 1; }
  for (let t = 0; t < times; t++) {
    const n = new Uint8Array(w * h * 4), at = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? 0 : m[y * w + x];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const P = at(x, y), A = at(x, y - 1), B = at(x + 1, y), Cc = at(x - 1, y), Dd = at(x, y + 1), q = (y * 2) * (w * 2) + x * 2;
      n[q] = Cc === A && Cc !== Dd && A !== B ? A : P;
      n[q + 1] = A === B && A !== Cc && B !== Dd ? B : P;
      n[q + w * 2] = Dd === Cc && Dd !== B && Cc !== A ? Cc : P;
      n[q + w * 2 + 1] = B === Dd && B !== A && Dd !== Cc ? Dd : P;
    }
    m = n; w *= 2; h *= 2;
  }
  return bigCache[key] = { w, h, d: m };
}
function big(s, x, y, o) {                                            // o: times, ramp[], out, sh, al
  const m = bigMask(s, o.times || 1), W2 = m.w; x = R0(o.al === 'c' ? x - W2 / 2 : x); y = R0(y);
  const put = (dx, dy, c) => { for (let j = 0; j < m.h; j++) for (let i = 0; i < W2; i++) if (m.d[j * W2 + i]) px(x + i + dx, y + j + dy, typeof c === 'function' ? c(i, j) : c); };
  if (o.sh) for (let d = 1; d <= (o.sd || 2); d++) for (const [a, b] of [[-1, 0], [1, 0], [0, 1], [0, 0]]) put(d + a, d + b, o.sh);
  if (o.out) for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) put(a, b, o.out);
  const n = o.ramp.length; put(0, 0, (i, j) => { const f = j / (m.h - (o.times === 2 ? 4 : 2)) * n; return o.ramp[Math.max(0, Math.min(n - 1, Math.floor(f + (bay(i, j) - .5) * .7)))]; });
}

/* draw something on its own layer, then lay it down with a one-pixel outline */
const layer = new Uint8Array(W * H);
function group(fn, out) {
  const save = fb; fb = layer; layer.fill(0); fn(); fb = save;
  for (let y = cy0; y < cy1; y++) for (let x = cx0; x < cx1; x++) {
    const i = y * W + x;
    if (layer[i]) fb[i] = layer[i];
    else if (out && ((x && layer[i - 1]) || (x < W - 1 && layer[i + 1]) || (y && layer[i - W]) || (y < H - 1 && layer[i + W]))) fb[i] = out;
  }
}
/* recolour what is already drawn */
function remap(x, y, w, h, f) { for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) for (let i = Math.max(0, x); i < Math.min(W, x + w); i++) fb[j * W + i] = f(fb[j * W + i], i, j); }
function iris(x, y, r, c = C.k) { remap(0, 0, W, H, (v, i, j) => Math.hypot(i - x, j - y) > r ? c : v); }

/* ---------- maths ---------- */
const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const eo = k => 1 - (1 - k) ** 3, ei = k => k ** 3, es = k => k * k * (3 - 2 * k);
const eb = k => { const c = 1.70158; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; };
const hash = (a, b = 0) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
/* piecewise line through [time, value] pairs */
function curve(pts, t) {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (t < pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], (t - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]));
  return pts[pts.length - 1][1];
}
