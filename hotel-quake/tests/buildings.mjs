// Generated buildings: 30 s of gravity without damage, right base reaction, believable first sway period.
// usage: node tests/buildings.mjs [index]
import { makeFrame, run, GroundMotion, drifts, summary, PER_FLOOR } from './helpers.mjs'; import { randomBuilding, B, STORIES, inFootprint } from '../src/physics/building.js'; import { modes } from '../src/physics/modal.js'; import { swayPeriods } from '../src/physics/sim.js';
export const SET = [
  ['3 floors', { base: '1970', floors: 3, bays: 3, bayWidth: 6, lobbyH: 4 }], ['10 floors', { base: '1970', floors: 10, bays: 5, fc: 24 }], ['30 floors', { base: 'modern', floors: 30, bays: 8, core: true, fc: 45, rho: 2.2, ties: 100, colPct: 110 }], ['40 floors', { base: 'modern', floors: 40, bays: 7, core: true, fc: 55, rho: 2.5, ties: 90, colPct: 110 }],
  ['40 floors, 1970s', { base: '1970', floors: 40, bays: 6 }], ['L shape', { base: '1970', shape: 'L', floors: 12, bays: 7, wing: 3 }], ['U shape', { base: 'modern', shape: 'U', floors: 9, bays: 8, wing: 2, core: true, fc: 45, rho: 2.2, ties: 100 }], ['widest', { base: '1970', floors: 6, bays: 12, bayWidth: 9, roomDepth: 9, corridor: 4, lobby: 'walled' }], ['narrowest', { base: 'modern', floors: 16, bays: 3, bayWidth: 5, roomDepth: 5, corridor: 2, fc: 40, core: false, ties: 100, rho: 2 }],
  ...[11, 23, 37].map((s) => [`random ${s}`, randomBuilding(s)]),
];
const i = +process.argv[2]; if (Number.isInteger(i)) {
  const [name, p] = SET[i], t0 = performance.now(), f = makeFrame(p), b = B, m = modes(f, 6), T = swayPeriods(m.modes).first, ref = 0.0466 * b.height ** 0.9, tb = performance.now(); let lo = 9, hi = 0;
  const secs = 30; run(f, new GroundMotion(), secs, { cb: () => { const r = f.react[1] / f.model.weight; lo = Math.min(lo, r); hi = Math.max(hi, r); } }); const t1 = performance.now();
  const s = summary(f), d = Math.max(...drifts(f)), none = s.shearCols + s.axialCols + s.hinges + s.partitions + s.dead === 0 && d < 5e-4, okT = T > 0.7 * ref && T < 2.2 * ref, okR = lo > 0.99 && hi < 1.01;
  console.log(`${none && okT && okR ? 'PASS' : 'FAIL'}  ${name.padEnd(17)} ${b.shape} ${STORIES} floors ${b.length.toFixed(0)} x ${b.depth.toFixed(0)} x ${b.height.toFixed(0)} m, columns ${b.colSizes[0].toFixed(2)}-${b.colSizes[STORIES - 1].toFixed(2)} m, ${(f.model.weight / 1e6).toFixed(0)} MN: reaction ${lo.toFixed(4)}-${hi.toFixed(4)}, ${none ? 'no damage' : JSON.stringify(s)} drift ${(d * 100).toFixed(3)} %, sway ${T.toFixed(2)} s (${(T / ref).toFixed(2)} x reference), step ${(f.dt * 1000).toFixed(2)} ms, ${(secs / ((t1 - tb) / 1000)).toFixed(1)}x real time, built in ${((tb - t0) / 1000).toFixed(1)} s`);
  process.exit(none && okT && okR ? 0 : 1);
}
void PER_FLOOR; void inFootprint;
