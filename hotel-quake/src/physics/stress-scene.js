// The fixed scene of the stress test, the same in the page and in tests/stress.mjs: the standard 1970s hotel loses
// every lobby column at once and is then hit by the worst earthquake. Times are seconds of simulated time.
export const SCENE = { building: '1970', blastAt: 1, quakeAt: 5, quake: { magnitude: 8.0, distance: 8, soil: 'soft', directionDeg: 75, vertical: true, intensity: 2, seed: 7 }, end: 16 };
