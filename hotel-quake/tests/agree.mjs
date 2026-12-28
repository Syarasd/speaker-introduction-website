// Game mode and Accurate mode must agree on whether the hotel stands or falls, and on roughly where it gives way.
// usage: node agree.mjs [scene number|all]   CREW=n   LIMIT=seconds of computing per run
import { Simulation, initPhysics } from '../src/physics/sim.js'; import { makeRecord } from '../src/physics/ground.js'; import { B, PER_FLOOR, STORIES, colSize, STORY_H } from '../src/physics/building.js'; import { hire } from '../src/physics/crew.js';
await initPhysics(); if (process.env.CREW) await hire(+process.env.CREW); const LIMIT = +(process.env.LIMIT || 900) * 1000; let bad = 0;
const blow = (s, pick, story = 0) => { const ids = []; for (let i = 0; i < PER_FLOOR; i++) { if (!pick(i, B.joints[i])) continue; const id = 1000 + i; ids.push(id); s.stick({ id, power: 6, on: { k: 'el', e: story * PER_FLOOR + i, u: 1.35 / STORY_H[story], y: 0, z: colSize(story) / 2 + 0.05 } }); } s.detonate(ids); }, quake = (s, magnitude, distance, soil, intensity, seed, directionDeg = 30) => s.motion.playRecord(makeRecord({ magnitude, distance, soil, directionDeg, intensity, seed }));
const SCENES = [
  ['1970s hotel, C4 on 1 lobby column', '1970', 7, (s) => blow(s, (i) => i === Math.floor(PER_FLOOR * 0.6))],
  ['1970s hotel, C4 on all lobby columns', '1970', 7, (s) => blow(s, () => true)],
  ['1970s hotel, 9 floors, C4 on the front row', { base: '1970', floors: 9, bays: 6 }, 7, (s) => blow(s, (i, j) => j.z < 0.1)],
  ['modern hotel, 8 floors, C4 on every column of floor 4', { base: 'modern', floors: 8, bays: 5 }, 7, (s) => blow(s, () => true, 3)],
  ['1970s hotel, moderate earthquake far away', '1970', 26, (s) => quake(s, 6.2, 40, 'stiff', 1, 5)],
  ['1970s hotel, 6 floors, strong earthquake', { base: '1970', floors: 6, bays: 5 }, 22, (s) => quake(s, 7.6, 8, 'soft', 2, 5, 40)],
  ['modern hotel, strong earthquake', 'modern', 26, (s) => quake(s, 7.2, 15, 'stiff', 1, 4)],
  ['L-shaped 1970s hotel, 10 floors, worst earthquake', { base: '1970', floors: 10, bays: 4, shape: 'L', wing: 2 }, 22, (s) => quake(s, 8, 8, 'soft', 2, 7, 75)],
  ['modern hotel, 14 floors, C4 on every second lobby column', { base: 'modern', floors: 14, bays: 5 }, 9, (s) => blow(s, (i) => i % 2 === 0)],
];
const run = (mode, [, building, T, act]) => { const s = new Simulation({ building, interior: false, mode }), t0 = performance.now(); let done = false, first = null, at = null; s.run(T, () => { s.events.length = 0; if (!done && s.time > 0.3) { done = true; act(s); } if (first === null && s.ticks % 5 === 0) for (let k = 0; k < STORIES; k++) { let y = 0, c = 0; for (let i = 0; i < PER_FLOOR; i++) { const a = k * PER_FLOOR + i, b = a + PER_FLOOR; if (s.nodeGone[a] || s.nodeGone[b]) continue; y += s.frame.X[b * 3 + 1] - s.frame.X[a * 3 + 1]; c++; } if (!c || y / c < 0.75 * STORY_H[k]) { first = k; at = s.time; break; } } return performance.now() - t0 < LIMIT; });
  let lost = 0; const story = []; for (let k = 0; k < STORIES; k++) { let y = 0, c = 0; for (let i = 0; i < PER_FLOOR; i++) { const a = k * PER_FLOOR + i, b = a + PER_FLOOR; if (s.nodeGone[a] || s.nodeGone[b]) continue; y += s.frame.X[b * 3 + 1] - s.frame.X[a * 3 + 1]; c++; } const r = c ? y / c / STORY_H[k] : 0; story.push(r); if (r < 0.5) lost++; }
  return { falls: s.roof[1] < -2, roof: -s.roof[1], first, at, lost, story, t: s.time, wall: (performance.now() - t0) / 1000, status: s.status, R: s.R }; };
const pick = process.argv[2] && process.argv[2] !== 'all' ? [SCENES[+process.argv[2]]] : SCENES; const { crewFor } = await import('../src/physics/crew.js'); void crewFor;
for (const q of pick) { const a = run('accurate', q), g = run('game', q), say = (r) => (r.falls ? `falls, first floor ${r.first === null ? '?' : r.first === 0 ? 'lobby' : r.first + 1} at ${r.at?.toFixed(1)} s, ${r.lost} of ${r.story.length} storeys flat, roof ${r.roof.toFixed(1)} m lower` : `stands, roof ${(r.roof * 100).toFixed(0)} cm lower`), ok = a.falls === g.falls && (!a.falls || (Math.abs((a.first ?? 0) - (g.first ?? 0)) <= 1 && Math.abs(a.lost - g.lost) <= Math.max(2, 0.25 * a.story.length))); if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${q[0]}\n      Accurate: ${say(a)} (${a.wall.toFixed(0)} s of computing for ${a.t.toFixed(0)} s)\n      Game:     ${say(g)} (${g.wall.toFixed(0)} s)`); }
process.exit(bad ? 1 : 0);
