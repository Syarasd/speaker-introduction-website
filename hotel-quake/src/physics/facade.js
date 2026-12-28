// Facade modules: each hangs between two floors and rides on four structural nodes.
import { NX, NZ, STORIES, GX, GZ, STORY_H, nodeId } from './model.js';
import { rng } from './rng.js';

export const CORE_BAY = 3;
/** side: 0 front (street, z = 0), 1 back (z = 17), 2 left gable (x = 0), 3 right gable (x = 52.5) */
export const MODULES = [];
for (let s = 0; s < STORIES; s++) {
  for (const side of [0, 1]) for (let bay = 0; bay < NX - 1; bay++) for (let half = 0; half < 2; half++) {
    const iz = side === 0 ? 0 : NZ - 1;
    MODULES.push({ side, story: s, bay, half, u0: half / 2, u1: (half + 1) / 2, width: 3.75, height: STORY_H[s],
      nodes: [nodeId(s, bay, iz), nodeId(s, bay + 1, iz), nodeId(s + 1, bay, iz), nodeId(s + 1, bay + 1, iz)],
      kind: bay === CORE_BAY ? 'core' : s === 0 ? 'lobby' : s === 1 ? 'hall' : side === 0 ? 'room' : 'window' });
  }
  for (const side of [2, 3]) for (let bay = 0; bay < NZ - 1; bay++) {
    const ix = side === 2 ? 0 : NX - 1;
    MODULES.push({ side, story: s, bay, half: 0, u0: 0, u1: 1, width: GZ[bay + 1] - GZ[bay], height: STORY_H[s],
      nodes: [nodeId(s, ix, bay), nodeId(s, ix, bay + 1), nodeId(s + 1, ix, bay), nodeId(s + 1, ix, bay + 1)],
      kind: bay === 1 ? 'corridor' : s === 0 ? 'gable0' : 'gable' });
  }
}
MODULES.forEach((m, i) => { m.id = i; m.glass = !['core', 'gable', 'gable0'].includes(m.kind); });
export const hasBalcony = (m) => m.kind === 'room';
/** Glass panes are not all equally strong: +-18 % scatter, fixed per hotel. */
export const glassStrength = (() => { const r = rng(4242); return MODULES.map(() => Math.exp(0.18 * Math.max(-1.6, Math.min(1.6, r.normal())))); })();
export { GX, GZ };
