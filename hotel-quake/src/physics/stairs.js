// The staircase behind the lifts, on the corridor: half flights that turn at a landing on each side, from the lobby to the roof.
import { onBuilding, SLAB_T } from './building.js';
export let STAIR = null;
onBuilding((B) => {
  const ix = B.cores[0], panel = B.panelAt[ix + ',2'], q = B.panels[panel]; if (!q) { STAIR = null; return; }
  const z0 = B.gz[2], cx = (B.gx[ix] + B.gx[ix + 1]) / 2, wide = Math.min(1.3, (q.w - 1.4) / 2), strip = 1.25, deep = Math.min(q.d - 0.35, 6.6), back = 1.25, run = deep - strip - back;
  const stories = B.storyH.map((H, s) => { const n = 2 * Math.ceil(H / (2 * 0.74 * run)), flights = []; for (let i = 0; i < n; i++) { const up = i % 2 === 0; flights.push({ side: up ? -1 : 1, z0: up ? z0 + strip : z0 + strip + run, z1: up ? z0 + strip + run : z0 + strip, y0: (i * H) / n, y1: ((i + 1) * H) / n }); } return { s, H, n, flights, y: B.levelY[s] }; });
  STAIR = { ix, panel, cx, wide, strip, run, back, z0, zs: z0 + strip, zb: z0 + strip + run, ze: z0 + strip + run + back, x0: cx - wide - 0.06, x1: cx + wide + 0.06, stories, top: SLAB_T };
});
/** Heights of the stairs over a place in plan, in the undisturbed building: [height above the storey's floor, storey]. */
export function treads(s, x, z) {
  const S = STAIR, out = []; if (!S || x < S.x0 || x > S.x1 || z < S.z0 || z > S.ze) return out; const T = S.stories[s]; if (!T) return out; const side = x < S.cx ? -1 : 1;
  if (z > S.zb) { for (let i = 1; i < T.n; i += 2) out.push((i * T.H) / T.n); return out; } if (z < S.zs) { for (let i = 2; i < T.n; i += 2) out.push((i * T.H) / T.n); return out; }
  for (const f of T.flights) if (f.side === side) { const t = (z - f.z0) / (f.z1 - f.z0), n = Math.max(6, Math.round((f.y1 - f.y0) / 0.175)); out.push(f.y0 + (f.y1 - f.y0) * Math.min(1, Math.ceil(t * n) / n)); } return out;
}
/** Is this place in the opening that the stairs leave in a floor? */
export const inStairwell = (x, z, m = 0) => !!STAIR && x > STAIR.x0 - m && x < STAIR.x1 + m && z > STAIR.zs - m && z < STAIR.ze + m;
