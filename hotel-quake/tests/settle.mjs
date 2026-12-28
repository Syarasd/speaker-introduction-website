// After a collapse the rubble must lie still and rest on something. usage: node settle.mjs era M R soil k dir seed settleSeconds
import { Simulation, initPhysics } from '../src/physics/sim.js'; import { makeRecord } from '../src/physics/ground.js'; import { slabShapes, KIND } from '../src/physics/shapes.js';
await initPhysics(); const [era, M, R, soil, k, dir, seed, rest = 12] = process.argv.slice(2);
const s = new Simulation({ building: era, interior: false }), t0 = performance.now(); s.motion.playRecord(makeRecord({ magnitude: +M, distance: +R, soil, directionDeg: +dir, intensity: +k, seed: +seed }));
let tc = 0; s.run(45, () => { s.events.length = 0; if (s.collapsed && !tc) tc = s.time; if (tc && s.time > tc + 7) { s.motion.stop(); return false; } });
if (!tc) { console.log('no collapse'); process.exit(1); }
s.run(+rest, () => { s.events.length = 0; });
const N = s.bodies.filter((b) => b.kind !== KIND.CAR && b.kind !== KIND.FURN && b.state), P = s.BP, half = (b) => (b.kind === KIND.SLAB ? 0.1 : Math.min(...b.size) / 2), reach = (b) => (b.kind === KIND.SLAB ? (b.shape >= 0 ? Math.sqrt(slabShapes[b.shape].area) * 0.6 : 4) : Math.max(...b.size) / 2);
// movement over one more second
const before = Float32Array.from(P); s.run(1, () => { s.events.length = 0; }); let moving = 0, worst = 0; for (const b of N) { const o = b.id * 7, d = Math.hypot(P[o] - before[o], P[o + 1] - before[o + 1], P[o + 2] - before[o + 2]); if (d > 0.03) moving++; worst = Math.max(worst, d); }
let nodeV = 0, nodes = 0; for (let i = 32; i < s.frame.nn; i++) if (!s.nodeGone[i]) { nodes++; nodeV = Math.max(nodeV, Math.hypot(s.frame.V[i * 3], s.frame.V[i * 3 + 1], s.frame.V[i * 3 + 2])); }
// support: ground, a slab of the frame, or another piece close below
const pts = []; for (let i = 32; i < s.frame.nn; i++) if (!s.nodeGone[i]) pts.push([s.frame.X[i * 3], s.frame.X[i * 3 + 1], s.frame.X[i * 3 + 2], 5.2]); let floating = 0; const list = [];
for (const b of N) { const o = b.id * 7, x = P[o], y = P[o + 1], z = P[o + 2], r = reach(b); if (y < r + 0.6) continue; let ok = false; for (const c of N) { if (c === b) continue; const q = c.id * 7; if (P[q + 1] > y + 0.4 || P[q + 1] < y - r - reach(c) - 0.5) continue; if (Math.hypot(P[q] - x, P[q + 2] - z) < r + reach(c) + 0.3) { ok = true; break; } } if (!ok) for (const p of pts) if (p[1] < y + 1.2 && p[1] > y - 2.2 && Math.hypot(p[0] - x, p[2] - z) < p[3]) { ok = true; break; } if (!ok) { floating++; list.push(`${b.kind}/${b.state}@${x.toFixed(0)},${y.toFixed(1)},${z.toFixed(0)}`); } }
let top = 0; for (const b of N) top = Math.max(top, P[b.id * 7 + 1]);
console.log(process.argv.slice(2).join(' '), `| pieces ${N.length} (free ${N.filter((b) => b.state === 1).length}) moving ${moving} (max ${worst.toFixed(2)} m/s) | joints left ${nodes}, max speed ${nodeV.toFixed(2)} | unsupported ${floating} ${list.slice(0, 6).join(' ')} | pile top ${top.toFixed(1)} m | ${((performance.now() - t0) / 1000).toFixed(0)}s`);
const ok = moving < 0.02 * N.length && nodeV < 0.05 && floating < 0.002 * N.length + 1; console.log(`${ok ? 'PASS' : 'FAIL'}  rubble lies still and rests on something: ${moving} of ${N.length} pieces still moving, ${floating} without support`); process.exit(ok ? 0 : 1);
