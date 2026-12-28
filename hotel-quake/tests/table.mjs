// usage: node table.mjs era amp_g freq dir seconds
import { makeFrame, run, GroundMotion, roof, drifts, summary } from './helpers.mjs';
const [era, amp, freq, dir, sec] = process.argv.slice(2);
const f = makeFrame(era), gm = new GroundMotion(); gm.startTable(); Object.assign(gm.table, { amp: +amp, freq: +freq, dir: +dir }); gm.freqNow = +freq;
let pk = 0, dm = 0, tc = 0, tf = 0, st = -1, at = '', pd = 0;
run(f, gm, +sec, { cb: (t) => { pd = Math.max(pd, Math.hypot(gm.d[0], gm.d[2])); pk = Math.max(pk, Math.hypot(roof(f, 0), roof(f, 2))); const D = drifts(f); const d = Math.max(...D); if (d > dm) { dm = d; st = D.indexOf(d); }
  if (!tf) { const s = summary(f); if (s.axialCols) { tf = t; at = s.failStory; } } if (!(d < 0.15)) { tc = t; return false; } } });
const s = summary(f);
console.log(`${era} ${amp}g ${freq}Hz dir${dir} ground ${pd.toFixed(2)}m roof ${pk.toFixed(2)} drift ${(dm * 100).toFixed(1)}% story ${st} ${tc ? 'COLLAPSE ' + tc.toFixed(1) : 'stands'} first ${tf.toFixed(1)} [${at}] shear ${s.shearCols} [${s.failStory}] hinges ${s.hinges} part ${s.partitions}`);
