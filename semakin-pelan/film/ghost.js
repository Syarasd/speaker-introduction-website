// Her. In a world made of cuts she is the part of the block that nobody dared to carve: flat, white, without shadow.
// The only lines on her are her hair.
import * as THREE from 'three';
import { rng, trim } from './plants.js';

const lerp = (a, b, t) => a + (b - a) * t, TAU = Math.PI * 2;
export const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };

// A line that thins out: pts [[x, y], ...], width from w0 to w1.
export function ribbon(c, pts, w0, w1, pow = 1) {
  const L = [], R = []; for (let i = 0; i < pts.length; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, w = lerp(w0, w1, Math.pow(i / (pts.length - 1), pow)) / 2; L.push([pts[i][0] - (dy / l) * w, pts[i][1] + (dx / l) * w]); R.unshift([pts[i][0] + (dy / l) * w, pts[i][1] - (dx / l) * w]); }
  c.beginPath(); [...L, ...R].forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath(); c.fill();
}
export const bez = (a, b, c, d, n = 12) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return [k[0] * a[0] + k[1] * b[0] + k[2] * c[0] + k[3] * d[0], k[0] * a[1] + k[1] * b[1] + k[2] * c[1] + k[3] * d[1]]; });
export const spline = (p, n = 8) => { const o = []; for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)]; for (let j = 0; j < n; j++) { const t = j / n, f = (k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t); o.push([f(0), f(1)]); } } o.push(p.at(-1)); return o; };

// Five fingers, each a good deal too long. dir: where the hand points, spread: how far it opens.
export function hand(c, x, y, dir, { len = 0.15, wide = 0.036, spread = 0.10, curl = 0, side = 1, r = Math.random, gap = null } = {}) {
  const u = [Math.cos(dir), Math.sin(dir)], v = [-u[1] * side, u[0] * side], at = (a, b) => [x + u[0] * a + v[0] * b, y + u[1] * a + v[1] * b];
  ribbon(c, [at(-0.03, 0), at(0.02, 0), at(0.065, 0.002)], wide * 0.72, wide * 1.12);
  for (let i = 0; i < 4; i++) { const f = i / 3 - 0.5, l = len * [0.92, 1.08, 1, 0.78][i] * (0.96 + 0.08 * r()), a = dir + f * spread * side * 2.2, b0 = at(0.058, f * wide * 0.92), k = curl * (0.8 + 0.4 * r()) * side; const p1 = [b0[0] + Math.cos(a) * l * 0.42, b0[1] + Math.sin(a) * l * 0.42], a2 = a - k * 0.7, p2 = [p1[0] + Math.cos(a2) * l * 0.33, p1[1] + Math.sin(a2) * l * 0.33], a3 = a2 - k * 0.8, p3 = [p2[0] + Math.cos(a3) * l * 0.30, p2[1] + Math.sin(a3) * l * 0.30];
    ribbon(c, spline([b0, p1, p2, p3], 6), 0.0125, 0.0036, 0.8); c.beginPath(); c.arc(p1[0], p1[1], 0.0067, 0, TAU); c.fill(); c.beginPath(); c.arc(p2[0], p2[1], 0.0054, 0, TAU); c.fill();
    if (gap && i) { c.save(); c.fillStyle = gap; const q = at(0.045, (i / 3 - 0.5 - 1 / 6) * wide * 0.92); ribbon(c, [q, at(0.075, (i / 3 - 0.5 - 1 / 6) * wide * 0.98)], 0.0005, 0.003); c.restore(); } }
  const t0 = at(0.0, -wide * 0.42), t1 = at(0.045, -wide * 1.05), t2 = at(0.095, -wide * 1.12); ribbon(c, spline([t0, t1, t2], 6), 0.013, 0.004, 0.8);
}

