// Where the camera is, and what the speaker is doing, at every point of every chapter.
// `size` is pixels per speaker radius at the target; (sx, sy) is where the target sits on screen.
import * as THREE from 'three';
import { photoPose } from './stage.js';
import { SUN } from './photo.js';
import { DOOR } from './weave.js';
import { clamp, mix, smooth } from './worlds.js';

const DEG = Math.PI / 180, doorAz = Math.atan2(DOOR.x, DOOR.z) / DEG, doorEl = Math.asin(DOOR.y) / DEG;

// A smooth curve through a few points that never overshoots them.
const curve = (P) => { const n = P.length, d = [], m = []; for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0])); m[0] = d[0]; m[n - 1] = d[n - 2]; for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
  return (x) => { let i = 0; while (i < n - 2 && x > P[i + 1][0]) i++; const h = P[i + 1][0] - P[i][0], t = clamp((x - P[i][0]) / h), a = t * t, b = a * t; return (2 * b - 3 * a + 1) * P[i][1] + (b - 2 * a + t) * h * m[i] + (3 * a - 2 * b) * P[i + 1][1] + (b - a) * h * m[i + 1]; }; };
// Height above the cloth against scroll, on a scale that stays even whether we are metres or threads away.
const FALL = curve([[0, 6.6], [0.14, 6.35], [0.34, 4.6], [0.52, 3.25], [0.74, 2.0], [0.91, 0.75], [1, -1.3]]);

// Everything a chapter may change. A chapter lists only what differs from this.
const REST = {
  az: 0, el: 12, roll: 0, dist: 10, size: 200, tx: 0, ty: 0, tz: 0, sx: 0, sy: 0,
  sun: 4, sunDir: [-0.70, 0.62, 0.36], sunCol: [1, 0.93, 0.83], spec: 1, strapIn: [0.20, 0.075, 0.030],
  lamp: 0.10, pow: 1.35, expo: 1, ground: 0, floor: 0, pool: 0, rings: 0, body: 1, bloom: 0.13,
  open: 0, core: 0, coal: 0, waves: 0, door: 0, part: 0, thread: 0, flood: 0,
  cup: 0, pond: 0, dial: 0, shade: 0, fade: [0.62, 0.22],
};

// The screen offset that puts a world point P at (X, Y) for a given orbit.
const place = (p, P, X, Y) => {
  const a = p.az * DEG, e = p.el * DEG, dx = P[0] - p.tx, dy = P[1] - p.ty, dz = P[2] - p.tz;
  const x = dx * Math.cos(a) - dz * Math.sin(a), y = -dx * Math.sin(a) * Math.sin(e) + dy * Math.cos(e) - dz * Math.cos(a) * Math.sin(e), z = dx * Math.sin(a) * Math.cos(e) + dy * Math.sin(e) + dz * Math.cos(a) * Math.cos(e);
  const k = p.size * p.dist / (p.dist - z); return { ...p, sx: X - x * k, sy: Y + y * k };
};

// On a tall screen the speaker gets the space its words leave free: `h` of it high, `w` of the screen wide, its middle at `c`.
const fit = (L, id, h, w, c, up = 85, down = 0) => { const f = L.free[id], free = Math.max(120, f.y1 - f.y0); return { size: Math.min(free * h, L.w * w), y: f.y0 + free * c, fade: [1 - (f.y1 - up) / L.h, 1 - (f.y1 + down) / L.h] }; };

