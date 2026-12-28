import { makeFrame, run, GroundMotion, roof, drifts, summary, DT } from './helpers.mjs';
import { makeRecord } from '../src/physics/ground.js';
import { modes } from '../src/physics/modal.js';
for (const era of ['1970', 'modern']) {
  let f = makeFrame(era); const r = modes(f, 3); console.log(era, r.modes.map(m => m.period.toFixed(3) + (m.mx > .3 ? 'x' : m.mz > .3 ? 'z' : 't')).join(' '), 'wmax', r.omegaMax.toFixed(0));
  const gm0 = new GroundMotion(); f.energy.fill(0); run(f, gm0, 3); console.log(' settled KE', f.x.kinetic().toExponential(1), 'reaction/weight', (f.react[1] / f.model.weight).toFixed(5), summary(f));
  for (const [M, R, soil, k] of [[5, 30, 'stiff', 1], [6.5, 20, 'stiff', 1], [7, 10, 'rock', 1], [7.4, 12, 'soft', 1], [7.8, 10, 'soft', 1], [8, 8, 'soft', 2]]) {
    f = makeFrame(era); const rec = makeRecord({ magnitude: M, distance: R, soil, directionDeg: 30, intensity: k, seed: 3 });
    const gm = new GroundMotion(); gm.playRecord(rec); let pk = 0, dm = 0, tc = 0; const t0 = performance.now(); let T = 0;
    run(f, gm, Math.min(60, rec.duration), { cb: (t) => { T = t; pk = Math.max(pk, Math.hypot(roof(f, 0), roof(f, 2))); const d = Math.max(...drifts(f)); dm = Math.max(dm, d); if (!(d < 0.3)) { tc = t; return false; } } });
    const b = f.balance(); const err = (b.kinetic + b.stored + b.plastic + b.damping - b.input - b.gravity) / (Math.abs(b.input) + 1);
    console.log(` M${M}@${R} ${soil} x${k} PGA ${rec.pga.toFixed(2)} roof ${pk.toFixed(3)} m drift ${(dm * 100).toFixed(2)}% ${tc ? 'COLLAPSE t=' + tc.toFixed(1) : ''} Eerr ${(err * 100).toFixed(2)}% rt ${((performance.now() - t0) / 1000 / T).toFixed(2)}`, JSON.stringify(summary(f)));
  }
}