const WHITE = '#fff', HAIR = '#050505';
// One figure, 1.7 m tall, on a sheet whose lower edge is the ground. All lengths in metres.
export function ghost({ seed = 1, scale = 420, tilt = 0.3, drop = 0.05, lean = 0, sway = 0, armL = [0.10, 0.05], armR = [0.10, 0.05], hair = 1, cover = 0.9, gap = 0.012, back = false, crouch = false, wind = 0, width = 1.7, height = 2.05, below = 0.1, spread = 0.10, eyes = 1 } = {}) {
  const r = rng(seed), R = (a, b) => a + (b - a) * r(), C = sheet(width * scale, height * scale), c = C.getContext('2d'); c.translate(C.width / 2, (height - below) * scale); c.scale(scale, -scale); c.fillStyle = WHITE; c.lineJoin = 'round';
  const k = crouch ? 0.52 : 1, hipY = crouch ? 0.30 : 0.93, chY = crouch ? 0.74 : 1.33, nkY = crouch ? 0.92 : 1.475, hdY = nkY + 0.135 - drop, lx = (y) => lean * Math.pow(Math.max(y, 0) / 1.6, 1.5) + sway * Math.pow(1 - Math.min(1, y / 1.4), 2);
  // the dress
  const prof = crouch ? [[nkY - 0.02, 0.048], [nkY - 0.055, 0.12], [nkY - 0.10, 0.165], [chY - 0.05, 0.155], [0.52, 0.19], [0.34, 0.27], [0.16, 0.29], [0.04, 0.25]] : [[nkY - 0.005, 0.044], [nkY - 0.04, 0.09], [nkY - 0.075, 0.158], [chY, 0.150], [1.12, 0.112], [0.95, 0.142], [0.62, 0.165], [0.40, 0.185]];
  const Lp = spline(prof.map(([y, w]) => [lx(y) - w * (1 + R(-0.03, 0.03)), y])), Rp = spline(prof.map(([y, w]) => [lx(y) + w * (1 + R(-0.03, 0.03)), y])).reverse(); c.beginPath(); [...Lp, ...Rp].forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.closePath(); c.fill();
  const y0 = crouch ? 0.22 : 0.62, w0 = crouch ? 0.27 : 0.165, n = 34; for (let i = 0; i < n; i++) { const u = (i / (n - 1)) * 2 - 1, long = Math.pow(r(), 2.2), e = crouch ? 0.02 - long * 0.42 : 0.24 - long * 0.30, xe = lx(e) + u * (w0 * 1.45 + 0.06 * long) + R(-0.03, 0.03) + wind * 0.35 * long; ribbon(c, bez([lx(y0) + u * w0 * 0.80, y0 + 0.05], [lx(y0) + u * w0 * 0.99, y0 - 0.14 * k], [xe - R(-0.02, 0.03), e + 0.16 * k], [xe, e], 9), 0.046, 0.0015, 1.5); }
  // arms with torn sleeves
  const arm = (s, [a1, a2]) => { const S = [lx(nkY) + s * 0.130, nkY - 0.082], e = [S[0] + s * Math.sin(a1) * 0.29, S[1] - Math.cos(a1) * 0.29], b = a1 + a2, w = [e[0] + s * Math.sin(b) * 0.27, e[1] - Math.cos(b) * 0.27], end = [e[0] + s * Math.sin(b) * 0.20, e[1] - Math.cos(b) * 0.20];
    c.beginPath(); c.arc(S[0], S[1], 0.0412, 0, TAU); c.fill(); ribbon(c, spline([S, e, end], 8), 0.082, 0.076); ribbon(c, [e, w], 0.036, 0.026); for (let i = 0; i < 12; i++) { const q = (i / 11 - 0.5) * 0.072, px = -Math.cos(b), py = -s * Math.sin(b), L = 0.03 + Math.pow(r(), 2) * 0.17; ribbon(c, [[end[0] + px * q, end[1] + py * q], [end[0] + px * q * 1.2 + s * Math.sin(b) * L * 0.4, end[1] + py * q * 1.2 - L * 0.6], [end[0] + px * q * 1.3 + s * Math.sin(b) * L * 0.4 + R(-0.01, 0.01), end[1] + py * q * 1.3 - L]], 0.013, 0.001, 1.4); }
    hand(c, w[0], w[1], Math.atan2(-Math.cos(b), s * Math.sin(b)), { side: s, spread, curl: 0.25, r }); };
  if (armL) arm(-1, armL); if (armR) arm(1, armR);
  // the head, bent on a neck that is a little too long
  const nx = lx(nkY), hx = lx(hdY) + Math.sin(tilt) * 0.075, T = -tilt, rot = (x, y) => [hx + x * Math.cos(T) - y * Math.sin(T), hdY + x * Math.sin(T) + y * Math.cos(T)];
  ribbon(c, spline([[nx, nkY - 0.05], [lerp(nx, hx, 0.45), nkY + 0.02], rot(0, -0.05)], 6), 0.078, 0.066);
  if (!back) { const F = []; for (let i = 0; i <= 40; i++) { const a = (i / 40) * TAU, s = Math.sin(a), q = Math.cos(a) * 0.074 * (s < 0 ? 1 - 0.34 * s * s : 1); F.push(rot(q, s * 0.110 - 0.002)); } c.beginPath(); F.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.fill();
    if (eyes) { c.fillStyle = HAIR; for (const s of [-1, 1]) { const e = rot(s * 0.030, 0.006); c.save(); c.translate(...e); c.rotate(T + s * 0.10); c.beginPath(); c.ellipse(0, 0, 0.0165, 0.0125, 0, 0, TAU); c.fill(); c.restore(); for (let j = 0; j < 4; j++) { const q = rot(s * 0.030 + R(-0.010, 0.010), -0.004); ribbon(c, [q, [q[0] + R(-0.002, 0.002), q[1] - R(0.010, 0.030)]], 0.003, 0.0006); } } const m = spline([rot(-0.026, -0.050), rot(-0.012, -0.059), rot(0.014, -0.060), rot(0.031, -0.046)], 6); ribbon(c, m, 0.0015, 0.004); c.fillStyle = WHITE; } }
  // hair
  c.fillStyle = HAIR; c.beginPath(); const cap = []; for (let i = 0; i <= 24; i++) { const a = lerp(-0.42, Math.PI + 0.42, i / 24); cap.push(rot(Math.cos(a) * 0.089, Math.sin(a) * 0.122 + 0.004)); } if (back) cap.push(rot(-0.075, -0.09), rot(0.075, -0.09)); else for (let i = 24; i >= 0; i--) { const a = lerp(-0.30, Math.PI + 0.30, i / 24); cap.push(rot(Math.cos(a) * 0.070, Math.sin(a) * 0.070 + 0.045)); } cap.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.fill();
  const N = Math.round((back ? 330 : 250) * (0.6 + 0.4 * hair)), fringe = R(-0.4, 0.4);
  for (let i = 0; i < N; i++) { const front = !back && r() < cover * 0.62, a = front ? R(0.55, 2.6) : (r() < 0.5 ? R(-0.25, 0.9) : R(2.25, 3.4)); let s0, s1, xx;
    if (back) { const q = R(-1, 1); s0 = rot(q * 0.085, 0.09 * Math.sqrt(1 - q * q) + 0.02); s1 = [s0[0] + q * 0.045, hdY - 0.14]; xx = q * 0.17; }
    else if (front) { const q = R(-1, 1); s0 = rot(q * 0.03 + fringe * 0.03, 0.118); const face = q * 0.080; if (Math.abs(face - gap * 2.2 - 0.012) < gap && r() < 0.95) continue; s1 = rot(face * 1.12, 0.0); xx = face * 1.5; }
    else { s0 = rot(Math.cos(a) * 0.087, Math.sin(a) * 0.118); const q = Math.cos(a) > 0 ? 1 : -1; s1 = rot(q * R(0.080, 0.108), -0.05); xx = q * R(0.07, 0.17); }
    const L = (crouch ? 0.72 : 0.92) * hair * R(0.55, 1.05), yb = hdY - L, xb = lx(Math.max(yb, 0.3)) + (hx - lx(hdY)) * 0.8 + xx * R(0.8, 1.35) + wind * L * R(0.1, 0.5); const mid = [lerp(s1[0], xb, 0.35) + R(-0.012, 0.012), lerp(s1[1], yb, 0.42)];
    c.fillStyle = r() < 0.07 ? '#8a8a8a' : HAIR; ribbon(c, spline([s0, s1, mid, [xb + R(-0.02, 0.02), yb]], 7), R(0.006, 0.013), 0.0012, 1.6); }
  return { canvas: C, x: -width / 2, y: -below, w: width, h: height };
}

