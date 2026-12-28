import { PER_FLOOR, STORY_H, colSize } from './building.js';
// The fixed scene of the stress test, the same in the page and in tests/stress.mjs: the standard 1970s hotel has C4 on every
// lobby column, all of it goes off at once, and then comes the worst earthquake. Times are seconds of simulated time.
export const SCENE = { building: '1970', blastAt: 1, quakeAt: 5, quake: { magnitude: 8.0, distance: 8, soil: 'soft', directionDeg: 75, vertical: true, intensity: 2, seed: 7 }, end: 16 };
export function blowLobby(sim) { const ids = []; for (let e = 0; e < PER_FLOOR; e++) { const id = 1e6 + e; ids.push(id); sim.stick({ id, power: 6, on: { k: 'el', e, u: 1.35 / STORY_H[0], y: 0, z: colSize(0) / 2 + 0.05 } }); } sim.detonate(ids); }
