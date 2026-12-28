// Earthquake ground motion: Boore's stochastic point-source method (Boore 1983, 2003).
//
// White noise is shaped by a time window, its spectrum is levelled, multiplied by the
// physical amplitude spectrum of the earthquake and transformed back:
//   source      omega-squared (Brune) spectrum, corner frequency from stress drop
//   path        geometric spreading, anelastic attenuation Q(f)
//   site        crustal amplification, soil amplification (weaker when shaking is strong), kappa
//   duration    1 / corner frequency + 0.05 s per km
// Units inside the spectrum follow Boore (cgs: dyne-cm, km/s, g/cm3); output is m/s2, m/s, m.
import { rng } from './rng.js';

export const G = 9.81;
const BETA = 3.5;       // shear-wave speed at the source, km/s
const RHO = 2.8;        // density at the source, g/cm3
const STRESS = 61;      // stress drop, bar
const RECORD_DT = 0.005;

const interpLog = (table, f) => {
  if (f <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    if (f <= table[i][0]) {
      const [f0, a0] = table[i - 1], [f1, a1] = table[i];
      const t = Math.log(f / f0) / Math.log(f1 / f0);
      return a0 * Math.pow(a1 / a0, t);
    }
  }
  return table[table.length - 1][1];
};

// Boore & Joyner (1997) generic rock amplification.
const ROCK = [[0.01, 1], [0.09, 1.1], [0.16, 1.18], [0.51, 1.42], [0.84, 1.58], [1.25, 1.74], [2.26, 2.06], [3.17, 2.25], [6.05, 2.58], [16.6, 3.13], [61.2, 4]];

// Extra soil amplification over rock for weak shaking, and how quickly it is lost as the
// rock shaking grows (soil softens): amp = weak * (1 + pgaRock / 0.1 g) ^ -b.
const SOIL = {
  rock: { label: 'Rock', kappa: 0.040, amp: [[0.01, 1]], loss: [[0.01, 1e-9]] },
  stiff: {
    label: 'Stiff soil', kappa: 0.045,
    amp: [[0.05, 1], [0.2, 1.35], [0.5, 1.7], [1, 1.75], [2, 1.65], [5, 1.45], [10, 1.25], [30, 1.1]],
    loss: [[0.1, 0.01], [0.5, 0.06], [1, 0.12], [3, 0.22], [10, 0.26]],
  },
  soft: {
    label: 'Soft soil', kappa: 0.055,
    amp: [[0.05, 1.05], [0.15, 1.6], [0.35, 2.4], [0.7, 2.75], [1.5, 2.55], [3, 2.1], [6, 1.7], [12, 1.35], [30, 1.1]],
    loss: [[0.1, 0.02], [0.4, 0.08], [1, 0.17], [3, 0.24], [10, 0.27]],
  },
};
export const GROUND_TYPES = Object.fromEntries(Object.entries(SOIL).map(([k, v]) => [k, v.label]));

