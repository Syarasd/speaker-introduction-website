import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Pipeline } from './view/pipeline.js';
import workerSource from 'worker-source';
import { viewFrame, H } from './physics/protocol.js';
import { MODULES } from './physics/facade.js';
import { B, NN, PER_FLOOR, setBuilding } from './physics/building.js';
import { MAXU } from './physics/limits.js';
import { ROOM } from './physics/furniture.js';
import { loadTextures, skyEnvironment, surfaceMaterial, shared } from './view/materials.js';
import { City, makeSky, SUN_DIR } from './view/city.js';
import { Hotel } from './view/hotel.js';
import { Bodies, fixtureGeometry } from './view/debris.js';
import { Effects } from './view/effects.js';
import { Rooms } from './view/rooms.js';
import { Preview } from './view/preview.js';
import { RubbleView } from './view/rubbleview.js';
import { DustMap } from './view/dust.js';
import { barPixel } from './view/pieces.js';
import { Recorder } from './ui/recorder.js';
import { Sound } from './ui/audio.js';
import { UI } from './ui/ui.js';
import { Stress } from './ui/stress.js';
import { STAIR } from './physics/stairs.js';
import { prepare } from './view/rcfield.js';
import { budget } from './view/budget.js';
import { Pad } from './ui/pad.js';
import { FirstPerson } from './player/firstperson.js';

const MARKS = new Set(['grit', 'heap', 'drape', 'wires', 'detail', 'bend', 'joint', 'cut', 'tie', 'untie', 'crackline', 'squash']);
const QUALITY = {
  low: { limit: 6e5, ties: 90, rods: 24000, carved: 8, reach: 26, stones: 80000, strew: 36000, pieces: 200000, ratio: 0.8, shadow: 1024, every: 6, dust: 0.45, ao: false }, medium: { limit: 1.2e6, ties: 220, rods: 70000, carved: 18, reach: 38, stones: 150000, strew: 60000, pieces: 380000, ratio: 1.25, shadow: 2048, every: 2, dust: 0.8, ao: true }, high: { limit: 2.5e6, ties: 700, rods: 180000, carved: 40, reach: 55, stones: 420000, strew: 210000, pieces: 900000, ratio: 2, shadow: 4096, every: 1, dust: 1, ao: true },
};

const TRIM = [1, 0.8, 0.62, 0.48, 0.36, 0.26, 0.18];
const AUTO = [{ ...QUALITY.medium, stones: 260000, strew: 120000, pieces: 560000, ratio: 1.5 }, { ...QUALITY.medium, ratio: 1.35 }, QUALITY.medium, { ...QUALITY.medium, ratio: 1 }, { ...QUALITY.medium, ratio: 0.85, dust: 0.65, soft: 0.35 }, { ...QUALITY.low, shadow: 2048, ratio: 0.75, every: 4, ao: true }, { ...QUALITY.low, shadow: 2048, ratio: 0.65, dust: 0.4, soft: 0.3 }, { ...QUALITY.low, shadow: 2048, ratio: 0.55, every: 10, dust: 0.3, soft: 0.25 }];

