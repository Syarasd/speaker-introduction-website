// Headless physics checks. usage: node tests/check.mjs <name>   (run-all.mjs runs every one in parallel)
import { makeFrame, run, GroundMotion, roof, drifts, summary, DT, buildModel, Frame, NCOL } from './helpers.mjs';
import { modes } from '../src/physics/modal.js';
import { makeRecord } from '../src/physics/ground.js';
const rec = (o) => { const gm = new GroundMotion(); gm.playRecord(makeRecord({ directionDeg: 30, vertical: true, intensity: 1, ...o })); return gm; };
const damage = (f) => { const s = summary(f); let wall = 0, frame = 0; for (let e = 0; e < f.ne; e++) frame += f.el(e, 'Ep'); for (let t = 0; t < f.nt; t++) wall += f.tr(t, 'Ep'); return { ...s, frameMJ: frame / 1e6, wallMJ: wall / 1e6 }; };
const fail = [], out = [];
const check = (label, ok, value) => { out.push(`${ok ? 'PASS' : 'FAIL'}  ${label}: ${value}`); if (!ok) fail.push(label); };

const CHECKS = {
  gravity(era) {
    const f = makeFrame(era); let lo = 9, hi = 0;
    run(f, new GroundMotion(), 30, { cb: () => { const r = f.react[1] / f.model.weight; lo = Math.min(lo, r); hi = Math.max(hi, r); } });
    const s = summary(f), d = Math.max(...drifts(f));
    check(`${era} base reaction / weight over 30 s of gravity (weight ${(f.model.weight / 1e6).toFixed(1)} MN)`, lo > 0.99 && hi < 1.01, `${lo.toFixed(5)} to ${hi.toFixed(5)}`);
    check(`${era} no damage under gravity`, s.shearCols + s.axialCols + s.hinges + s.partitions + s.dead === 0 && d < 1e-4, `${s.hinges} hinges, ${s.partitions} walls cracked, drift ${(d * 100).toFixed(4)} %`);
  },
  period(era) {
    const f = makeFrame(era), m = modes(f, 6).modes, tx = m.find((q) => q.mx > 0.3).period, tz = m.find((q) => q.mz > 0.3).period;
    const range = era === '1970' ? [2.0, 2.6] : [1.5, 2.2];
    check(`${era} first sway period in range ${range.join('-')} s`, Math.max(tx, tz) >= range[0] && Math.max(tx, tz) <= range[1], `along ${tx.toFixed(3)} s, across ${tz.toFixed(3)} s`);
    for (const [k, T, name] of [[0, tx, 'along'], [2, tz, 'across']]) {
      const g = makeFrame(era), shape = m.find((q) => (k === 0 ? q.mx : q.mz) > 0.3).shape;
      // push the building sideways in its own first shape with 5 mm/s at the roof, then let it ring
      const top = Math.abs(shape[(g.nn - 32 - 1) * 6 + k]); for (let n = 32; n < g.nn; n++) for (let c = 0; c < 3; c++) { g.V[n * 3 + c] = (0.005 * shape[(n - 32) * 6 + c]) / top; g.W[n * 3 + c] = (0.005 * shape[(n - 32) * 6 + 3 + c]) / top; }
      const cross = []; let prev = 0, peaks = [], mx = 0;
      run(g, new GroundMotion(), 14, { every: 0.004, cb: (t) => { const r = roof(g, k); mx = Math.max(mx, Math.abs(r)); if (prev < 0 !== r < 0 && prev !== 0) { cross.push(t - 0.004 * (r / (r - prev))); peaks.push(mx); mx = 0; } prev = r; } });
      const n = cross.length, T1 = (2 * (cross[n - 1] - cross[0])) / (n - 1), z = Math.log(peaks[2] / peaks[n - 2]) / (Math.PI * (n - 4));
      check(`${era} measured period ${name} the hotel within 3 % of calculated`, Math.abs(T1 / T - 1) < 0.03, `${T1.toFixed(3)} s against ${T.toFixed(3)} s (${((T1 / T - 1) * 100).toFixed(2)} %)`);
      check(`${era} damping ${name} 3-5 %`, z > 0.028 && z < 0.052, `${(z * 100).toFixed(1)} %`);
    }
  },
  energy(era) {
    for (const [name, o] of [['strong, no collapse', { magnitude: 7, distance: 10, soil: 'rock', seed: 3 }], ['up to first collapse', { magnitude: 7.8, distance: 10, soil: 'soft', seed: 4, intensity: era === '1970' ? 1 : 2 }]]) {
      const f = makeFrame(era), gm = rec(o); let t1 = 0;
      run(f, gm, 45, { cb: (t) => { t1 = t; for (let e = 0; e < NCOL; e++) if (f.el(e, 'fn') < 0.85) return false; } });
      const b = f.balance(), input = b.input + b.gravity, used = b.kinetic + b.stored + b.plastic + b.damping;
      check(`${era} energy balance (${name}, ${t1.toFixed(1)} s)`, Math.abs(used / input - 1) < 0.05, `in ${(input / 1e6).toFixed(2)} MJ, accounted ${(used / 1e6).toFixed(2)} MJ, error ${((used / input - 1) * 100).toFixed(2)} % (cracking and yielding ${(b.plastic / 1e6).toFixed(1)}, damping ${(b.damping / 1e6).toFixed(1)}, moving ${(b.kinetic / 1e6).toFixed(1)}, stored ${(b.stored / 1e6).toFixed(1)})`);
    }
  },
  timestep(era) {
    const pk = [];
    for (const dt of [DT, DT / 2]) { const f = makeFrame(era, dt); let p = 0; run(f, rec({ magnitude: 7, distance: 10, soil: 'rock', seed: 3 }), 22, { dt, cb: () => { p = Math.max(p, Math.hypot(roof(f, 0), roof(f, 2))); } }); pk.push(p); }
    check(`${era} halving the ${DT * 1000} ms step changes peak roof movement by less than 5 %`, Math.abs(pk[0] / pk[1] - 1) < 0.05, `${(pk[0] * 1000).toFixed(1)} mm and ${(pk[1] * 1000).toFixed(1)} mm (${((pk[0] / pk[1] - 1) * 100).toFixed(2)} %)`);
  },
  resonance(era) {
    const f0 = 1 / modes(makeFrame(era), 6).modes.find((q) => q.mx > 0.3).period, r = [];
    for (const k of [1, 3]) { const f = makeFrame(era), gm = new GroundMotion(); gm.startTable(); Object.assign(gm.table, { amp: 0.004, freq: f0 * k, dir: 0 }); gm.freqNow = f0 * k; const env = []; let p = 0, n = 0;
      run(f, gm, 24, { cb: (t) => { p = Math.max(p, Math.abs(roof(f, 0))); if (t > (n + 1) * 4) { env.push(p); p = 0; n++; } } }); r.push(env); }
    check(`${era} 0.004 g at ${f0.toFixed(2)} Hz builds up`, r[0][1] > r[0][0] * 1.3 && r[0][2] > r[0][1] && Math.max(...r[0]) > 2 * r[0][0], `roof peaks every 4 s: ${r[0].map((v) => (v * 1000).toFixed(1)).join(', ')} mm`);
    check(`${era} 0.004 g at ${(3 * f0).toFixed(2)} Hz does not`, Math.max(...r[1]) < 0.25 * Math.max(...r[0]) && r[1][4] < 1.5 * Math.max(r[1][0], r[1][1]), `${r[1].map((v) => (v * 1000).toFixed(1)).join(', ')} mm`);
  },
  compare() {
    for (const o of [{ magnitude: 7, distance: 10, soil: 'rock', seed: 3 }, { magnitude: 7.4, distance: 12, soil: 'soft', seed: 1 }]) {
      const r = ['1970', 'modern'].map((era) => { const f = makeFrame(era); let pd = 0, col = 0; run(f, rec(o), 26, { cb: (t) => { const d = Math.max(...drifts(f)); pd = Math.max(pd, d); if (d > 0.15) { col = t; return false; } } }); return { ...damage(f), pd, col }; });
      const show = (q) => q.col ? `collapses at ${q.col.toFixed(1)} s` : `drift ${(q.pd * 100).toFixed(2)} %, ${q.hinges} hinges, ${q.shearCols} columns failed, ${q.partitions} walls cracked`;
      check(`1970s hotel damaged more than modern in M${o.magnitude} at ${o.distance} km on ${o.soil}`, r[0].pd > r[1].pd && (r[0].col > 0 || r[0].partitions + r[0].shearCols * 5 > r[1].partitions + r[1].shearCols * 5), `1970s ${show(r[0])}; modern ${show(r[1])}`);
    }
  },
};
const [name, era] = process.argv.slice(2);
CHECKS[name](era);
console.log(out.join('\n'));
process.exit(fail.length ? 1 : 0);
