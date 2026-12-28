// Runs the simulation in a Web Worker and streams its state to the page.
import { Simulation, initPhysics, TICK, MAXB, LITE } from './sim.js';
import { hire } from './crew.js';
import { makeRecord } from './ground.js';
import { B as BD } from './building.js';
import { packFrame } from './protocol.js';
import { SCENE, blowLobby } from './stress-scene.js';

let sim = null, running = false, speed = 1, simClock = 0, wallClock = 0, lastPost = 0, rate = 1, meter = { wall: 0, sim: 0 }, dirty = true, pool = [];
const timer = new MessageChannel();
let scheduled = false;
const schedule = (wait) => { if (scheduled) return; scheduled = true; if (wait) setTimeout(() => { scheduled = false; loop(); }, wait); else timer.port2.postMessage(0); };
timer.port1.onmessage = () => { scheduled = false; loop(); };

function post(force) {
  if (!sim) return;
  const now = performance.now();
  if (!force && now - lastPost < 15.5) return;
  lastPost = now;
  const msg = packFrame(sim, pool.pop());
  msg.type = 'frame'; msg.running = running; msg.rate = rate; msg.status = sim.status; msg.stats = { ...sim.stats }; msg.mode = sim.motion.mode;
  msg.settled = sim.settled(); msg.physics = mode; msg.cores = crew ? crew.n : 1; msg.recordT = sim.motion.recordT; msg.collapsed = sim.collapsed; msg.events = sim.events; sim.events = [];
  postMessage(msg, [msg.buffer]);
  dirty = false;
}

function loop() {
  if (!sim) return;
  const now = performance.now();
  if (running) {
    const due = simClock + ((now - wallClock) / 1000) * speed;      // where the simulation should be by now
    const t0 = now; let n = 0;
    while (sim.time + TICK <= due + 1e-9 && performance.now() - t0 < 24) { if (scene) direct(); sim.tick(); n++; }
    // Fallen behind: carry on from here at the speed the solver can manage. The time step never grows.
    if (due - sim.time > 0.05) { simClock = sim.time; wallClock = performance.now(); }
    meter.sim += n * TICK;
    const w = performance.now();
    if (w - meter.wall > 400) { rate = meter.sim / ((w - meter.wall) / 1000); meter = { wall: w, sim: 0 }; }
    if (n) dirty = true;
    if (dirty) post(false);
    schedule(sim.time + TICK <= simClock + ((performance.now() - wallClock) / 1000) * speed ? 0 : 3);
  } else if (dirty) post(true);
}
const resync = () => { simClock = sim ? sim.time : 0; wallClock = performance.now(); meter = { wall: performance.now(), sim: 0 }; };

/** The stress test's fixed scene. */
let scene = 0;
function direct() {
  if (scene === 1 && sim.time >= SCENE.blastAt) { scene = 2; blowLobby(sim); }
  if (scene === 2 && sim.time >= SCENE.quakeAt) { scene = 0; sim.motion.playRecord(makeRecord(SCENE.quake)); }
}
function describe() {
  postMessage({ type: 'ready', era: sim.era, params: sim.params, height: BD.height, speed: sim.expectedSpeed, period: sim.sway, modes: sim.modes, omegaMax: sim.omegaMax, dt: sim.dt, weight: sim.model.weight, maxBodies: MAXB, members: sim.model.ne, fixtures: sim.fixtures.map((f) => ({ name: f.name, kind: f.kind, size: f.size, off: f.off })) });
}
let mode = 'accurate', crew = null, asked = false;
async function build(building) {
  scene = 0;
  await initPhysics(); if (!asked) { asked = true; try { crew = await hire(Math.min(4, (navigator.hardwareConcurrency || 2) - 1)); } catch { crew = null; /* one core will do */ } }
  if (!sim) sim = new Simulation({ building, mode }); else sim.reset(building); setMode(mode);
  running = false; describe(); resync(); dirty = true; post(true);
}

const setMode = (m) => { mode = m; sim?.setMode(m, m === 'game' && !crew ? LITE : null); };
const handlers = {
  mode: (m) => { setMode(m.value); },
  init: (m) => build(m.building), reset: (m) => build(m.building ?? sim.params),
  recycle: (m) => { if (pool.length < 4) pool.push(m.buffer); },
  play: () => { running = true; resync(); schedule(); },
  pause: () => { running = false; dirty = true; post(true); },
  speed: (m) => { speed = m.value; resync(); },
  record: (m) => {
    const r = makeRecord(m.params);
    sim.motion.playRecord(r); running = true; resync(); schedule();
    const k = 4, n = Math.ceil(r.n / k), ax = new Float32Array(n), ay = new Float32Array(n), az = new Float32Array(n);
    for (let i = 0; i < n; i++) { ax[i] = r.ax[i * k]; ay[i] = r.ay[i * k]; az[i] = r.az[i * k]; }
    postMessage({ type: 'record', start: sim.time, params: m.params, dt: r.dt * k, tP: r.tP, tS: r.tS, duration: r.duration, pga: r.pga, pgv: r.pgv, pgd: r.pgd, pgaVertical: r.pgaVertical, ax, ay, az });
  },
  table: (m) => { if (sim.motion.mode !== 'table') sim.motion.startTable(); Object.assign(sim.motion.table, m.command); if (!running) { running = true; resync(); } schedule(); },
  scene: () => { scene = 1; running = true; resync(); schedule(); },
  stop: () => { sim.motion.stop(); },
  // first person: the page says what was hit, planted or set off
  blast: (m) => { if (!sim) return; sim.explode(m.at, m.kind, m.power, m.dir, m.token); dirty = true; if (!running) { running = true; resync(); } schedule(); },
  prepare: (m) => { sim?.prepareBlast?.(m.at); },
  stick: (m) => { sim.stick(m.c); }, unstick: (m) => { sim.unstick(m.ids); }, detonate: (m) => { sim.detonate(m.ids, m.delay); dirty = true; },
  // for tests/drawn.mjs: where the solver has every piece and joint right now
  where: () => { const n = sim.uids, P = new Float32Array(n * 7), state = new Uint8Array(n); for (const b of sim.bodies) if (b.kind === 13 && b.state) { state[b.uid] = 1; P.set(sim.BP.subarray(b.id * 7, b.id * 7 + 7), b.uid * 7); } postMessage({ type: 'where', time: sim.time, P, state, X: Float32Array.from(sim.frame.X) }); },
  remove: (m) => { for (const e of m.elements) if (!sim.frame.dead(e)) sim.columnGone(e); },
};
self.onmessage = async ({ data }) => { try { await handlers[data.type]?.(data); if (data.type !== 'recycle') schedule(); } catch (e) { postMessage({ type: 'error', message: String(e && e.stack || e) }); } };
self.onerror = (e) => postMessage({ type: 'error', message: String(e.message || e) });
