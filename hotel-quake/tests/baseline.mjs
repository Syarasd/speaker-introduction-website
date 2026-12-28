// Fingerprint of a hotel: weight, members, periods, strengths and how it moves in one quake.
// `node tests/baseline.mjs 1970 --write` stores the reference; without --write it compares.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { makeFrame, run, GroundMotion, roof, drifts, summary } from './helpers.mjs'; import { makeRecord } from '../src/physics/ground.js'; import { modes } from '../src/physics/modal.js';
const [era, flag] = process.argv.slice(2), file = new URL('./baseline.json', import.meta.url), f = makeFrame(era), m = f.model, sum = (a) => a.reduce((s, v) => s + v, 0);
const r = { nn: m.nn, ne: m.ne, nt: m.nt, walls: m.walls.length, weight: m.weight, mass: sum(m.mass), ed: sum(Array.from(m.ed, (v) => Math.log1p(Math.abs(v)))), td: sum(Array.from(m.td, (v) => Math.log1p(Math.abs(v)))), ei: sum(Array.from(m.ei, (v, i) => v * ((i % 7) + 1))), ti: sum(Array.from(m.ti, (v, i) => v * ((i % 5) + 1))) };
const q = modes(f, 4); r.periods = q.modes.map((k) => k.period); r.omegaMax = q.omegaMax;
const g = new GroundMotion(); g.playRecord(makeRecord({ magnitude: 7, distance: 10, soil: 'rock', directionDeg: 30, seed: 3 })); let pk = 0, dm = 0; run(f, g, 14, { cb: () => { pk = Math.max(pk, Math.hypot(roof(f, 0), roof(f, 2))); dm = Math.max(dm, ...drifts(f)); } });
{ const e = makeFrame(era), h = new GroundMotion(); h.playRecord(makeRecord({ magnitude: 5.6, distance: 25, soil: 'stiff', directionDeg: 30, seed: 4 })); let q = 0; run(e, h, 12, { cb: () => { q = Math.max(q, Math.hypot(roof(e, 0), roof(e, 2))); } }); r.lightQuakeRoof = q; }
r.peakRoof = pk; r.peakDrift = dm; r.damage = summary(f);
const all = existsSync(file) ? JSON.parse(readFileSync(file)) : {};
if (flag === '--write') { all[era] = r; writeFileSync(file, JSON.stringify(all, null, 1)); console.log('stored', era); process.exit(0); }
let bad = 0; for (const k in all[era]) { const a = all[era][k], b = r[k], close = (x, y) => Math.abs(x - y) <= 1e-6 * Math.max(1, Math.abs(x)); const ok = typeof a === 'number' ? close(a, b) : Array.isArray(a) ? a.every((v, i) => close(v, b[i])) : JSON.stringify(a) === JSON.stringify(b); if (!ok) { bad++; console.log(`  ${k}: was ${JSON.stringify(a)}, now ${JSON.stringify(b)}`); } }
console.log(`${bad ? 'FAIL' : 'PASS'}  ${era} default sliders reproduce the original hotel (${Object.keys(all[era]).length} quantities, ${bad} differ): weight ${(r.weight / 1e6).toFixed(2)} MN, period ${r.periods[0].toFixed(3)} s, peak roof ${(pk * 1000).toFixed(1)} mm`); process.exit(bad ? 1 : 0);