class App {
  async start() {
    const canvas = document.getElementById('view'), bar = document.getElementById('loadbar'), text = document.getElementById('loadtext');
    const R = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false }));
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.shadowMap.autoUpdate = false; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 0.92; R.outputColorSpace = THREE.SRGBColorSpace;
    await loadTextures((p) => { bar.style.width = `${p * 45}%`; });
    text.textContent = 'Building the hotel and letting it settle under its own weight';
    setTimeout(prepare, 0);      // tables for broken concrete, so that the first crack does not have to wait for them
    this.startWorker();
    const S = (this.scene = new THREE.Scene()); S.environment = skyEnvironment(R); S.environmentIntensity = 0.8; S.fog = new THREE.Fog('#93a4b5', 90, 640);
    this.sky = makeSky(); S.add(this.sky);
    const sun = (this.sun = new THREE.DirectionalLight('#fff0db', 4.3)); this.sunTarget = new THREE.Vector3(24, 14, -4); sun.position.copy(this.sunTarget).addScaledVector(SUN_DIR, 160); sun.target.position.copy(this.sunTarget); sun.castShadow = true;
    const c = sun.shadow.camera; c.left = -72; c.right = 72; c.top = 62; c.bottom = -58; c.near = 20; c.far = 330; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06; S.add(sun, sun.target);
    this.world = new THREE.Group(); S.add(this.world); // moves with the ground
    this.dust = new DustMap(); this.fx = new Effects(this.dust); this.world.add(this.fx.group); this.site(); this.preview = new Preview(); this.world.add(this.preview.group);
    this.carMat = surfaceMaterial({ envMapIntensity: 1.25 }); this.fixMat = surfaceMaterial({});
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.12, 1600); this.pipe = new Pipeline(R, S, this.camera); this.orbit = new OrbitControls(this.camera, canvas); this.orbit.enableDamping = true; this.orbit.dampingFactor = 0.09; this.orbit.maxDistance = 480; this.orbit.minDistance = 4; this.orbit.maxPolarAngle = Math.PI * 0.53;
    this.look = { yaw: 0, pitch: 0 }; this.cam = 'orbit'; this.shake = new THREE.Vector3(); this.saved = {};
    this.snaps = []; this.shown = 0; this.rate = 1; this.events = []; this.rec = new Recorder(MAXU); this.replay = null; this.frameNo = 0; this.fps = 60; this.info = null; this.lastDrift = 0;
    this.stress = new Stress(this); this.sound = new Sound(); this.pad = new Pad(); this.fp = new FirstPerson(this); this.pipe.mist(this.fx.dust); this.pipe.mist(this.fp.fx.mesh); this.physicsMode = 'accurate'; this.ui = new UI(this); this.ui.physics(this.physicsMode); this.setQuality('auto'); this.setCamera('orbit'); this.dragLook(canvas);
    addEventListener('resize', () => this.resize()); this.resize();
    this.clock = performance.now(); this.renderer.setAnimationLoop(() => this.tick());
    window.__app = this; Object.defineProperty(window, '__per', { configurable: true, get: () => PER_FLOOR }); Object.defineProperty(window, '__stair', { get: () => STAIR }); Object.defineProperty(window, '__bd', { get: () => B });
  }

  // ---- worker ----------------------------------------------------------------------------------
  startWorker() {
    const url = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' })); this.worker = new Worker(url);
    this.worker.onmessage = ({ data }) => this.receive(data); this.worker.onerror = (e) => this.fail(e.message || 'The physics worker could not start.');
    this.send('init', { building: B.params });
  }
  send(type, data = {}, transfer = []) { this.worker.postMessage({ type, ...data }, transfer); }
  fail(m) { console.error(m); document.getElementById('loadtext').textContent = `The simulation stopped: ${m}`; this.ui?.toast(`The simulation stopped. Press Reset to start again. (${String(m).split('\n')[0]})`); }
  receive(d) {
    if (d.type === 'error') return this.fail(d.message);
    if (d.type === 'ready') {
      this.info = d; const moved = JSON.stringify(d.params) !== JSON.stringify(B.params); setBuilding(d.params); if (moved) { this.site(); this.saved = {}; this.setCamera(this.cam); } this.Xi = new Float32Array(NN * 3); this.Qi = new Float32Array(NN * 4); this.preview.hide(); this.marks = []; this.markAt = 0; this.markT = -1; this.shownTime = 0; this.buildHotel(d); this.lastFrame = null; this.fpNew = true; this.eventAt = this.slowFrom = undefined; this.snaps = []; this.events = []; this.marks = []; this.markAt = 0; this.markT = -1; this.shown = 0; this.rec.clear(); this.fx.reset(); this.leaveReplay(); this.ui.ready(d); if (this.stress.wait) this.stress.begin(); return;
    }
    if (d.type === 'record') { this.eventAt = d.start; return this.ui.record(d); } if (d.type === 'where') return this.where?.(d);
    if (d.type !== 'frame' || !this.hotel) return;
    const v = viewFrame(d.buffer); v.msg = d;
    const loud = []; for (const e of d.events) { if (e.k === 'root') this.bodies.pieces.root(e); else if (e.k === 'spawn') this.bodies.spawn(e); else if (e.k === 'gone') { this.bodies.death.set(e.id, e.t); this.bodies.live.add(e.id); } else if (MARKS.has(e.k)) this.marks.push(e); else if (e.k === 'charge' || e.k === 'chargegone') this.fp.event(e); else { loud.push(e); this.events.push(e); this.fx.event(e, MODULES); } }
    this.fx.flush(); this.rec.add(v, loud, !d.running); this.playBack(v, d);
    this.snaps.push(v); this.rate = d.rate; this.stress.cores = d.cores; this.running = d.running; this.ui.frame(v, d);
    if (this.snaps.length === 1) { v.applied = true; this.bodies.advance(v.moved); this.bodies.advance(v.moved); this.reveal(); }
  }
  async reveal() { const L = document.getElementById('loading'); if (!this.shownOnce) { this.shownOnce = true; document.getElementById('loadtext').textContent = 'Preparing the graphics'; document.getElementById('loadbar').style.width = '92%'; await new Promise((r) => setTimeout(r, 30)); try { this.tick(); await this.warm(); } catch (e) { console.warn(e); } } L.hidden = true; L.style.display = 'none'; }
  /** Street, plot and rooms around the current building. */
  site() {
    if (this.city) { this.world.remove(this.city.group, this.rooms.group); this.city.dispose(); this.rooms.dispose(); }
    this.city = new City(); this.rooms = new Rooms(); this.world.add(this.city.group, this.rooms.group);
    // how much larger than the original hotel everything around it has to look
    this.scale = Math.max(0.4, B.height / 61.2, (B.length * 0.75 + B.depth * 0.4) / 46.2); this.centre = [(B.x0 + B.x1) / 2, B.depth / 2];
  }
  /** Shows the shape that the sliders describe while they are being dragged. */
  showPreview(params) { this.preview.show(params); if (this.hotel) this.hotel.group.visible = this.fixGroup.visible = this.bodies.group.visible = this.rooms.group.visible = false; }
  hidePreview() { this.preview.hide(); if (this.hotel) this.hotel.group.visible = this.fixGroup.visible = this.bodies.group.visible = this.rooms.group.visible = true; }
  rebuild(params) { this.send('reset', { building: params }); }
  /** accurate: every lump worked out in full, however long it takes. game: keeps up with real time. The building solver is the same. */
  setPhysics(mode) { this.physicsMode = mode; this.send('mode', { value: mode }); this.ui.physics(mode); }
  /** What was calculated slowly is played back at normal speed once everything has come to rest. */
  playBack(v, d) {
    const t = v.head[0]; if (this.replay || this.stress.on || d.physics !== 'accurate') { this.slowFrom = undefined; return; } if (t < (this.shownTo ?? 0)) this.shownTo = 0; if (d.running && !d.settled && d.rate < 0.75 && (d.collapsed || d.mode === 'record')) this.slowFrom ??= Math.max(this.rec.start, this.shownTo ?? 0, (this.eventAt ?? t) - 0.6);
    if (this.slowFrom === undefined || !d.settled || t < this.slowFrom + 2) return; const from = Math.max(this.rec.start, this.slowFrom); this.slowFrom = undefined; this.shownTo = t; /* once is enough */ if (!d.collapsed && d.rate > 0.5) return; this.showing = true; this.enterReplay(); this.seek(from); this.ui.toast('Finished. This is what it looked like at normal speed.');
  }
  buildHotel(d) {
    if (this.hotel) { this.world.remove(this.hotel.group, this.bodies.group, this.fixGroup); this.hotel.dispose(); }
    if (this.rubble) { this.world.remove(this.rubble.group); this.rubble.dispose(); } this.rubble = new RubbleView(); this.world.add(this.rubble.group); this.dust.reset(); this.hotel = new Hotel(); this.world.add(this.hotel.group); this.bodies = new Bodies(this.hotel.look, this.carMat, { steelMat: this.hotel.members.steelMat, bars: (e) => this.hotel.members.sectionOf(e), members: this.hotel.members }); this.world.add(this.bodies.group);
    this.fixGroup = new THREE.Group(); this.fixtures = d.fixtures.map((f) => { const m = new THREE.Mesh(fixtureGeometry(f.kind, f.size), this.fixMat); m.castShadow = m.receiveShadow = true; this.fixGroup.add(m); return m; }); this.world.add(this.fixGroup); if (this.cam === 'cutaway') this.hotel.setCutaway(true); if (this.cam === 'room' || this.cam === 'lobby') this.hotel.glassMat.opacity = 0.12;
  }

  // ---- cameras ---------------------------------------------------------------------------------
  setCamera(name) {
    if (name === 'fp') { this.saveOrbit(); this.cam = 'fp'; this.orbit.enabled = false; this.hotel?.setCutaway(false); this.city.showTrees(true); this.camera.near = 0.04; this.camera.fov = 68; this.camera.updateProjectionMatrix(); this.renderer.toneMappingExposure = 0.98; if (this.hotel) this.hotel.glassMat.opacity = 0.3; this.rooms.setLights(false, false); this.sunFocus(); this.ui?.camera(name); this.fp.enter(); this.needShadow = true; return; } if (this.fp?.on) this.fp.leave(null);
    this.saveOrbit();
    const first = !this.saved.orbit?.used; this.cam = name; this.hotel?.setCutaway(name === 'cutaway'); this.city.showTrees(name !== 'cutaway'); this.orbit.enabled = name === 'orbit' || name === 'cutaway';
    const C = this.camera; this.look = { yaw: 0, pitch: 0 }; C.up.set(0, 1, 0);
    if (this.orbit.enabled) { const s = this.saved.orbit; if (first) { const k = this.scale, y = B.height * 0.474; this.orbit.target.set(this.centre[0] + 0.75, y, B.depth * 0.35); C.position.set(this.orbit.target.x - 83 * k, Math.max(3, y, k > 1.03 ? Math.min(75, 38 + 60 * (k - 1)) : 0), this.orbit.target.z - 93 * k); } else { C.position.copy(s.p); this.orbit.target.copy(s.t); } if (this.saved.orbit) this.saved.orbit.used = true; else this.saved.orbit = { used: true, p: C.position.clone(), t: this.orbit.target.clone() }; Object.assign(this.saved.orbit, { used: true }); C.fov = 47; this.orbit.update(); }
    else C.fov = { street: 60, drone: 44, room: 72, lobby: 68 }[name];
    if (name === 'street') this.look = { yaw: 0.16, pitch: Math.max(0.12, Math.min(0.62, 0.36 * B.height / 61.2)) }; if (name === 'room') this.look = { yaw: -0.18, pitch: -0.13 }; if (name === 'lobby') this.look = { yaw: 0.62, pitch: 0.0 }; if (name === 'drone') { this.look = { yaw: -2.25, pitch: 0.42 }; this.zoom = 124 * this.scale; }
    const inside = name === 'room' || name === 'lobby'; this.rooms.setLights(name === 'room', name === 'lobby'); this.renderer.toneMappingExposure = inside ? 1.25 : 0.92; if (this.hotel) this.hotel.glassMat.opacity = inside ? 0.12 : 0.5; C.near = inside ? 0.05 : 0.3; C.updateProjectionMatrix(); this.sunFocus(); this.ui?.camera(name); this.needShadow = true;
  }
  saveOrbit() { if (this.cam === 'orbit' || this.cam === 'cutaway') this.saved.orbit = { used: this.saved.orbit?.used, p: this.camera.position.clone(), t: this.orbit.target.clone() }; }
  /** Street and overview need the whole block in the shadow map; rooms want it sharp. */
  sunFocus() { const c = this.sun.shadow.camera, room = this.cam === 'room', lobby = this.cam === 'lobby', k = Math.max(0.6, this.scale), t = room ? [ROOM.x0 + ROOM.w / 2, B.levelY[ROOM.level] + 1.5, 3] : lobby ? [B.entranceX, 3, 6] : [this.centre[0] - 2, 14 * k, B.depth / 2 - 12.5], h = room ? 9 : lobby ? 30 : 0; this.sunTarget.set(...t); c.left = h ? -h : -72 * k; c.right = h ? h : 72 * k; c.top = h ? h : 62 * k; c.bottom = h ? -h : -58 * k; c.far = 170 + 160 * k; c.updateProjectionMatrix(); this.sun.position.copy(this.sunTarget).addScaledVector(SUN_DIR, 160 * Math.max(1, k)); this.sun.target.position.copy(this.sunTarget); this.sun.target.updateMatrixWorld(); }
  dragLook(el) {
    let on = null; el.addEventListener('pointerdown', (e) => { this.sound.start(); if (this.orbit.enabled || this.cam === 'fp') return; on = [e.clientX, e.clientY]; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => { if (!on) return; const k = this.cam === 'drone' ? 0.005 : 0.0032; this.look.yaw += (e.clientX - on[0]) * k * (this.cam === 'drone' ? 1 : 1); this.look.pitch += (e.clientY - on[1]) * k; const lim = this.cam === 'drone' ? [0.04, 1.4] : [-1.3, 1.35]; this.look.pitch = Math.max(lim[0], Math.min(lim[1], this.look.pitch)); on = [e.clientX, e.clientY]; });
    const end = () => { on = null; }; el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', (e) => { if (this.orbit.enabled) return; e.preventDefault(); if (this.cam === 'drone') this.zoom = Math.max(20, Math.min(420, this.zoom * (1 + e.deltaY * 0.001))); else { this.camera.fov = Math.max(18, Math.min(85, this.camera.fov * (1 + e.deltaY * 0.0008))); this.camera.updateProjectionMatrix(); } }, { passive: false });
  }
  placeCamera(dt, head) {
    const C = this.camera, d = [head[H.d], head[H.d + 1], head[H.d + 2]], L = this.look, moving = this.cam === 'orbit' || this.cam === 'cutaway';
    if (this.cam === 'fp') { this.fp.place(C); return; } if (moving) { this.orbit.update(); return; }
    const aim = (yaw, pitch) => new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    if (this.cam === 'drone') { L.yaw += dt * 0.022 * (this.paused() ? 0 : 1); const y = Math.max(0, Math.min(1, 1 + head[H.roof + 1] / (B.height * 0.9))), t = new THREE.Vector3(this.centre[0], 4 + (0.05 + y * 0.35) * B.height, this.centre[1] - 1.5), v = aim(L.yaw, L.pitch); C.position.copy(t).addScaledVector(v, this.zoom); C.position.y = Math.max(3, C.position.y); C.lookAt(t); return; }
    // hand-held feel: the operator's body lags behind sudden ground or floor motion
    const a = [head[H.a], head[H.a + 1], head[H.a + 2]]; for (let k = 0; k < 3; k++) this.shake.setComponent(k, this.shake.getComponent(k) * Math.exp(-dt * 7) - a[k] * dt * 0.018);
    if (this.cam === 'street') { C.position.set(-9 + d[0], 1.66 + d[1], -28.7 + d[2]).add(this.shake); C.lookAt(C.position.clone().add(aim(L.yaw * -1 + 0.62, L.pitch))); return; }
    if (this.cam === 'lobby') { C.position.set(Math.max(B.x0 + 1.6, B.entranceX - 16.75) + d[0], 1.62 + d[1], (2 * B.roomDepth + B.corridor) * 0.776 + d[2]).add(this.shake); const v = aim(Math.PI - 0.95 - L.yaw * -0.3, L.pitch); C.lookAt(C.position.clone().add(v)); return; }
    const m = this.rooms.room.matrix, p = new THREE.Vector3((ROOM.w * 2) / 3, 1.58, ROOM.d - ROOM.bathD - 0.06).applyMatrix4(m); p.x += d[0]; p.y += d[1]; p.z += d[2]; C.position.copy(p); const v = aim(Math.PI + 0.12 - L.yaw, L.pitch); v.transformDirection(m); C.up.set(m.elements[4], m.elements[5], m.elements[6]); C.lookAt(p.clone().add(v));
  }
  /** Brings the damage picture to time t, forwards or back. */
  marksTo(t) { const M = this.hotel.members; if (t < this.markT - 1e-6) { M.reset(); this.rubble.reset(); this.bodies.pieces.unmark(); this.markAt = 0; for (let i = 0; i < this.bodies.count; i++) this.bodies.live.add(i); } this.markT = t; while (this.markAt < this.marks.length && this.marks[this.markAt].t <= t + 1e-6) { const e = this.marks[this.markAt++]; if (e.k === 'grit' || e.k === 'heap') this.rubble.mark(e); else if (e.k === 'drape' || e.k === 'wires' || e.k === 'crackline' || e.k === 'squash') this.bodies.pieces.mark(e); else M.mark(e); } }
  /** Small objects are left out where they would be a few points in the picture. */
  thin() { const c = this.eyeIn(), near = Math.abs(c.y - B.levelY[ROOM.level]) < 30 && Math.hypot(c.x - ROOM.x0, c.z) < 45; for (const m of this.rooms.items) m.visible = near; for (const s of this.bodies.slot) { if (!s?.mesh) continue; const o = s.id * 7, C = this.bodies.cur, d = Math.hypot(C[o] - c.x, C[o + 1] - c.y, C[o + 2] - c.z), size = s.size ? Math.max(...s.size) : 1; s.small = d > 26 + 26 * size; s.mesh.visible = !!s.shown && !s.small; s.mesh.castShadow = d < (14 + 16 * size) * (this.q.k ?? 1); } }
  /** Where the camera is, seen from the ground that moves. */
  eyeIn() { return (this.eyeV ||= new THREE.Vector3()).copy(this.camera.position).sub(this.world.position); }
  paused() { return this.replay ? !this.replay.playing : !this.running; }

  // ---- replay ----------------------------------------------------------------------------------
  enterReplay() { if (this.rec.frames.length < 3) return; if (this.running) { this.send('pause'); this.ui.paused(true); } this.replay = { t: this.rec.start, playing: true, i: -1 }; this.cursor = 0; this.ui.replaying(true); }
  leaveReplay() { if (!this.replay) return; this.replay = null; if (this.showing) { this.showing = false; setTimeout(() => { if (!this.replay) { this.send('play'); this.ui.paused(false); } }, 0); } const v = this.snaps[this.snaps.length - 1]; if (v && this.bodies && this.rec.frames.length) { this.bodies.cur.set(this.rec.full); this.bodies.prev.set(this.rec.full); for (let i = 0; i < this.bodies.count; i++) this.bodies.live.add(i); } this.ui.replaying(false); }
  seek(t) { if (this.replay) { this.replay.t = Math.max(this.rec.start, Math.min(this.rec.end, t)); this.cursor = this.rec.events.findIndex((e) => e.t > this.replay.t); if (this.cursor < 0) this.cursor = this.rec.events.length; } }
  replayState(dt) {
    const r = this.replay, F = this.rec.frames; if (r.playing) { r.t += dt * this.ui.speed; if (r.t >= this.rec.end) { r.t = this.rec.end; r.playing = false; this.ui.replayEnded(); if (this.showing) setTimeout(() => { if (this.showing) this.leaveReplay(); }, 1200); } }
    let i = Math.min(F.length - 2, this.rec.index(r.t)); const A = F[i], B = F[i + 1], b = this.bodies;
    if (r.i !== i) { if (r.i === i - 1 && r.i >= 0) { b.prev.set(b.cur); this.rec.apply(i + 1, b.cur); } else { this.rec.bodies(i, b.prev); b.cur.set(b.prev); this.rec.apply(i + 1, b.cur); }
      for (let k = 0; k < b.count; k++) { b.live.add(k); if (b.birth[k] > A.t) b.prev.set(b.cur.subarray(k * 7, k * 7 + 7), k * 7); } r.i = i; }
    const f = Math.min(1, Math.max(0, (r.t - A.t) / (B.t - A.t))); this.mix(A.X, B.X, A.Q, B.Q, f, 1 / 32767);
    const E = this.rec.events; if (r.playing) while (this.cursor < E.length && E[this.cursor].t <= r.t) this.play(E[this.cursor++]);
    return { s: B, f, t: r.t };
  }
  mix(xa, xb, qa, qb, f, qs = 1) { const X = this.Xi, Q = this.Qi; for (let i = 0; i < X.length; i++) X[i] = xa[i] + (xb[i] - xa[i]) * f; for (let i = 0; i < Q.length; i++) Q[i] = (qa[i] + (qb[i] - qa[i]) * f) * qs; }
  play(e) { if (e.k === 'blast' && !this.replay) this.eventAt = this.eventAt === undefined || e.t > this.eventAt + 8 ? e.t : this.eventAt; if (e.k === 'blast' || e.k === 'spill') this.fp.event(e); else this.sound.event(e, this.earPosition(), this.near()); if (e.k === 'roomlost' && this.cam === 'room') { this.setCamera('drone'); this.ui.toast('The room has been destroyed. Switched to the drone.'); } }
  earPosition() { return this.camera.position; }
  near() { return this.cam === 'room' || this.cam === 'lobby' ? 1 : this.cam === 'street' ? 0.4 : 0.15; }

  // ---- frame -----------------------------------------------------------------------------------
  liveState(dt) {
    const S = this.snaps; while (S.length > 2 && S[1].head[0] <= this.shown) { const old = S.shift(); this.send('recycle', { buffer: old.buffer }, [old.buffer]); if (!S[1].applied) { S[1].applied = true; this.bodies.advance(S[1].moved); } }
    if (S.length === 1) { const v = S[0]; this.mix(v.X, v.X, v.Q, v.Q, 0); this.shown = v.head[0]; return { s: v, f: 1, t: this.shown }; }
    if (!S[1].applied) { S[1].applied = true; this.bodies.advance(S[1].moved); }
    const newest = S[S.length - 1].head[0], gap = (newest - S[0].head[0]) / (S.length - 1), lag = newest - this.shown - gap * 1.3; this.shown += dt * Math.max(0.02, this.rate) * (1 + Math.max(-0.6, Math.min(2.5, lag / (gap + 0.004)))); if (lag > 0.7) this.shown = newest - gap * 1.3; if (this.shown > newest || (!this.running && lag > -gap)) this.shown = Math.min(newest, this.running ? newest : this.shown + Math.max(dt, 0.02) * 1); if (!this.running && dt > 0.3) this.shown = newest; if (this.shown < S[0].head[0]) this.shown = S[0].head[0];
    while (S.length > 2 && S[1].head[0] <= this.shown) { const old = S.shift(); this.send('recycle', { buffer: old.buffer }, [old.buffer]); if (!S[1].applied) { S[1].applied = true; this.bodies.advance(S[1].moved); } }
    const A = S[0], B = S[1], f = Math.min(1, Math.max(0, (this.shown - A.head[0]) / Math.max(1e-6, B.head[0] - A.head[0]))); this.mix(A.X, B.X, A.Q, B.Q, f);
    while (this.events.length && this.events[0].t <= this.shown) this.play(this.events.shift());
    return { s: B, f, t: this.shown };
  }
  tick() {
    const now = performance.now(), dt = Math.min(0.1, (now - this.clock) / 1000); this.clock = now; this.frameNo++; this.pace((now - (this.lastFrameAt || now)) / 1000); this.lastFrameAt = now; this.fps += (1 / Math.max(dt, 0.001) - this.fps) * 0.05; if (!this.hotel || !this.snaps.length) return;
    budget.begin(); this.ui.poll(dt); const { s, f, t } = this.replay ? this.replayState(dt) : this.liveState(dt), head = s.head;
    this.world.position.set(head[H.d], head[H.d + 1], head[H.d + 2]);
    barPixel.value = (0.75 * Math.tan((this.camera.fov * Math.PI) / 360)) / Math.max(200, innerHeight * this.renderer.getPixelRatio()) * 2 * 0.62; this.marksTo(t); const pair = this.replay ? [this.rec.frames[this.replay.i].t, s.t] : [this.snaps[0].head[0], s.head[0]]; this.bodies.t0 = pair[0]; this.bodies.t1 = pair[1]; this.bodies.draw(f, s.cars, t, head[H.car], head[H.car + 1]); this.bodies.pieces.k = this.q.k ?? 1; this.hotel.leanAt = 62 * this.q.k ** 1.5; this.bodies.pieces.update(this.camera, innerHeight * this.renderer.getPixelRatio(), this.q.pieces, this.allNow); this.hotel.members.most = this.q.carved; this.hotel.members.tiesMost = this.q.ties; this.hotel.members.exact = this.hotel.floors.exact = !!this.allNow; this.hotel.members.reach = this.q.reach; if (this.rodsFor !== this.q || this.rodsOf !== this.hotel) { this.rodsFor = this.q; this.rodsOf = this.hotel; this.hotel.members.rods.budget(this.q.rods, this.q.rods * 0.3); } this.hotel.update(this.Xi, this.Qi, s, this.camera, (id) => this.bodies.at(id)); this.city.sortTrees(this.camera.position, this.camera.getWorldDirection(this.dirV ||= new THREE.Vector3())); this.city.update(s.lamp, s.tree); if (this.frameNo % 6 === 0) this.thin(); this.fx.setTime(t); this.rubble.limit = this.q; if (this.allNow) this.rubble.finish(this.eyeIn()); this.rubble.update(t, this.eyeIn()); this.dust.to(t);
    this.fixtures.forEach((m, i) => { const o = i * 8, F = s.fix; m.visible = F[o] > 0.5; m.position.set(F[o + 1], F[o + 2], F[o + 3]); m.quaternion.set(F[o + 4], F[o + 5], F[o + 6], F[o + 7]); });
    const roomSeen = s.head[H.roomAlive] > 0 && this.cam !== 'cutaway' && !s.gone[ROOM.level * PER_FLOOR + B.panels[ROOM.panel].j[0]]; this.rooms.update(this.Xi, s.room, roomSeen, dt); this.rooms.pendant.rotation.set(-head[H.pend + 1], 0, head[H.pend]); this.rooms.lobbyMesh.visible = this.cam !== 'cutaway';
    this.shownTime = t; if (this.fpNew && this.hotel) { this.fpNew = false; this.lastFrame = s; this.fp.built(); } this.fp.update(dt, s); this.placeCamera(dt, head);
    let md = 0; for (const q of s.drift) if (q > md && q < 0.2) md = q; const rate = this.paused() ? 0 : Math.abs(md - this.lastDrift) / Math.max(dt, 0.004); this.lastDrift = md; const still = this.paused();
    this.sound.update(still ? 0 : Math.hypot(head[H.v], head[H.v + 1], head[H.v + 2]), still ? 0 : rate, md, still ? 0 : (head[H.roof + 1] < -0.4 ? head[H.kinetic] : 0), this.near());
    this.ui.draw(s, t); const lively = !this.paused() && (this.fp.on || (this.snaps[0]?.moved?.length || 0) > 8 || Math.hypot(head[H.v], head[H.v + 1], head[H.v + 2]) > 0.004 || Math.abs(md) > 2e-4 || !!this.replay); if (this.needShadow || this.frameNo % (lively ? this.q.every : 60) === 0) { this.renderer.shadowMap.needsUpdate = this.shadowed = true; this.needShadow = false; } else this.shadowed = false;
    const js = performance.now() - now; this.pipe.render(); this.trim(); this.stress.frame(t, js); if (this.frameNo % 15 === 0 && !document.getElementById('fps').hidden) document.getElementById('fps').textContent = `${Math.round(this.fps)} frames per second, ${((this.pipe.load?.triangles || 0) / 1e6).toFixed(1)} million triangles`;
  }
  /** Everything that first appears with a crack or a blast is drawn once behind the loading screen, so that the graphics card has it ready. */
  async warm() {
    const off = [], few = []; this.scene.traverse((o) => { if ((o.isObject3D) && !o.visible) { off.push(o); o.visible = true; } }); const set = (o, k, v) => { few.push([o, k, o[k]]); o[k] = v; }; for (const L of [...this.rubble.levels, this.rubble.surf]) for (const c of L) { set(c.g, 'instanceCount', 1); } for (const g of [this.fx.dustGeo, this.fx.shard.geo, this.fx.grit.geo]) set(g, 'instanceCount', 1);
    const extra = this.hotel.members.samples(); this.world.add(extra); try { await this.renderer.compileAsync(this.scene, this.camera); } catch { /* the first picture will do it */ } this.renderer.shadowMap.needsUpdate = true; this.pipe.render(); for (const [o, k, v] of few) o[k] = v; for (const o of off) o.visible = false; this.world.remove(extra); extra.traverse((o) => o.geometry?.dispose()); this.needShadow = true;
  }
  /** Automatic quality: when pictures come too slowly, first the resolution goes down, then dust, shadows and distant detail; later up again. It never touches the controls or the physics. */
  pace(gap) {
    if (this.quality !== 'auto' || document.hidden || gap > 0.5 || gap <= 0) return; const P = (this.paceOf ||= { sum: 0, n: 0, good: 0, step: 2, hold: 0 }); P.sum += gap; P.n++; if (P.n < 40) return; const g = (P.sum / P.n) * 1000, now = performance.now(); P.sum = P.n = 0;
    if (g > 23 && P.step < AUTO.length - 1 && now > P.hold) { P.failed = P.step; P.failedAt = now; P.step += g > 45 ? 2 : 1; P.step = Math.min(P.step, AUTO.length - 1); P.good = 0; P.hold = now + 900; this.useQuality(AUTO[P.step]); } else if (g < 17.6) { P.good++; if (P.good > 6 && P.step > 0 && !(P.failed === P.step - 1 && now - P.failedAt < 40000)) { P.step--; P.good = 0; P.hold = now + 900; this.useQuality(AUTO[P.step]); } } else P.good = 0;
  }
  setQuality(name) { this.quality = name; this.paceOf = null; this.useQuality(name === 'auto' ? AUTO[2] : QUALITY[name]); }
  /** The quality setting, with less detail far away while the picture is close to its limit of triangles. */
  trimmed() { const Q = this.whole, k = TRIM[this.trimAt], n = (v) => Math.round(v * k); return { ...Q, k, ties: n(Q.ties), rods: n(Q.rods), carved: Math.max(3, n(Q.carved)), reach: Q.reach * Math.sqrt(k), stones: n(Q.stones), strew: n(Q.strew), pieces: n(Q.pieces) }; }
  /** Looks at what was drawn and takes detail away before the limit is reached; gives it back when there has been room for a while. */
  trim() {
    const L = this.pipe.load?.triangles || 0, lim = this.whole.limit; if (!this.shadowed || !L || this.allNow) return; this.trimHold = Math.max(0, (this.trimHold || 0) - 1); const r = L / lim; let to = this.trimAt; if (r > 0.84 && !this.trimHold) to = Math.min(TRIM.length - 1, to + (r > 1 ? 2 : 1)); else if (r < 0.55 && to > 0 && ++this.roomy > 40) to--; else if (r >= 0.55) this.roomy = 0;
    if (to !== this.trimAt) { this.trimHold = 2; this.roomy = 0; this.trimAt = to; this.q = this.trimmed(); this.bodies.pieces.wait = 0; this.rubble.moved = true; }
  }
  useQuality(Q) {
    const shadow = this.q?.shadow; this.whole = Q; if (this.trimAt === undefined || this.trimOf !== Q.limit) { this.trimOf = Q.limit; this.trimAt = Q.limit < 1e6 ? 4 : 0; this.trimHold = 0; } const q = (this.q = this.trimmed()); this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, q.ratio)); if (shadow !== q.shadow) { this.sun.shadow.mapSize.set(q.shadow, q.shadow); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; } this.fx.u.uAmount.value = q.dust; this.needShadow = true;
    this.pipe.ao = q.ao; this.pipe.scale = Q === QUALITY.high ? 0.75 : 0.5; this.pipe.softScale = q.soft || 0.5;
    this.resize();
  }
  resize() { this.ui?.resize(); const w = innerWidth, h = innerHeight; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; const bare = document.body.classList.contains('bare'), dy = bare ? 0 : Math.round((document.getElementById('deck')?.offsetHeight || 0) / 2 - 14), dx = bare || w < 900 ? 0 : 34; if (dx || dy) this.camera.setViewOffset(w, h, -dx, dy, w, h); else this.camera.clearViewOffset(); this.camera.updateProjectionMatrix(); this.pipe.setSize(w, h); this.ui?.resize(); }
}
void shared; new App().start().catch((e) => { console.error(e); document.getElementById('loadtext').textContent = `This page needs WebGL 2 and Web Workers. ${e.message}`; });
