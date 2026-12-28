import { frequencyLimit } from '../src/physics/modal.js'; import { stepsFor } from '../src/physics/sim.js';
import { buildModel, setBuilding, PRESET_BUILDINGS, STORIES, PER_FLOOR, STORY_H, NCOL, EF, TF } from '../src/physics/model.js';
import { Frame } from '../src/physics/frame.js';
import { GroundMotion } from '../src/physics/motion.js';
export const DT = 0.0005;
/** Builds and settles a hotel: a preset name or slider values. The step follows from its highest frequency. */
export function makeFrame(building, dt) { setBuilding(PRESET_BUILDINGS[building] || building); const f = new Frame(buildModel()); f.dt = dt || 0.008 / stepsFor(frequencyLimit(f)); f.settle(f.dt); return f; }
export const roof = (f, k) => { let s = 0; for (let c = 0; c < PER_FLOOR; c++) { const o = (STORIES * PER_FLOOR + c) * 3 + k; s += f.X[o] - f.restX[o]; } return s / PER_FLOOR; };
export function drifts(f) { const out = []; for (let s = 0; s < STORIES; s++) { let m = 0; for (let c = 0; c < PER_FLOOR; c++) { const a = (s * PER_FLOOR + c) * 3, b = a + PER_FLOOR * 3;
  m = Math.max(m, Math.hypot(f.X[b] - f.X[a] - (f.restX[b] - f.restX[a]), f.X[b + 2] - f.X[a + 2] - (f.restX[b + 2] - f.restX[a + 2])) / STORY_H[s]); } out.push(m); } return out; }
export function summary(f) { let sh = 0, ax = 0, dead = 0, hinge = 0, part = 0; const failStory = Array(STORIES).fill(0);
  for (let e = 0; e < f.ne; e++) { if (e < NCOL) { if (f.el(e, 'fs') < 0.95) sh++; if (f.el(e, 'fn') < 0.9) { ax++; failStory[Math.floor(e / PER_FLOOR)]++; } } if (f.dead(e)) dead++; if (Math.max(f.el(e, 'pmx0'), -f.el(e, 'pmn0'), f.el(e, 'pmx1'), -f.el(e, 'pmn1')) > 0.003) hinge++; }
  for (let t = 0; t < f.nt; t++) if (f.TN[t * 4 + 2] === 1 && (f.tr(t, 'f') < 0.9 || f.TN[t * 4 + 3])) part++;
  return { shearCols: sh, axialCols: ax, hinges: hinge, partitions: part, dead, failStory: failStory.join(' ') }; }
/** Runs a ground motion; cb(t, frame) every `every` seconds. */
export function run(f, gm, time, { dt = f.dt, every = 0.02, cb } = {}) {
  const n = Math.round(every / dt); const steps = Math.round(time / every);
  for (let i = 0; i < steps; i++) { gm.fill(f.AG, n, dt); f.x.step(n, dt); if (cb && cb((i + 1) * every, f) === false) break; }
}
export { GroundMotion, setBuilding, PRESET_BUILDINGS, STORIES, PER_FLOOR, STORY_H, NCOL, EF, TF, buildModel, Frame };