// The hand that is laid on a shoulder: 46 cm by 34 cm, the wrist comes in from the right, the fingers hang down.
export function touch(scale = 2400) {
  const w = 0.46, h = 0.34, C = sheet(w * scale, h * scale), c = C.getContext('2d'); c.scale(scale, scale);
  const finger = (p, w0, grow) => { const q = spline(p, 14), n = q.length - 1, L = [], M = []; q.forEach((e, i) => { const t = i / n, a = q[Math.max(0, i - 1)], b = q[Math.min(n, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, bump = Math.exp(-(((t - 0.36) / 0.055) ** 2)) * 0.0030 + Math.exp(-(((t - 0.68) / 0.05) ** 2)) * 0.0022, k = (lerp(w0, 0.0062, Math.pow(t, 0.8)) * (t > 0.86 ? 1 - Math.pow((t - 0.86) / 0.14, 1.6) * 0.86 : 1)) / 2 + bump + grow; L.push([e[0] - (dy / l) * k, e[1] + (dx / l) * k]); M.unshift([e[0] + (dy / l) * k, e[1] - (dx / l) * k]); }); c.beginPath(); [...L, ...M].forEach((e, i) => (i ? c.lineTo(...e) : c.moveTo(...e))); c.closePath(); c.fill(); };
  const F = [[[0.262, 0.092], [0.196, 0.066], [0.112, 0.072], [0.072, 0.120], [0.056, 0.190]], [[0.262, 0.104], [0.194, 0.090], [0.118, 0.104], [0.088, 0.170], [0.082, 0.262]], [[0.262, 0.114], [0.196, 0.114], [0.142, 0.134], [0.122, 0.204], [0.124, 0.312]], [[0.264, 0.122], [0.206, 0.134], [0.170, 0.160], [0.158, 0.214], [0.164, 0.288]]];
  c.fillStyle = WHITE; const arm = () => { c.fillStyle = WHITE; c.beginPath(); [...spline([[0.47, 0.048], [0.40, 0.050], [0.335, 0.056], [0.280, 0.060], [0.236, 0.066]], 10), ...spline([[0.222, 0.092], [0.226, 0.122], [0.240, 0.142], [0.282, 0.142], [0.335, 0.122], [0.40, 0.108], [0.47, 0.104]], 10)].forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.closePath(); c.fill(); };
  F.forEach((p, i) => { c.fillStyle = '#000'; finger(p, 0.0245 - i * 0.0008, 0.0028); c.fillStyle = WHITE; finger(p, 0.0245 - i * 0.0008, 0); c.fillStyle = '#000'; const q = spline(p, 14); for (const [t, n, l] of [[0.36, 4, 0.0066], [0.68, 3, 0.0046]]) for (let j = 0; j < n; j++) { const k = Math.round((t - 0.014 + j * 0.0125) * (q.length - 1)), e = q[k], g = q[k + 1], dx = g[0] - e[0], dy = g[1] - e[1], m = Math.hypot(dx, dy) || 1; ribbon(c, [[e[0] - (dy / m) * l, e[1] + (dx / m) * l], [e[0] + dx * 0.5, e[1] + dy * 0.5], [e[0] + (dy / m) * l * 0.5, e[1] - (dx / m) * l * 0.5]], 0.0012, 0.0002); } });
  arm(); c.fillStyle = '#000'; for (const [x, y, x2, y2] of [[0.330, 0.076, 0.246, 0.078], [0.330, 0.088, 0.244, 0.099], [0.330, 0.098, 0.250, 0.119]]) ribbon(c, spline([[x, y], [(x + x2) / 2, (y + y2) / 2 - 0.002], [x2, y2]], 8), 0.0002, 0.0019);
  return { canvas: C, x: 0, y: 0, w, h };
}

// Her face from a hand's width away, for a frame of 1920 × 1080 with room to move. mouth: how far it is open.
// Nothing here is shaded: pits are black, everything else is the bare white block.
export function visage(W = 2400, H = 1350, { seed = 11, mouth = 1, look = 0, tilt = 0.10 } = {}) {
  const C = sheet(W, H), c = C.getContext('2d'), r = rng(seed), R = (a, b) => a + (b - a) * r(), s = W / 2400, w = 2400, h = 1350, X = w / 2, INK = '#040404'; c.scale(s, s); c.fillStyle = INK; c.fillRect(0, 0, w, h); c.translate(X, h * 0.52); c.rotate(tilt); c.translate(-X, -h * 0.52);
  const line = (p, a, b, k = 1) => ribbon(c, spline(p, 12), a, b, k), swell = (p, w0, w1) => { const m = p.length >> 1; ribbon(c, p.slice(0, m + 1), w0, w1); ribbon(c, p.slice(m).reverse(), w0, w1); }, shape = (p) => { c.beginPath(); p.forEach((q, i) => (i ? c.lineTo(...q) : c.moveTo(...q))); c.closePath(); };
  // the blank: long, with a jaw that has dropped too far
  c.fillStyle = WHITE; shape(spline([[X - 60, -160], [X - 420, 0], [X - 545, 330], [X - 520, 640], [X - 455, 960], [X - 330, 1290], [X - 200, 1560], [X + 200, 1560], [X + 345, 1290], [X + 470, 960], [X + 540, 640], [X + 560, 330], [X + 430, 0], [X + 60, -160]], 10)); c.fill(); c.fillStyle = INK;
  // skin drawn tight: hollows of the temple and of the cheek
  for (const q of [-1, 1]) for (let i = 0; i < 150; i++) { const y = -40 + i * 9.6 + R(-3, 3), edge = 560 - 250 * Math.pow(Math.abs(y - 420) / 900, 2.0), hol = Math.exp(-(((y - 800) / 170) ** 2)) * 240 + Math.exp(-(((y - 150) / 150) ** 2)) * 90, l = 60 + hol + R(0, 70); line([[X + q * (edge + 24), y + 18], [X + q * (edge - l * 0.5), y + 6], [X + q * (edge - l), y - 12 + R(-6, 6)]], 10.5, 0.4, 0.75); }
  const eye = (cx, cy, q, k, dx, dy) => {
    const ew = 150 * k, eh = 84 * k;
    // the pit
    c.beginPath(); for (let i = 0; i <= 80; i++) { const a = (i / 80) * TAU, z = 1 + 0.07 * Math.sin(a * 3 + q) + R(-0.02, 0.02), px = cx + Math.cos(a) * ew * 1.34 * z, py = cy + 10 + Math.sin(a) * (Math.sin(a) > 0 ? eh * 1.95 : eh * 1.72) * z; if (i) c.lineTo(px, py); else c.moveTo(px, py); } c.closePath(); c.fill();
    for (let i = 0; i < 420; i++) { const a = R(0, TAU), up = Math.sin(a) < 0, bx = cx + Math.cos(a) * ew * 1.22, by = cy + 10 + Math.sin(a) * eh * (up ? 1.55 : 1.8), L = (up ? R(20, 90) : R(30, 170)) * (0.6 + 0.6 * Math.max(0, Math.sin(a))), tw = R(-0.5, 0.5), ex = bx + Math.cos(a + tw) * L, ey = by + Math.sin(a + tw) * L; line([[bx, by], [(bx + ex) / 2 + R(-8, 8), (by + ey) / 2 + R(-6, 6)], [ex, ey]], R(6, 15), 0.4, 0.8); }
    // what ran out of it, and dried
    for (let i = 0; i < 11; i++) { const x0 = cx + R(-0.8, 0.8) * ew, L = R(140, 560) * (i % 3 ? 0.6 : 1), wv = R(-20, 20); line([[x0, cy + eh * 1.5], [x0 + wv * 0.4, cy + eh * 1.6 + L * 0.35], [x0 + wv, cy + eh * 1.6 + L * 0.7], [x0 + wv * 1.2, cy + eh * 1.6 + L]], R(5, 13), 0.6, 0.7); }
    // the ball, open wider than lids allow
    c.save(); c.fillStyle = WHITE; shape(spline([[cx - ew * 0.94, cy + 8 * q], [cx - ew * 0.52, cy - eh * 0.80], [cx + ew * 0.06, cy - eh * 1.02], [cx + ew * 0.60, cy - eh * 0.72], [cx + ew * 0.95, cy - 6 * q], [cx + ew * 0.56, cy + eh * 0.72], [cx - ew * 0.02, cy + eh * 0.94], [cx - ew * 0.58, cy + eh * 0.70], [cx - ew * 0.94, cy + 8 * q]], 9)); c.fill(); c.clip(); c.fillStyle = INK;
    const ix = cx + dx, iy = cy + dy; for (let i = 0; i < 58; i++) { const d = r() < 0.5 ? 1 : -1, x0 = cx + d * ew * R(0.72, 1), y0 = cy + R(-1, 1) * eh * 0.8; line([[x0, y0], [lerp(x0, ix, 0.25) + R(-8, 8), y0 + R(-12, 12)], [lerp(x0, ix, R(0.35, 0.74)), lerp(y0, iy, 0.5) + R(-12, 12)]], R(1.6, 4), 0.4); }
    for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU + R(-0.06, 0.06), k0 = R(20, 26) * k, k1 = R(33, 45) * k; ribbon(c, [[ix + Math.cos(a) * k0, iy + Math.sin(a) * k0], [ix + Math.cos(a) * k1, iy + Math.sin(a) * k1]], 3.4, 0.6); } c.beginPath(); c.arc(ix, iy, 14.5 * k, 0, TAU); c.fill();
    for (let i = 0; i <= 70; i++) { const t = i / 70, px = cx + (t * 2 - 1) * ew, k0 = Math.sin(Math.PI * t); line([[px, cy - eh * 1.12 * k0 - 4], [px + R(-2, 2), cy - eh * 1.12 * k0 + R(10, 40) * k0]], 7, 0.5); } c.restore(); c.fillStyle = INK; };
  eye(X - 236, 395, -1, 1.0, 10 + look, 2); eye(X + 252, 372, 1, 1.12, -14 + look, 6);
  // two holes where a nose should be
  for (const q of [-1, 1]) { shape(spline([[X + 4 + q * 16, 742], [X + 4 + q * 30, 690], [X + 4 + q * 50, 716], [X + 4 + q * 52, 756], [X + 4 + q * 30, 768], [X + 4 + q * 16, 742]], 8)); c.fill(); for (let i = 0; i < 16; i++) line([[X + 4 + q * (58 + i * 3), 500 + i * 8], [X + 4 + q * (46 + i * 4), 610 + i * 6], [X + 4 + q * (66 + i * 5), 716 + i * 3]], 0.4, 7 - i * 0.40); }
  // the laugh that makes no sound: a hole, torn upward at the corners
  const my = 868, op = 500 * mouth, jag = Array.from({ length: 82 }, () => R(-1, 1)), mw = 372, up = (t) => { const u = t * 2 - 1; return [X + 4 + u * mw, my - 168 * Math.pow(Math.abs(u), 2.6) + jag[Math.round(t * 80)] * 5]; }, dn = (t) => { const u = up(t), k = Math.pow(Math.sin(Math.PI * t), 0.50); return [lerp(u[0], X + 4, 0.10 + 0.10 * k), u[1] + op * k + jag[80 - Math.round(t * 80)] * 7]; }, Ts = Array.from({ length: 81 }, (_, i) => i / 80), hole = [...Ts.map(up), ...[...Ts].reverse().map(dn)];
  for (const q of [-1, 1]) for (let i = 0; i < 30; i++) { const o = i * 10.5, z = 1 - i / 31; line([[X + 4 + q * (74 + o * 0.5), 770 - i * 4 + R(-4, 4)], [X + 4 + q * (mw * 0.70 + o * 0.7), 752 - i * 7], [X + 4 + q * (mw + 30 + o * 0.55), 724 + i * 4], [X + 4 + q * (mw + 26 + o * 0.42), 880 + i * 7], [X + 4 + q * (mw - 70 + o * 0.44), 1120 + i * 12 + R(-12, 12)]], 0.5 + 6 * z * z, 0.6 + 9 * z); }
  shape(hole); c.fill();
  for (let i = 0; i < 90; i++) { const t = lerp(0.03, 0.97, i / 89) + R(-0.006, 0.006), u = up(clamp01(t)), d = dn(clamp01(t)), k = Math.sin(Math.PI * t); line([[u[0], u[1] + 4], [u[0] + (t - 0.5) * 24, u[1] - R(16, 66) * (0.35 + k)]], R(4, 11), 0.5); line([[d[0], d[1] - 4], [d[0] + (t - 0.5) * 40, d[1] + R(20, 96) * (0.3 + k)]], R(5, 12), 0.5); }
  c.save(); shape(hole); c.clip(); for (let i = 0; i < 26; i++) { const q = i % 2 ? 1 : -1, t = 0.5 + q * lerp(0.30, 0.492, Math.pow(r(), 0.7)), u = up(t), d = dn(t), m = [lerp(u[0], d[0], 0.5) + q * R(-14, 2), lerp(u[1], d[1], R(0.42, 0.6))]; c.fillStyle = WHITE; line([[u[0], u[1] - 8], m], R(5, 15), R(0.8, 2.4), 0.6); line([[d[0], d[1] + 8], m], R(5, 15), R(0.8, 2.4), 0.6); }
  // a few teeth, far back, that do not belong together
  for (const [t, l, a, g] of [[0.33, 46, 9, 150], [0.375, 62, 11, 190], [0.43, 40, 10, 170], [0.545, 58, 12, 185], [0.60, 36, 9, 150], [0.665, 54, 10, 140]]) { const u = up(t); c.fillStyle = `rgb(${g},${g},${g})`; const k = R(-5, 5); shape(spline([[u[0] - a, u[1] - 8], [u[0] - a * 0.8, u[1] + l * 0.6], [u[0] + k, u[1] + l], [u[0] + a * 0.8, u[1] + l * 0.55], [u[0] + a, u[1] - 8]], 5)); c.fill(); } c.restore(); c.fillStyle = INK;
  // hair, parted at the crown, falls in front of everything
  const lock = (x0, y0, x1, x2, w0, w1, tone) => { c.fillStyle = tone; line([[x0, y0], [lerp(x0, x1, 0.72) + (x1 > X ? 46 : -46), h * 0.14], [x1, h * 0.46], [lerp(x1, x2, 0.6) + R(-14, 14), h * 0.80], [x2, h + 220]], w0, w1); };
  for (let i = 0; i < 860; i++) { const q = r() < 0.5 ? -1 : 1, e = Math.pow(r(), 1.5), x1 = X + q * (1420 - e * 920), x0 = X + q * (6 + (1 - e) * 560) + R(-20, 20); lock(x0, -240, x1, x1 - q * R(-30, 130) * (0.4 + e), R(3, 15), R(1, 8), r() < 0.030 ? '#8c8c8c' : INK); }
  for (const [x1, x2, z] of [[-430, -330, 15], [-372, -352, 6], [-318, -240, 12], [-292, -190, 4], [-128, -176, 7], [-70, -120, 2.6], [92, 60, 3], [160, 122, 9], [208, 176, 3], [366, 262, 10], [420, 330, 17], [470, 300, 6], [300, 300, 3]]) lock(X + Math.sign(x1) * 12, -230, X + x1, X + x2, z, z * 0.45, INK);
  return { canvas: C, x: -W / 2, y: 0, w: W, h: H };
}
const clamp01 = (t) => Math.min(1, Math.max(0, t));

// Any drawing can become a plate: its darkness is kept as tone, it has no relief and no cuts.
export function paper(gl, d, { nx = 26, ny = 26, tone = 1 } = {}) {
  const { canvas: C } = d, a = C.getContext('2d').getImageData(0, 0, C.width, C.height).data, n = C.width * C.height, N = new Uint8Array(n * 4), H = new Uint8Array(n * 4), W = C.width;
  for (let y = 0; y < C.height; y++) for (let x = 0; x < W; x++) { const s = (y * W + x) * 4, t = ((C.height - 1 - y) * W + x) * 4, al = a[s + 3]; N[t] = N[t + 1] = 128; N[t + 2] = 255; N[t + 3] = al; H[t] = 255; H[t + 1] = 0; H[t + 2] = al > 8 ? a[s] * tone : 255; H[t + 3] = 128; }
  const mk = (b) => { const t = new THREE.DataTexture(b, W, C.height, THREE.RGBAFormat); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }; const p = { N: mk(N), H: mk(H), x: d.x, y: d.y, w: d.w, h: d.h, W, Hp: C.height, name: 'paper' }; gl.initTexture(p.N); gl.initTexture(p.H); return trim(gl, p, nx, ny);
}
