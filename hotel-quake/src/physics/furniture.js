// Loose objects in the lobby and in the 15th-floor room: size (m), mass (kg), friction.
// `com` lowers or raises the centre of mass (fraction of the height), so lamps really are top-heavy or not.
const F = (name, size, mass, mu, com = 0) => ({ name, size, mass, mu, com });
import { STORY_H, onBuilding } from './building.js';
export const FURNITURE = [
  F('sofa', [2.1, 0.82, 0.92], 62, 0.5, -0.12), F('armchair', [0.86, 0.84, 0.86], 26, 0.48, -0.12), F('coffeetable', [1.15, 0.42, 0.65], 24, 0.4),
  F('floorlamp', [0.42, 1.62, 0.42], 5.5, 0.42, -0.24), F('planter', [0.62, 1.75, 0.62], 38, 0.5, -0.3), F('suitcase', [0.46, 0.7, 0.27], 14, 0.38),
  F('stool', [0.42, 0.74, 0.42], 6, 0.42), F('luggagecart', [1.1, 1.75, 0.62], 28, 0.1, -0.28), F('bed', [1.65, 0.58, 2.05], 92, 0.55, -0.1),
  F('nightstand', [0.48, 0.52, 0.42], 15, 0.42), F('tablelamp', [0.3, 0.52, 0.3], 2.2, 0.4, -0.1), F('desk', [1.3, 0.75, 0.56], 34, 0.42, 0.1),
  F('chair', [0.5, 0.88, 0.52], 7, 0.4, -0.06), F('tv', [1.12, 0.68, 0.16], 14, 0.32, -0.05), F('dresser', [1.25, 0.72, 0.46], 46, 0.42),
  F('bottle', [0.075, 0.27, 0.075], 0.9, 0.35, -0.08), F('vase', [0.2, 0.36, 0.2], 1.6, 0.4, -0.1), F('book', [0.24, 0.05, 0.17], 0.8, 0.4),
  F('bin', [0.28, 0.34, 0.28], 1.6, 0.4), F('trolley', [0.95, 1.12, 0.52], 48, 0.09, -0.1), F('console', [1.1, 0.8, 0.34], 21, 0.4, 0.1), F('phone', [0.2, 0.08, 0.2], 0.7, 0.4),
];
export const FT = Object.fromEntries(FURNITURE.map((f, i) => [f.name, i]));
const at = (name, x, z, yaw = 0, y = 0) => ({ type: FT[name], x, z, yaw, y });
/** Lobby, in hotel coordinates (floor at y = 0). */
const LOBBY_PLAN = [
  at('sofa', 11.2, 3.0, Math.PI / 2), at('sofa', 14.2, 5.4, Math.PI), at('armchair', 17.2, 3.4, -Math.PI / 2), at('armchair', 17.2, 2.1, -Math.PI / 2), at('coffeetable', 14.1, 3.2), at('floorlamp', 11.0, 5.2),
  at('sofa', 35.4, 3.0, Math.PI / 2), at('sofa', 38.6, 5.4, Math.PI), at('armchair', 41.6, 2.6, -Math.PI / 2), at('coffeetable', 38.4, 3.2), at('floorlamp', 41.4, 5.4), at('vase', 14.1, 3.2, 0, 0.43), at('vase', 38.5, 3.2, 0, 0.43),
  at('planter', 21.4, 1.6), at('planter', 31.2, 1.6), at('planter', 8.6, 8.4), at('planter', 44.0, 8.4), at('luggagecart', 32.2, 4.6, 0.3), at('suitcase', 20.2, 4.4, 0.4), at('suitcase', 19.6, 4.9, 1.1), at('suitcase', 33.4, 5.5, 0.2),
  at('stool', 24.0, 5.1), at('stool', 25.2, 5.1), at('stool', 27.4, 5.1), at('stool', 28.6, 5.1), at('armchair', 3.4, 4.2, 0.6), at('armchair', 5.6, 4.0, -0.7), at('coffeetable', 4.5, 5.6), at('armchair', 47.4, 4.2, 0.6), at('armchair', 49.6, 4.0, -0.7), at('coffeetable', 48.6, 5.7),
];
/** The room near the top (15th floor of the original hotel): street side, plus the corridor outside its door.
    Local coordinates: x along the hotel, z from the window (0) to the corridor (7-10), floor at y = 0. */
export let ROOM, ROOM_ITEMS, LOBBY_ITEMS;
const ROOM_PLAN = [
  at('bed', 1.12, 2.75, Math.PI / 2), at('nightstand', 0.32, 1.45, Math.PI / 2), at('nightstand', 0.32, 4.05, Math.PI / 2), at('tablelamp', 0.32, 1.45, 0, 0.53), at('tablelamp', 0.32, 4.05, 0, 0.53),
  at('dresser', 3.45, 2.6, -Math.PI / 2), at('tv', 3.5, 2.6, -Math.PI / 2, 0.73), at('desk', 3.4, 4.15, -Math.PI / 2), at('chair', 2.72, 4.2, Math.PI / 2), at('tablelamp', 3.5, 4.55, 0, 0.76), at('phone', 3.36, 3.8, 0, 0.76),
  at('armchair', 2.85, 0.95, 2.5), at('floorlamp', 3.4, 0.5), at('coffeetable', 1.75, 0.75, 0.05), at('bottle', 1.6, 0.72, 0, 0.43), at('vase', 1.95, 0.8, 0, 0.43), at('book', 1.3, 0.75, 0.3, 0.43), at('suitcase', 2.4, 5.3, 0.1), at('bin', 2.72, 3.45), at('bottle', 3.5, 2.05, 0, 0.73), at('book', 0.34, 1.62, 0.4, 0.53),
  at('trolley', -1.6, 8.0, 0.08), at('console', 5.4, 7.32), at('vase', 5.25, 7.32, 0, 0.81), at('tablelamp', 5.75, 7.32, 0, 0.81), at('bin', 1.2, 9.75), at('planter', 6.6, 9.6),
];
onBuilding((B) => {
  const f = B.roomFace, d = B.roomDepth, w = f.width, bathD = Math.min(2.2, Math.max(1.3, d - 4.6)), free = d - bathD;
  ROOM = { level: B.roomLevel, face: f, x0: B.gx[f.bay] + f.u0 * f.span, u: f.u0 * f.span, span: f.span, w, d, h: STORY_H[B.roomLevel] - 0.2, bathD, bathW: Math.min(1.9, w * 0.52), corridor: B.corridor, panel: f.cell };
  // Furniture keeps its distance to the nearer side wall; what does not fit a shallow room is left out.
  ROOM_ITEMS = ROOM_PLAN.map((it) => ({ ...it, x: it.z > 7 ? it.x : it.x > 2.2 ? it.x + w - 3.75 : it.x, z: it.z > 7 ? it.z - 7 > 1.6 ? d + B.corridor - (10 - it.z) : d + it.z - 7 : it.z > 5 ? free + it.z - 4.8 : it.z })).filter((it) => it.z >= d || it.z > free || it.z < free - 0.35);
  // The lobby furniture stands around the entrance; a short hotel keeps only what lies within its walls.
  const D = 2 * B.roomDepth + B.corridor; LOBBY_ITEMS = LOBBY_PLAN.map((it) => ({ ...it, x: it.x - 26.25 + B.entranceX, z: it.z * Math.min(1, B.roomDepth / 7) })).filter((it) => it.x > B.x0 + 1.2 && it.x < B.x1 - 1.2 && it.z < D - 1);
});