function fft(re, im, inverse) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len, half = len >> 1;
    for (let k = 0; k < half; k++) {
      const wr = Math.cos(ang * k), wi = Math.sin(ang * k);
      for (let i = k; i < n; i += len) {
        const j = i + half;
        const xr = re[j] * wr - im[j] * wi, xi = re[j] * wi + im[j] * wr;
        re[j] = re[i] - xr; im[j] = im[i] - xi; re[i] += xr; im[i] += xi;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

/** Source, path and site numbers for one scenario. */
export function sourceModel(M, distanceKm, soil) {
  const M0 = Math.pow(10, 1.5 * M + 16.05);
  const fc = 4.9e6 * BETA * Math.cbrt(STRESS / M0);
  // Large faults are not points: the effective distance saturates close to a big rupture.
  const h = Math.pow(10, -0.24 + 0.195 * M); // between Atkinson & Silva (2000) and Yenier & Atkinson (2014)
  const R = Math.hypot(distanceKm, h);
  const duration = 1 / fc + 0.05 * R;
  const site = SOIL[soil];
  const C = (0.55 * 0.707 * 2 / (4 * Math.PI * RHO * BETA ** 3)) * 1e-20;
  // Spreading 1/R to 70 km, flat to 130 km, then 1/sqrt(R).
  const spread = R <= 70 ? 1 / R : R <= 130 ? 1 / 70 : (1 / 70) * Math.sqrt(130 / R);
  /** Fourier amplitude of ground acceleration in cm/s at frequency f. */
  const spectrum = (f, corner, pgaRock) => {
    if (f <= 0) return 0;
    const Q = 180 * Math.pow(Math.max(f, 0.3), 0.45);
    let a = C * M0 * ((2 * Math.PI * f) ** 2 / (1 + (f / corner) ** 2));
    a *= spread * Math.exp((-Math.PI * f * R) / (Q * BETA));
    a *= interpLog(ROCK, f) * Math.exp(-Math.PI * site.kappa * f);
    a *= interpLog(site.amp, f) * Math.pow(1 + pgaRock / 0.1, -interpLog(site.loss, f));
    return a;
  };
  return { M0, fc, R, duration, spectrum };
}

/** Expected peak acceleration on rock (g) from random-vibration theory; drives soil softening. */
function expectedRockPga(M, distanceKm) {
  const s = sourceModel(M, distanceKm, 'rock');
  let m0 = 0, m2 = 0;
  const df = 0.05;
  for (let f = df; f < 40; f += df) {
    const a = s.spectrum(f, s.fc, 0) ** 2 * 2 * df;
    m0 += a; m2 += a * (2 * Math.PI * f) ** 2;
  }
  const rms = Math.sqrt(m0 / s.duration);
  const N = Math.max(2, (Math.sqrt(m2 / m0) / Math.PI) * s.duration);
  const p = Math.sqrt(2 * Math.log(N));
  return (rms * (p + 0.5772 / p)) / 981;
}

/** One noise burst with the given amplitude spectrum. Returns cm/s2 samples. */
function burst(random, n, dt, start, length, amplitude, hp) {
  const re = new Float64Array(n), im = new Float64Array(n);
  // Saragoni-Hart window: quick rise, long decay.
  const eps = 0.2, eta = 0.05, tEta = 2 * length;
  const b = (-eps * Math.log(eta)) / (1 + eps * (Math.log(eps) - 1));
  const c = b / eps, a = Math.pow(Math.E / eps, b);
  const i0 = Math.round(start / dt), i1 = Math.min(n, i0 + Math.round((1.25 * tEta) / dt));
  let energy = 0;
  for (let i = i0; i < i1; i++) {
    const t = ((i - i0) * dt) / tEta;
    const w = t > 0 ? a * Math.pow(t, b) * Math.exp(-c * t) : 0;
    re[i] = random.normal() * w;
    energy += w * w;
  }
  fft(re, im, false);
  const norm = 1 / Math.sqrt(energy); // makes the mean squared spectrum 1
  for (let k = 0; k <= n / 2; k++) {
    const f = k / (n * dt);
    const r = hp / Math.max(f, 1e-6);
    const g = (k === 0 ? 0 : amplitude(f) / (1 + r ** 6)) * norm / dt;
    re[k] *= g; im[k] *= g;
    if (k > 0 && k < n / 2) { re[n - k] = re[k]; im[n - k] = -im[k]; }
  }
  im[0] = 0; im[n / 2] = 0;
  fft(re, im, true);
  return re;
}

/** Integrates to velocity and displacement, removing what would make the ground drift away. */
function correctBaseline(a, dt) {
  const n = a.length, T = (n - 1) * dt;
  const ramp = Math.min(1, T * 0.05);
  for (let i = 0; i < n; i++) {
    const t = i * dt, e = Math.min(t, T - t) / ramp;
    if (e < 1) a[i] *= 0.5 - 0.5 * Math.cos(Math.PI * e);
  }
  // Subtract p(s) = c1 (s - 3s2 + 2s3)-like shapes so that the final velocity and displacement
  // are both zero. phi1 has net area, phi2 has a net first moment.
  const phi1 = (s) => 30 * s * s * (1 - s) * (1 - s);
  const phi2 = (s) => phi1(s) * (0.5 - s);
  const integrate = (fn) => {
    let v = 0, d = 0, prev = fn(0);
    for (let i = 1; i < n; i++) {
      const cur = fn(i), v0 = v;
      v += 0.5 * (prev + cur) * dt;
      d += v0 * dt + (2 * prev + cur) * dt * dt / 6;
      prev = cur;
    }
    return [v, d];
  };
  const [va, da] = integrate((i) => a[i]);
  const [v1, d1] = integrate((i) => phi1((i * dt) / T));
  const [v2, d2] = integrate((i) => phi2((i * dt) / T));
  const det = v1 * d2 - v2 * d1;
  const c1 = (va * d2 - v2 * da) / det, c2 = (v1 * da - va * d1) / det;
  for (let i = 0; i < n; i++) { const s = (i * dt) / T; a[i] -= c1 * phi1(s) + c2 * phi2(s); }
  const vel = new Float32Array(n), dis = new Float32Array(n), acc = new Float32Array(n);
  let v = 0, d = 0;
  acc[0] = a[0];
  for (let i = 1; i < n; i++) {
    const v0 = v;
    v += 0.5 * (a[i - 1] + a[i]) * dt;
    d += v0 * dt + (2 * a[i - 1] + a[i]) * dt * dt / 6;
    acc[i] = a[i]; vel[i] = v; dis[i] = d;
  }
  return { acc, vel, dis };
}

/**
 * Three-component record.
 * directionDeg: 0 shakes along the hotel's long side (x), 90 across it (z).
 * Returns acceleration (m/s2), velocity and displacement per axis, sampled every dt.
 */
export function makeRecord({ magnitude, distance, soil = 'rock', directionDeg = 0, vertical = true, intensity = 1, seed = 1 }) {
  const random = rng(seed * 7919 + 17);
  const dt = RECORD_DT;
  const src = sourceModel(magnitude, distance, soil);
  const pgaRock = soil === 'rock' ? 0 : expectedRockPga(magnitude, distance);
  const tP = 1.0, tS = tP + distance / 8;
  const total = tS + 2.2 * src.duration + 4;
  let n = 1024;
  while (n * dt < total + 2) n *= 2;
  const hp = Math.max(0.045, Math.min(0.25, 0.7 * src.fc));
  const S = (f) => src.spectrum(f, src.fc, pgaRock);
  // P waves are weaker (radiated amplitude goes with 1/speed cubed) and higher in frequency.
  const P = (f) => 0.24 * src.spectrum(f, src.fc * 1.6, pgaRock * 0.2);
  const V = (f) => 0.62 * src.spectrum(f, src.fc * 1.25, pgaRock * 0.4) * Math.min(1.25, 0.6 + 0.12 * f);
  const pLen = 0.7 / src.fc + 0.03 * src.R;
  const sum = (...parts) => {
    const out = parts[0][1];
    for (let i = 0; i < n; i++) { let s = 0; for (const [g, x] of parts) s += g * x[i]; out[i] = s; }
    return out;
  };
  const main = sum([1, burst(random, n, dt, tS, src.duration, S, hp)], [0.4, burst(random, n, dt, tP, pLen, P, hp)]);
  const cross = sum([0.55, burst(random, n, dt, tS, src.duration, S, hp)], [0.3, burst(random, n, dt, tP, pLen, P, hp)]);
  const vert = sum([1, burst(random, n, dt, tS, src.duration, V, hp)], [1, burst(random, n, dt, tP, pLen, P, hp)]);
  const samples = Math.min(n, Math.ceil(total / dt));
  const th = (directionDeg * Math.PI) / 180, cs = Math.cos(th), sn = Math.sin(th);
  const k = 0.01 * intensity;
  const ax = new Float64Array(samples), ay = new Float64Array(samples), az = new Float64Array(samples);
  for (let i = 0; i < samples; i++) {
    ax[i] = k * (cs * main[i] - sn * cross[i]);
    az[i] = k * (sn * main[i] + cs * cross[i]);
    ay[i] = vertical ? k * vert[i] : 0;
  }
  const x = correctBaseline(ax, dt), y = correctBaseline(ay, dt), z = correctBaseline(az, dt);
  let pga = 0, pgv = 0, pgd = 0, pgaV = 0;
  for (let i = 0; i < samples; i++) {
    pga = Math.max(pga, Math.hypot(x.acc[i], z.acc[i]));
    pgv = Math.max(pgv, Math.hypot(x.vel[i], z.vel[i]));
    pgd = Math.max(pgd, Math.hypot(x.dis[i], z.dis[i]));
    pgaV = Math.max(pgaV, Math.abs(y.acc[i]));
  }
  return {
    dt, n: samples, duration: samples * dt, tP, tS, sDuration: src.duration,
    pga: pga / G, pgaVertical: pgaV / G, pgv, pgd,
    ax: x.acc, ay: y.acc, az: z.acc, vx: x.vel, vy: y.vel, vz: z.vel, dx: x.dis, dy: y.dis, dz: z.dis,
  };
}

/** 5%-damped response spectrum ordinate (peak pseudo-acceleration, m/s2). Used by the checks. */
export function spectralAcceleration(acc, dt, period, zeta = 0.05) {
  const w = (2 * Math.PI) / period;
  const sub = Math.max(1, Math.ceil(dt / (period / 40)));
  const h = dt / sub;
  let u = 0, v = 0, peak = 0;
  for (let i = 1; i < acc.length; i++) for (let s = 0; s < sub; s++) {
    const ag = acc[i - 1] + ((acc[i] - acc[i - 1]) * (s + 0.5)) / sub;
    v += h * (-ag - 2 * zeta * w * v - w * w * u);
    u += h * v;
    if (Math.abs(u) > peak) peak = Math.abs(u);
  }
  return peak * w * w;
}

export const PRESETS = [
  { id: 'light', label: 'Light tremor', magnitude: 5.0, distance: 30, soil: 'stiff', directionDeg: 25, vertical: true, intensity: 1 },
  { id: 'moderate', label: 'Moderate quake', magnitude: 6.5, distance: 20, soil: 'stiff', directionDeg: 70, vertical: true, intensity: 1 },
  { id: 'major', label: 'Major quake', magnitude: 7.4, distance: 12, soil: 'soft', directionDeg: 30, vertical: true, intensity: 1 },
  { id: 'worst', label: 'Worst case', magnitude: 8.0, distance: 8, soil: 'soft', directionDeg: 75, vertical: true, intensity: 2 },
];
