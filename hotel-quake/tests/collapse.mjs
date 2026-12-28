// usage: node collapse.mjs era M R soil k dir seed seconds
import { Simulation, initPhysics, TICK } from '../src/physics/sim.js';
import { makeRecord } from '../src/physics/ground.js';
await initPhysics();
const [era, M, R, soil, k, dir, seed, sec] = process.argv.slice(2);
const sim = new Simulation({ era });
sim.motion.playRecord(makeRecord({ magnitude: +M, distance: +R, soil, directionDeg: +dir, intensity: +k, seed: +seed }));
let last = 0, t0 = performance.now(), wall0 = t0; const log = [];
const kinds = {};
sim.run(+sec, (s) => {
  for (const e of s.events) kinds[e.k] = (kinds[e.k] || 0) + 1; s.events.length = 0;
  if (s.time - last >= 1) { last = s.time; const now = performance.now(); let bad = 0; for (const v of s.frame.X) if (!Number.isFinite(v)) bad++;
    let vmax = 0; for (let i = 0; i < s.frame.nn; i++) if (!s.nodeGone[i]) vmax = Math.max(vmax, Math.hypot(s.frame.V[i*3], s.frame.V[i*3+1], s.frame.V[i*3+2]));
    if (s.failing || Math.round(s.time) % 5 === 0) log.push(`t${s.time.toFixed(0)} ${s.status} | roof ${s.roof.map(v => v.toFixed(1)).join(',')} vmax ${vmax.toFixed(1)} colsGone ${s.stats.colsGone} beams ${s.stats.beamsGone} slabs ${s.stats.panelsGone} act ${s.activeCount()}/${s.bodies.length} hang ${s.hanging.length} blocks ${s.detachedBlocks ?? 0} rt ${((now - t0) / 1000).toFixed(2)} ${bad ? 'NAN ' + bad : ''}`); t0 = now; }
});
console.log(process.argv.slice(2).join(' '), 'wall', ((performance.now() - wall0) / 1000).toFixed(1)); console.log(log.join('\n')); console.log(JSON.stringify(kinds));
