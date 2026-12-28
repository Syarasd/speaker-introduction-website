// usage: node scen.mjs era M R soil intensity dir seed [vertical]  -> one summary line
import { makeFrame, run, GroundMotion, roof, drifts, summary } from './helpers.mjs';
import { makeRecord } from '../src/physics/ground.js';
const [era, M, R, soil, k, dir, seed] = process.argv.slice(2);
const f = makeFrame(era), rec = makeRecord({ magnitude: +M, distance: +R, soil, directionDeg: +dir, intensity: +k, seed: +seed });
const gm = new GroundMotion(); gm.playRecord(rec); let pk = 0, dm = 0, tc = 0, tf = 0, st = -1, at = '';
run(f, gm, Math.min(70, rec.duration), { cb: (t) => { pk = Math.max(pk, Math.hypot(roof(f, 0), roof(f, 2))); const D = drifts(f); const d = Math.max(...D); if (d > dm) { dm = d; st = D.indexOf(d); }
  if (!tf) { const s = summary(f); if (s.axialCols) { tf = t; at = s.failStory; } } if (!(d < 0.15)) { tc = t; return false; } } });
const s = summary(f);
console.log(`${era} M${M}@${R} ${soil} x${k} dir${dir} s${seed} PGA ${rec.pga.toFixed(2)} roof ${pk.toFixed(2)} drift ${(dm * 100).toFixed(1)}% story ${st} ${tc ? 'COLLAPSE ' + tc.toFixed(1) : 'stands'} first ${tf.toFixed(1)} [${at}] shear ${s.shearCols} ax ${s.axialCols} [${s.failStory}] hinges ${s.hinges} part ${s.partitions}`);
