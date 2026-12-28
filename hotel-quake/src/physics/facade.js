// Facade modules: each hangs between two floors and rides on four structural joints.
import { PER_FLOOR, STORIES, STORY_H, onBuilding } from './building.js';
import { rng } from './rng.js';

/** side: outward direction of the wall. 0 street (-z), 1 back (+z), 2 left (-x), 3 right (+x) */
export let MODULES = [];
/** Glass panes are not all equally strong: +-18 % scatter, fixed per hotel. */
export let glassStrength = [];
export let GLASS_COUNT = 0;
onBuilding((B) => {
  MODULES = [];
  for (let s = 0; s < STORIES; s++) for (const f of B.faces) {
    const gable = f.face === 'gable' ? (s === 0 ? 'gable0' : 'gable') : null, kind = f.face === 'core' ? 'core' : f.face === 'corridor' ? 'corridor' : gable || (s === 0 ? 'lobby' : s === 1 ? 'hall' : f.face === 'balcony' ? 'room' : 'window');
    MODULES.push({ ...f, id: MODULES.length, story: s, height: STORY_H[s], kind, glass: !['core', 'gable', 'gable0'].includes(kind), nodes: [s * PER_FLOOR + f.a, s * PER_FLOOR + f.b, (s + 1) * PER_FLOOR + f.a, (s + 1) * PER_FLOOR + f.b] });
  }
  const r = rng(4242); glassStrength = MODULES.map(() => Math.exp(0.18 * Math.max(-1.6, Math.min(1.6, r.normal())))); GLASS_COUNT = MODULES.filter((m) => m.glass).length;
});
export const hasBalcony = (m) => m.kind === 'room';
export const OUT = [[0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]];
