// Binary layout of one state snapshot. Shared by the worker (writes) and the page (reads, records).
import { STORIES, NELEM, NPANEL, PER_FLOOR, NN, onBuilding } from './building.js';
import { MODULES } from './facade.js';
import { LAMPS, TREES, CARS, ROOF_UNITS } from './street.js';
import { ROOM_ITEMS } from './furniture.js';

export const HEAD = 40;
export let LAYOUT = {}, FIXED_BYTES = 0;
onBuilding(() => {
  const nf = 2 + ROOF_UNITS.length, floats = [['head', HEAD], ['drift', STORIES], ['peak', STORIES], ['X', NN * 3], ['Q', NN * 4], ['room', ROOM_ITEMS.length * 7], ['lamp', LAMPS.length * 2], ['tree', TREES.length * 2], ['fix', nf * 8]];
  const bytes = [['damage', NELEM], ['shear', NELEM], ['crush', NELEM], ['state', NELEM], ['walls', STORIES * PER_FLOOR * 2], ['panel', NPANEL], ['crack', NPANEL], ['module', MODULES.length], ['cars', CARS.length], ['gone', NN]];
  LAYOUT = {}; let off = 0;
  for (const [k, n] of floats) { LAYOUT[k] = { off, n, f: true }; off += n * 4; }
  for (const [k, n] of bytes) { LAYOUT[k] = { off, n }; off += n; }
  FIXED_BYTES = Math.ceil(off / 4) * 4;
});
/** Header slots. */
export const H = { time: 0, a: 1, v: 4, d: 7, roof: 10, react: 13, peakRoof: 16, bodies: 17, moved: 18, active: 19, kinetic: 20, roomAlive: 21, plastic: 22, pend: 23, car: 25 };

export function viewFrame(buffer) {
  const o = { buffer };
  for (const k in LAYOUT) { const { off: b, n, f } = LAYOUT[k]; o[k] = f ? new Float32Array(buffer, b, n) : new Uint8Array(buffer, b, n); }
  const moved = o.head[H.moved]; // rigid bodies that moved since the last snapshot: id + 7 numbers each
  o.moved = new Float32Array(buffer, FIXED_BYTES, moved * 8);
  return o;
}

export function packFrame(sim, reuse) {
  const f = sim.frame; let moved = 0;
  sim.sentAt ||= new Float32Array(sim.BP.length).fill(1e9);
  if (sim.sentFor !== sim.bodies) { sim.sentAt.fill(1e9); sim.sentFor = sim.bodies; }
  const list = sim.moveList ||= []; list.length = 0;
  const B = sim.BP, S = sim.sentAt;
  for (let i = 0; i < sim.bodies.length; i++) { if (!sim.bodies[i].state) continue; const o = i * 7; let d = 0; for (let k = 0; k < 7; k++) d += Math.abs(B[o + k] - S[o + k]); if (d > 4e-4) list.push(i); }
  moved = list.length;
  const need = FIXED_BYTES + moved * 32;
  const buffer = reuse && reuse.byteLength >= need ? reuse : new ArrayBuffer(FIXED_BYTES + Math.max(256, Math.ceil(moved * 1.3)) * 32);
  new Float32Array(buffer, 0, HEAD)[H.moved] = moved;
  const v = viewFrame(buffer), h = v.head, m = sim.motion;
  h[0] = sim.time; h.set(m.a, H.a); h.set(m.v, H.v); h.set(m.d, H.d); h.set(sim.roof, H.roof); h.set(f.react, H.react);
  h[H.peakRoof] = sim.peakRoof; h[H.bodies] = sim.uids; h[H.active] = sim.activeCount(); h[H.kinetic] = f.x.kinetic(); h[H.roomAlive] = sim.interior?.alive ? 1 : 0; h[H.plastic] = f.energy[3]; h[H.car] = sim.oscCar[0].x; h[H.car + 1] = sim.oscCar[0].z; if (sim.interior) { h[H.pend] = sim.interior.pend[0]; h[H.pend + 1] = sim.interior.pend[1]; }
  v.drift.set(sim.drift); v.peak.set(sim.peakDrift); v.X.set(f.X); v.Q.set(f.Q);
  if (sim.interior) v.room.set(sim.interior.P);
  sim.oscLamp.forEach((o, i) => { v.lamp[i * 2] = o.x; v.lamp[i * 2 + 1] = o.z; });
  sim.oscTree.forEach((o, i) => { v.tree[i * 2] = o.x; v.tree[i * 2 + 1] = o.z; });
  sim.fixtures.forEach((x, i) => { const p = x.pose ? x.pose.p : x.off, q = x.pose ? x.pose.q : [0, 0, 0, 1], o = i * 8; v.fix[o] = x.loose ? 0 : 1; v.fix.set(p, o + 1); v.fix.set(q, o + 4); });
  v.damage.set(sim.elemDamage); v.shear.set(sim.elemShear); v.crush.set(sim.elemCrush); v.state.set(sim.elemState); v.walls.fill(0); v.walls.set(sim.wallState);
  v.panel.set(sim.panelState); v.crack.set(sim.panelCrack); v.module.set(sim.moduleState); v.gone.set(sim.nodeGone);
  sim.carIds.forEach((id, i) => { v.cars[i] = sim.crushed[id]; });
  list.forEach((id, i) => { const o = i * 8, p = id * 7; v.moved[o] = sim.bodies[id].uid; for (let k = 0; k < 7; k++) { v.moved[o + 1 + k] = B[p + k]; S[p + k] = B[p + k]; } });
  return { buffer };
}
