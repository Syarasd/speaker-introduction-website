// Things on and around the street that react to the shaking. Coordinates: x along the street,
// front of the hotel at z = 0, street in front of it at negative z.
import { onBuilding } from './building.js';
const PARKED = [
  { x: -14, z: -12.6, yaw: 0, body: 0, color: 0 }, { x: -7.6, z: -12.6, yaw: 0, body: 1, color: 1 }, { x: 5.2, z: -12.5, yaw: 0, body: 0, color: 2 },
  { x: 12.3, z: -12.6, yaw: 0, body: 2, color: 3 }, { x: 38.6, z: -12.6, yaw: 0, body: 1, color: 4 }, { x: 45.4, z: -12.5, yaw: 0, body: 0, color: 5 },
  { x: 60.2, z: -12.6, yaw: 0, body: 2, color: 6 }, { x: 67.5, z: -12.6, yaw: 0, body: 0, color: 7 },
  { x: 2.0, z: -24.9, yaw: Math.PI, body: 0, color: 8 }, { x: 9.4, z: -24.9, yaw: Math.PI, body: 1, color: 2 }, { x: 24.5, z: -24.9, yaw: Math.PI, body: 2, color: 9 },
  { x: 33.0, z: -24.9, yaw: Math.PI, body: 0, color: 4 }, { x: 52.0, z: -24.9, yaw: Math.PI, body: 0, color: 10 }, { x: 24.8, z: -6.4, yaw: 0, body: 3, color: 1 },
];
export const CAR_SIZE = [[4.5, 1.45, 1.8], [4.1, 1.5, 1.76], [4.7, 1.72, 1.9], [4.9, 1.5, 1.86]]; // sedan, hatchback, SUV, taxi
export const LAMPS = [-22, 2, 27, 51, 76].flatMap((x) => [{ x, z: -10.3, side: 1 }, { x: x + 12, z: -27.2, side: -1 }]);
export const TREES = [
  ...[-27, -16, -5.5, 8, 14.5, 38.5, 45, 57.5, 69, 80].map((x, i) => ({ x, z: -9.2, h: 7.2 + ((i * 37) % 10) * 0.22, seed: i })),
  ...[-30, -17, -6, 6, 18, 30.5, 43, 56, 68, 81].map((x, i) => ({ x, z: -31 - ((i * 13) % 5) * 0.8, h: 8.5 + ((i * 53) % 10) * 0.35, seed: i + 20 })),
  ...[-24, -9, 7, 22, 37, 52, 66].map((x, i) => ({ x: x + 3, z: -42 - ((i * 29) % 7), h: 9.5 + ((i * 17) % 10) * 0.35, seed: i + 40 })),
  ...[-9, 63, 71].map((x, i) => ({ x, z: 6 + i * 5, h: 8 + i * 0.5, seed: i + 60, beside: i ? 1 : -1 })),
];
/** Canopy over the entrance and its two posts, the sign and the plant on the roof: placed on the current building. */
export let CANOPY, ROOF_UNITS, SIGN, CARS;
onBuilding((B) => {
  CARS = PARKED.map((c) => (c.body === 3 ? { ...c, x: c.x + B.entranceX - 26.25 } : c)); // the taxi waits at the entrance
  const e = B.entranceX, fx = (x) => B.x0 + (x / 52.5) * B.length, fz = (z) => (z / 17) * (2 * B.roomDepth + B.corridor), fit = Math.min(1, B.coreW / 7.5), deep = Math.min(1, B.roomDepth / 7), lift = [6.6 * fit, 3.1, 5.4 * deep];
  CANOPY = { x: e, z: -3.4, y: B.storyH[0] - 1.75, size: [Math.min(9.6, B.length * 0.6), 0.34, 6.0] };
  ROOF_UNITS = [
    { x: fx(8), z: fz(12), size: [2.6, 1.7, 1.6], mass: 900 }, { x: fx(13), z: fz(12.2), size: [2.6, 1.7, 1.6], mass: 900 }, { x: fx(40), z: fz(12), size: [2.6, 1.7, 1.6], mass: 900 },
    { x: fx(45.2), z: fz(4.2), size: [3.4, 2.4, 2.2], mass: 5200 }, { x: e, z: fz(12.8), size: lift, mass: 42000 * fit * deep }, { x: fx(18), z: fz(5.2), size: [1.6, 1.2, 1.2], mass: 450 },
  ];
  const w = Math.min(19, B.length * 0.5);
  SIGN = { x: Math.max(B.x0 + w / 2 + 0.5, Math.min(B.x1 - w / 2 - 0.5, e)), z: 1.6, size: [w, 3.4 * Math.max(0.6, w / 19), 0.5], mass: 2600 * (w / 19) };
});
/** Free vibration of slender street furniture: natural frequency (Hz) and damping ratio. */
export const LAMP_DYN = { f: 1.9, zeta: 0.02 };
export const treeDyn = (h) => ({ f: 5.2 / h, zeta: 0.09 });
