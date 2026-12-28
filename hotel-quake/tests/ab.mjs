// A/B experiment: node ab.mjs variant era M R soil k dir seed t0 seconds
import { Simulation, initPhysics } from '../src/physics/sim.js';
import { makeRecord } from '../src/physics/ground.js';
await initPhysics();
const [variant, era, M, R, soil, k, dir, seed, sec] = process.argv.slice(2);
const sim = new Simulation({ era }); const f = sim.frame;
sim.motion.playRecord(makeRecord({ magnitude: +M, distance: +R, soil, directionDeg: +dir, intensity: +k, seed: +seed }));
if (variant.includes('nopush')) sim.pushStructure = () => {};
if (variant.includes('nodebris')) sim.stepDebris = function () { this.frame.FX.fill(0); this.events.length = 0; };
let maxPush = 0; const ps = sim.pushStructure.bind(sim); if (!variant.includes('nopush')) sim.pushStructure = (t, b, F, m) => { maxPush = Math.max(maxPush, m); ps(t, b, F, m); };
let last = 0;
console.log(variant);
sim.run(+sec, (s) => { s.events.length = 0; if (!s.failing) { last = s.time; return; } if (s.time - last >= 0.5) { last = s.time;
  let vmax = 0, vn = -1; for (let i = 0; i < f.nn; i++) if (!s.nodeGone[i]) { const v = Math.hypot(f.V[i*3], f.V[i*3+1], f.V[i*3+2]); if (v > vmax) { vmax = v; vn = i; } }
  const b = f.balance(); let gone = 0; for (const g of s.nodeGone) gone += g;
  console.log(`  t${s.time.toFixed(1)} roofY ${s.roof[1].toFixed(1)} vmax ${vmax.toFixed(1)} @L${Math.floor(vn / 32)} ff ${Math.sqrt(2 * 9.81 * Math.max(0, -s.roof[1])).toFixed(1)} KE ${(b.kinetic / 1e6).toFixed(0)} grav ${(b.gravity / 1e6).toFixed(0)} plast ${(b.plastic / 1e6).toFixed(0)} contact ${(b.contact / 1e6).toFixed(0)} debrisW ${(b.debris / 1e6).toFixed(0)} push ${(maxPush / 1e6).toFixed(1)}MN nodesGone ${gone} cols ${s.stats.colsGone} beams ${s.stats.beamsGone} slabs ${s.stats.panelsGone} act ${s.activeCount()}`); maxPush = 0; } });