export const POSES = {
  room: (u, L) => {
    const p = photoPose(L.s, L.ox, L.oy), z = 1 + 0.05 * u;
    return { az: p.az, el: p.el, roll: p.roll, dist: p.dist, size: p.f / p.dist * z, sx: p.sx, sy: p.sy, sun: 7, sunDir: SUN, sunCol: [1, 0.90, 0.76], spec: 0.02, ground: 1, zoom: z };
  },

  // Fall towards the cloth, find the gap between four threads, go through it.
  cloth: (u, L) => {
    const w = FALL(u), d = 0.01 * Math.sinh(w), go = clamp((6.6 - w) / 6.6);                      // d: height above the cloth, in radii
    const f = Math.exp(mix(Math.log(L.k * 2.9), Math.log(Math.max(L.w, L.h) * 0.92), smooth(0.05, 0.80, go)));
    const turn = smooth(0, 0.66, go), t = 0.30, dist = d + t;
    let p = { az: mix(20 - 10 * u, doorAz, turn), el: mix(7, doorEl, turn), dist, size: f / dist, tx: DOOR.x * (1 - t), ty: DOOR.y * (1 - t), tz: DOOR.z * (1 - t) };
    const c = place(p, [0, 0, 0], L.tall ? L.w * 0.62 : L.w * 0.90, L.tall ? L.vh * 0.23 : L.h * 0.60), m = smooth(0.0, 0.55, go);
    p.sx = mix(c.sx, L.w / 2, m); p.sy = mix(c.sy, L.tall ? L.vh * 0.42 : L.h * 0.5, m);
    const lg = Math.log(Math.max(d, 1e-4)), in1 = smooth(Math.log(0.40), Math.log(0.012), lg);
    return { ...p, sun: mix(3.6, 2.2, in1), sunDir: [-0.80, 0.62, 0.42], sunCol: [1, 0.92, 0.80], strapIn: [0.10, 0.040, 0.016], pow: 1.2, lamp: 0.25,
      door: 27 * smooth(Math.log(1.5), Math.log(0.55), lg), part: smooth(Math.log(0.075), Math.log(0.006), lg), thread: in1, coal: in1 * 1.5, core: d < 0.8 ? 0.5 : 0,
      flood: smooth(0.022, -0.017, d) * 0.85, words: smooth(0.40, 0.27, go), shade: (L.tall ? 0.80 : mix(0.55, 0.84, smooth(0, 0.07, go))) * smooth(0.48, 0.34, go), fade: L.tall ? fit(L, 'cloth', 1, 1, 0, 0.19 * L.vh, 24).fade : [0.72, 0.38], close: d };
  },

  inside: (u, L) => {
    const F = L.tall && fit(L, 'inside', 0.232, 0.225, 0.47), p = { az: 30 + 34 * u, el: 13 - 4 * u, dist: 9, size: F ? F.size : L.k * 0.222 };
    return { ...place({ tx: 0, ty: 0.1, tz: 0, ...p }, [0, 0.16, 0], L.tall ? L.w * 0.5 : L.w * mix(0.695, 0.72, L.sq), F ? F.y : L.h * 0.475),
      sun: 1.1, sunDir: [-0.78, 0.45, 0.42], sunCol: [1, 0.72, 0.45], strapIn: [0.10, 0.035, 0.012], lamp: 0.5, pow: 1.5, open: 1, core: 1, coal: 1, waves: 1, bloom: 0.16 };
  },

  balance: (u, L) => {
    const F = L.tall && fit(L, 'balance', 0.27, 0.275, 0.47), p = { az: -24 + 14 * u, el: 13 + 3 * u, dist: 11, size: F ? F.size : L.k * 0.245 };
    return { ...place({ tx: 0.4, ty: -0.1, tz: 0.3, ...p }, [0.50, -0.10, 0.45], L.tall ? L.w * 0.5 : L.w * 0.715, F ? F.y : L.h * 0.505),
      sun: 2.8, sunDir: [-0.66, 0.66, 0.36], sunCol: [1, 0.95, 0.84], spec: 0.5, strapIn: [0.13, 0.055, 0.018], floor: 1, pool: 0.55, rings: 1, cup: 1 };
  },

  // Half sunk in liquid metal, seen from above.
  shape: (u, L) => {
    const F = L.tall && fit(L, 'shape', 0.335, 0.27, 0.42), p = { az: -14 + 24 * u, el: 50 - 6 * u, dist: 11, size: F ? F.size : L.k * 0.215 };
    return { ...place({ tx: 0, ty: 0, tz: 0, ...p }, [0, 0.1, 0], L.tall ? L.w * 0.5 : L.w * 0.70, F ? F.y : L.h * 0.43),
      sun: 2.4, sunDir: [-0.60, 0.70, 0.10], sunCol: [1, 0.95, 0.88], spec: 0.5, strapIn: [0.22, 0.085, 0.035], pond: 1 };
  },

  touch: (u, L) => {
    const F = L.tall && fit(L, 'touch', 0.62, 0.69, 0.46), p = { az: -7 + 14 * u, el: 43 + 4 * u, dist: 7.5, size: F ? F.size : L.k * 0.52 };
    return { ...place({ tx: 0, ty: 0.8, tz: 0, ...p }, [0, 0.85, 0], L.tall ? L.w * 0.5 : L.w * mix(0.705, 0.775, L.sq), F ? F.y : L.h * 0.52),
      sun: 0.35, sunDir: [-0.55, 0.60, -0.55], sunCol: [1, 0.86, 0.70], strapIn: [0.07, 0.028, 0.010], lamp: 0.85, pow: 1.9, dial: 1, bloom: 0.20, shade: F ? 0.9 : 0, fade: F ? F.fade : [0.62, 0.22] };
  },

  // Close to where the handle is pinned, then back along it until the whole arch is in view.
  leather: (u, L) => {
    const F = L.tall && fit(L, 'leather', 0.94, 1.0, 0.47, 92), p = { az: mix(-52, -26, u), el: mix(12, 20, u), dist: 5.2, size: (F ? F.size : L.k * 0.86) * mix(1.1, 0.72, u) };
    return { ...place({ tx: -0.62, ty: 0.80, tz: 0, ...p }, [-0.80, mix(0.74, 0.90, u), 0], L.tall ? L.w * 0.34 : L.w * (mix(0.62, 0.585, u) + 0.05 * L.sq), F ? F.y : L.h * mix(0.50, 0.56, u)),
      sun: 3.0, sunDir: [0.10, 0.62, 0.78], sunCol: [1, 0.92, 0.80], spec: 0.6, strapIn: [0.20, 0.066, 0.022], lamp: 0.2, shade: F ? 0.96 : 0, fade: F ? F.fade : [0.62, 0.22] };
  },

  evening: (u, L) => {
    const p = photoPose(L.s, L.ox, L.oy);
    return { az: p.az, el: p.el, roll: p.roll, dist: p.dist, size: p.f / p.dist, sx: p.sx, sy: p.sy, sun: 0.0, sunDir: SUN, sunCol: [0.5, 0.7, 1], spec: 0.4, strapIn: [0.060, 0.026, 0.012], lamp: 0.55, pow: 1.9, ground: 1, bloom: 0.20 };
  },
};
export const pose = (id, u, L) => ({ ...REST, zoom: 1, words: 1, close: 9, ...POSES[id](u, L) });

const LOG = new Set(['dist', 'size']);
export function blend(a, b, t) {
  if (t <= 0) return a; if (t >= 1) return b; const o = {};
  for (const k in a) { const x = a[k], y = b[k]; o[k] = Array.isArray(x) ? x.map((v, i) => mix(v, y[i], t)) : LOG.has(k) ? Math.exp(mix(Math.log(x), Math.log(y), t)) : mix(x, y, t); }
  return o;
}
