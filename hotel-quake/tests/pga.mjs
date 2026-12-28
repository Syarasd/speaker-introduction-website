// Peak ground acceleration of the generated records (median of 24) against the reference values, and no drift at the end.
import { makeRecord, G } from '../src/physics/ground.js';
let bad = 0; for (const [M, R, soil, t] of [[5.5, 20, 'rock', 0.04], [6.5, 20, 'rock', 0.11], [7, 10, 'rock', 0.2], [7, 10, 'soft', 0.3], [7.8, 10, 'soft', 0.35]]) {
  const p = []; let drift = 0; for (let seed = 1; seed <= 24; seed++) { const r = makeRecord({ magnitude: M, distance: R, soil, directionDeg: 0, seed }); p.push(r.ax.reduce((m, a) => Math.max(m, Math.abs(a)), 0) / G); drift = Math.max(drift, Math.hypot(r.dx[r.n - 1], r.dz[r.n - 1], r.vx[r.n - 1])); }
  p.sort((a, b) => a - b); const m = p[12], ok = Math.abs(m / t - 1) < 0.15 && drift < 1e-6; if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  M${M} at ${R} km on ${soil}: ${m.toFixed(3)} g (reference ${t} g, range ${p[0].toFixed(2)}-${p[23].toFixed(2)}), ground ends ${drift.toExponential(0)} m from its start`); }
process.exit(bad ? 1 : 0);
