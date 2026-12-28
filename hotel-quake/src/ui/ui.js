// Controls and readouts.
import { PRESETS, GROUND_TYPES } from '../physics/ground.js';
import { H } from '../physics/protocol.js';
import { B, STORIES, NCOL, PRESET_BUILDINGS, LIMITS as RANGE, describe, randomBuilding, ordinal } from '../physics/building.js';
import { GLASS_COUNT } from '../physics/facade.js';
const $ = (id) => document.getElementById(id);
const INK = '#1f2a2d', SOFT = '#56656a', RULE = '#c9d1cd', PEN = '#1c4f74', RED = '#a5301d', AMBER = '#c58a1c', OK = '#4a7560';
const dirName = (d) => (d <= 10 || d >= 170 ? 'along the front' : d >= 80 && d <= 100 ? 'across, front to back' : 'diagonal');
const LOOSE = [[0.003, 'Walls crack'], [0.01, 'Windows, columns crack'], [0.025, 'Columns give way']], TIGHT = [[0.003, 'Walls crack'], [0.01, 'Windows crack'], [0.03, 'Columns weaken'], [0.07, 'Columns give way']];
const UNIT = { floors: (v) => `${v}`, bays: (v) => `${v}`, wing: (v) => `${v}`, bayWidth: (v) => `${v.toFixed(1)} m`, roomDepth: (v) => `${v.toFixed(1)} m`, corridor: (v) => `${v.toFixed(1)} m`, lobbyH: (v) => `${v.toFixed(1)} m`, guestH: (v) => `${v.toFixed(1)} m`, fc: (v) => `${v} MPa`, rho: (v) => `${v.toFixed(1)}%`, ties: (v) => `every ${v} mm` };

export class UI {
  constructor(app) {
    this.app = app; this.mode = 'quake'; this.speed = 1; this.p = { ...PRESETS[2] }; this.seed = 1 + (Math.random() * 1e6 | 0); this.table = { amp: 0.05, freq: 0.46, dir: 0, vertical: false, padX: 0, padZ: 0 }; this.tableOn = false; this.trace = []; this.rec = null; this.f = null; this.pads = 0; this.pv = [0, 0];
    this.build();
  }
  build() {
    const A = this.app; $('presets').innerHTML = PRESETS.map((p) => `<button data-v="${p.id}">${p.label}</button>`).join('');
    $('presets').onclick = (e) => { const p = PRESETS.find((q) => q.id === e.target.dataset?.v); if (p) { this.p = { ...p }; this.showQuake(); } };
    const slide = (id, fn) => { $(id).oninput = () => { fn(+$(id).value); this.showQuake(); }; };
    slide('mag', (v) => (this.p.magnitude = v)); slide('dist', (v) => (this.p.distance = Math.round(5 * Math.pow(40, v)))); slide('dir', (v) => (this.p.directionDeg = v)); slide('int', (v) => (this.p.intensity = v)); $('vert').onchange = () => { this.p.vertical = $('vert').checked; };
    $('soil').onclick = (e) => { if (e.target.dataset.v) { this.p.soil = e.target.dataset.v; this.showQuake(); } };
    $('run').onclick = () => { if (this.moving && this.mode === 'quake') A.send('stop'); else this.quake(); }; $('new').onclick = () => { this.seed++; this.quake(); };
    $('tab-quake').onclick = () => this.setMode('quake'); $('tab-table').onclick = () => this.setMode('table'); $('tab-build').onclick = () => this.setMode('build');
    // shake table
    $('amp').oninput = () => { this.table.amp = +$('amp').value; this.showTable(); }; $('freq').oninput = () => { this.table.freq = 0.1 * Math.pow(100, +$('freq').value); this.showTable(); }; $('tdir').oninput = () => { this.table.dir = +$('tdir').value; this.showTable(); }; $('tvert').onchange = () => { this.table.vertical = $('tvert').checked; this.showTable(); };
    $('tune').onclick = () => { this.table.freq = this.natural(); this.showTable(); }; $('tstart').onclick = () => { if (this.tableOn) this.stop(); else { this.tableOn = true; this.showTable(true); } }; this.pad();
$('era').onclick = (e) => { const v = e.target.dataset.v; if (v) this.setBuilding({ ...PRESET_BUILDINGS[v] }, v === 'modern' ? 'Rebuilding with modern code' : 'Rebuilding as a 1970s frame'); };
    // the building
    this.bp = { ...B.params }; for (const k in RANGE) { const el = $('b-' + k), [lo, hi, st] = RANGE[k]; el.min = lo; el.max = hi; el.step = st; el.oninput = () => { this.bp[k] = +el.value; this.showBuilding(true); }; el.onchange = () => this.setBuilding(this.bp); }
    for (const k of ['shape', 'lobby']) $(k).onclick = (e) => { if (e.target.dataset.v) this.setBuilding({ ...this.bp, [k]: e.target.dataset.v }); }; $('core').onchange = () => this.setBuilding({ ...this.bp, core: $('core').checked });
    $('random').onclick = () => { $('bseed').value = 1 + (Math.random() * 99999 | 0); $('bseed').onchange(); }; $('bseed').onchange = () => { const n = Math.max(1, Math.round(+$('bseed').value) || 1); $('bseed').value = n; this.setBuilding(randomBuilding(n), `Random building ${n}`); };
    // transport
    $('stop').onclick = () => this.stop(); $('pause').onclick = () => { if (A.replay) { A.replay.playing = !A.replay.playing; if (A.replay.playing && A.replay.t >= A.rec.end) A.seek(A.rec.start); this.paused(!A.replay.playing); } else { const p = A.running; A.send(p ? 'pause' : 'play'); this.paused(p); } };
    $('reset').onclick = () => { this.tableOn = false; A.send('reset'); }; $('after').onclick = () => this.aftershock(); $('replay').onclick = () => (A.replay ? A.leaveReplay() : A.enterReplay());
    $('speed').onchange = () => { this.speed = +$('speed').value; A.send('speed', { value: this.speed }); }; $('scrub').oninput = () => { const r = A.rec; if (A.replay) { A.replay.playing = false; A.seek(r.start + (r.end - r.start) * +$('scrub').value); this.paused(true); } };
    $('sound').onclick = () => { const on = $('sound').getAttribute('aria-pressed') !== 'true'; $('sound').setAttribute('aria-pressed', on); $('sound').textContent = on ? 'Sound on' : 'Sound off'; A.sound.start(); A.sound.setOn(on); };
    $('quality').onchange = () => A.setQuality($('quality').value); $('hide').onclick = () => { document.body.classList.toggle('bare'); $('hide').textContent = document.body.classList.contains('bare') ? 'Show panels' : 'Hide panels'; A.resize(); };
    $('perfopen').onclick = () => { const on = $('perf').hidden; $('perf').hidden = !on; $('perfopen').setAttribute('aria-expanded', on); }; $('showfps').onchange = () => { $('fps').hidden = !$('showfps').checked; };
    $('stress').onclick = () => { if (A.stress.on || A.stress.wait) { A.stress.stop('Stress test stopped'); this.stressing(false); } else { this.stressing(true); A.stress.start(); } }; $('stresscopy').onclick = async () => { const t = $('stressout').textContent; try { await navigator.clipboard.writeText(t); this.toast('Results copied'); } catch { const r = document.createRange(); r.selectNodeContents($('stressout')); getSelection().removeAllRanges(); getSelection().addRange(r); this.toast('Results selected. Copy them with your keyboard.'); } };
    $('modes').onclick = (e) => { if (e.target.dataset.v) A.setPhysics(e.target.dataset.v); }; $('skip').onclick = () => A.leaveReplay();
    $('cams').onclick = (e) => { if (e.target.dataset.c) A.setCamera(e.target.dataset.c); };
    addEventListener('keydown', (e) => { if (A.fp?.on) return; if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'range') return; if (e.code === 'Space' && e.target.tagName !== 'BUTTON') { e.preventDefault(); $('pause').click(); } const n = +e.key; if (n >= 1 && n <= 6) $('cams').children[n - 1].click(); });
    addEventListener('pointerdown', () => A.sound.start(), { once: true }); this.showQuake(); this.resize();
  }
  setMode(m) { this.mode = m; for (const [k, id] of [['quake', 'quake'], ['table', 'table'], ['build', 'build']]) { $('tab-' + id).setAttribute('aria-selected', m === k); $('pane-' + id).hidden = m !== k; } if (this.tableOn && m === 'quake') this.stop(); this.showTable(); }
  /** Sends the building to the solver. Everything restarts with it. */
  setBuilding(p, note) { this.bp = { ...p }; this.tableOn = false; this.building = true; this.showBuilding(true); $('buildfact').textContent = 'Building it and letting it settle'; this.app.rebuild(this.bp); if (note) this.toast(note); }
  showBuilding(preview) {
    const p = this.bp, b = describe(p); for (const k in RANGE) { $('b-' + k).value = p[k]; $('o-' + k).textContent = k === 'colPct' ? `${p[k]}%, ${b.colSizes[0].toFixed(2)} m` : k === 'beamPct' ? `${p[k]}%, ${b.beamD.toFixed(2)} m` : UNIT[k](+p[k]); }
    for (const k of ['shape', 'lobby']) for (const q of $(k).children) q.classList.toggle('on', q.dataset.v === p[k]); $('core').checked = p.core; $('wingrow').hidden = p.shape === 'rect';
    for (const q of $('era').children) q.classList.toggle('on', Object.entries(PRESET_BUILDINGS[q.dataset.v]).every(([k, v]) => p[k] === v));
    if (preview) { this.app.showPreview(p); $('buildfact').textContent = `${b.height.toFixed(0)} m tall, ${b.length.toFixed(0)} by ${b.depth.toFixed(0)} m. Let go to build it.`; }
  }
  showQuake() {
    const p = this.p; $('mag').value = p.magnitude; $('o-mag').textContent = p.magnitude.toFixed(1); $('dist').value = Math.log(p.distance / 5) / Math.log(40); $('o-dist').textContent = `${p.distance} km`; $('dir').value = p.directionDeg; $('o-dir').textContent = `${p.directionDeg}°, ${dirName(p.directionDeg)}`; $('int').value = p.intensity; $('o-int').textContent = `${p.intensity.toFixed(1)}x`; $('int-note').hidden = p.intensity <= 1.001; $('vert').checked = p.vertical;
    for (const b of $('soil').children) b.classList.toggle('on', b.dataset.v === p.soil); for (const b of $('presets').children) { const q = PRESETS.find((k) => k.id === b.dataset.v); b.classList.toggle('on', ['magnitude', 'distance', 'soil', 'directionDeg', 'intensity'].every((k) => q[k] === p[k])); }
  }
  natural() { const T = this.app.info?.period; if (!T) return 0.46; const a = (this.table.dir * Math.PI) / 180; return 1 / (Math.cos(a) ** 2 >= 0.5 ? T.x : T.z); }
  showTable(force) {
    const t = this.table, x = (f) => Math.log(f / 0.1) / Math.log(100); $('amp').value = t.amp; $('o-amp').textContent = `${t.amp.toFixed(2)} g`; $('freq').value = x(t.freq); $('o-freq').textContent = `${t.freq < 1 ? t.freq.toFixed(2) : t.freq.toFixed(1)} Hz`; $('tdir').value = t.dir; $('o-tdir').textContent = `${t.dir}°, ${dirName(t.dir)}`; $('tvert').checked = t.vertical;
    if (this.app.info) { const n = this.natural(); $('marks').innerHTML = `<i style="left:${x(n) * 100}%"></i><em style="left:${x(n) * 100}%">hotel's own, ${n.toFixed(2)} Hz</em>`; } $('tstart').textContent = this.tableOn ? 'Stop table' : 'Start table'; $('tstart').classList.toggle('stop', this.tableOn);
    if (this.tableOn || force) this.app.send('table', { command: { ...t } });
  }
  pad() {
    const P = $('pad'), K = $('knob'), R = 0.6; const set = (x, z) => { this.table.padX = x * R; this.table.padZ = z * R; K.style.left = `${50 + x * 42}%`; K.style.top = `${50 - z * 42}%`; if (!this.tableOn) { this.tableOn = true; if (!this.waveSet) { this.table.amp = 0; this.waveSet = true; } } this.showTable(true); };
    this.setPad = set; let on = false; const at = (e) => { const b = P.getBoundingClientRect(), c = (v) => Math.max(-1, Math.min(1, v)); set(c(((e.clientX - b.left) / b.width - 0.5) / 0.42), -c(((e.clientY - b.top) / b.height - 0.5) / 0.42)); };
    P.onpointerdown = (e) => { on = true; P.setPointerCapture(e.pointerId); at(e); }; P.onpointermove = (e) => on && at(e); const up = () => { if (on) { on = false; set(0, 0); } }; P.onpointerup = P.onpointercancel = up;
    P.onkeydown = (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (d) { e.preventDefault(); set(...d); } }; P.onkeyup = (e) => { if (e.key.startsWith('Arrow')) set(0, 0); };
  }
  /** PS5 (or any standard) controller, read every frame. */
  poll(dt) {
    if (this.app.fp?.on) return;
    const g = navigator.getGamepads ? [...navigator.getGamepads()].find((q) => q && q.connected && q.axes.length >= 4) : null; if (!g) { if (this.gp) { this.gp = null; $('padstate').textContent = 'Controller disconnected.'; } return; }
    if (!this.gp) { this.gp = { b: [] }; $('padstate').textContent = 'Controller connected. Left stick shoves the ground, right stick sets amplitude (up, down) and frequency (left, right). Cross starts or stops, circle pauses, triangle changes camera.'; this.toast('Controller connected'); }
    const dz = (v) => (Math.abs(v) < 0.1 ? 0 : (v - Math.sign(v) * 0.1) / 0.9), [lx, ly, rx, ry] = g.axes.map(dz); const press = (i) => { const p = g.buttons[i]?.pressed, was = this.gp.b[i]; this.gp.b[i] = p; return p && !was; };
    if (lx || ly || this.gp.held) { if (this.mode !== 'table') this.setMode('table'); this.gp.held = !!(lx || ly); this.setPad(lx, -ly); }
    if (rx || ry) { if (this.mode !== 'table') this.setMode('table'); this.table.amp = Math.max(0, Math.min(1.5, this.table.amp - ry * dt * 0.5)); this.table.freq = Math.max(0.1, Math.min(10, this.table.freq * Math.exp(rx * dt * 1.2))); this.waveSet = true; this.showTable(); }
    if (press(0)) { if (this.mode === 'table') $('tstart').click(); else $('run').click(); } if (press(1)) $('pause').click(); if (press(3)) { const c = [...$('cams').children], i = c.findIndex((b) => b.classList.contains('on')); c[(i + 1) % c.length].click(); }
  }
  quake(extra = {}, note) { const A = this.app; A.leaveReplay(); this.tableOn = false; this.showTable(); A.send('speed', { value: this.speed }); A.send('record', { params: { ...this.p, seed: this.seed, ...extra } }); this.paused(false); if (note) this.toast(note); }
  aftershock() { const m = Math.max(4.5, Math.round((this.p.magnitude - 0.9) * 10) / 10); this.quake({ magnitude: m, seed: (this.seed = this.seed + 101) }, `Aftershock, magnitude ${m.toFixed(1)}, on the hotel as it stands`); }
  stop() { this.tableOn = false; this.app.send('stop'); this.showTable(); }
  paused(p) { $('pause').textContent = p ? 'Play' : 'Pause'; }
  replaying(on) { $('replay').textContent = on ? 'Back to live' : 'Replay'; $('scrub').hidden = !on; $('skip').hidden = !(on && this.app.showing); for (const id of ['stop', 'after', 'reset']) $(id).disabled = on; this.paused(!on && !this.app.running); }
  physics(m) { for (const b of $('modes').children) b.classList.toggle('on', b.dataset.v === m); }
  replayEnded() { this.paused(true); }
  camera(name) { for (const b of $('cams').children) b.classList.toggle('on', b.dataset.c === name); }
  stressing(on) { $('stress').textContent = on ? 'Stop stress test' : 'Run stress test'; $('stress').classList.toggle('stop', on); }
  stressDone(R, text) { this.stressing(false); $('stressout').textContent = text; $('stressout').hidden = $('stresscopy').hidden = false; $('perf').hidden = false; $('perfopen').setAttribute('aria-expanded', true); this.toast('Stress test finished'); }
  toast(m) { const t = $('toast'); t.textContent = m; t.hidden = false; clearTimeout(this.tt); this.tt = setTimeout(() => (t.hidden = true), 3600); }
  ready(d) {
    this.trace = []; this.rec = null; this.peaks = null; if (!this.waveSet) this.table.freq = 1 / d.period.x; this.building = false; this.bp = { ...d.params }; this.showBuilding(); this.showTable(); this.paused(true);
    const preset = Object.keys(PRESET_BUILDINGS).find((k) => Object.entries(PRESET_BUILDINGS[k]).every(([n, v]) => d.params[n] === v)), slow = d.speed < 1; this.limits = B.detailing > 0.5 ? TIGHT : LOOSE;
    $('erafact').textContent = `${preset ? (preset === 'modern' ? 'Ductile frame, core walls' : 'Open lobby, weak columns') : `Own design, ${B.stories} floors`}. Sways every ${d.period.first.toFixed(1)}\u00a0s.`; $('predict').textContent = '';
    $('buildfact').textContent = `${B.height.toFixed(0)} m tall, ${B.length.toFixed(0)} by ${B.depth.toFixed(0)} m, ${Math.round(d.weight / 9.81e6).toLocaleString('en')} thousand tonnes. Sways every ${d.period.first.toFixed(1)} s. ${slow ? `The solver will run at about ${d.speed.toFixed(1)}x real time here.` : 'The solver keeps up with real time here.'}`; $('buildfact').classList.toggle('warn', slow);
    $('roomcam').textContent = `Room, ${ordinal(B.roomLevel + 1)} floor`;
  }
  record(r) { this.rec = r; this.recs = [...(this.recs || []), r]; $('predict').textContent = `This record peaks at ${r.pga.toFixed(2)} g and moves the ground ${(r.pgd * 100).toFixed(0)} cm. Strong waves arrive after ${r.tS.toFixed(1)} s, shaking lasts about ${Math.round(r.duration - r.tS)} s.`; }
  frame(v, d) {
    const h = v.head, t = h[0]; if (!this.trace.length || t > this.trace[this.trace.length - 1][0]) this.trace.push([t, h[H.a], h[H.a + 2], h[H.roof], h[H.roof + 2], h[H.a + 1]]);
    this.moving = d.mode === 'record' || d.mode === 'table'; const q = $('run'), on = d.mode === 'record'; q.textContent = on ? 'Stop earthquake' : 'Start earthquake'; q.classList.toggle('stop', on);
    if (!this.app.replay) { $('pause').textContent = d.running ? 'Pause' : 'Play'; $('status').textContent = d.status; const slow = d.running && d.rate < this.speed * 0.9; $('rate').textContent = d.running ? (slow ? `${d.physics === 'accurate' && d.rate < 0.75 ? 'Calculating, ' : ''}${d.rate < 0.75 ? `1/${Math.max(2, Math.round(1 / Math.max(0.002, d.rate)))} speed` : `${d.rate.toFixed(2)}x speed`}` : `${this.speed}x real time`) : 'Paused'; $('rate').classList.toggle('slow', slow); this.stats = d.stats; }
  }
  resize() { document.documentElement.style.setProperty('--deck', `${$('deck').offsetHeight}px`); }
  fit(c) { const now = performance.now(), r = c.boxAt > now - 700 ? c.box : ((c.boxAt = now), (c.box = c.getBoundingClientRect())), k = Math.min(2, devicePixelRatio || 1); if (!r.width) return null; if (c.width !== Math.round(r.width * k) || c.height !== Math.round(r.height * k)) { c.width = Math.round(r.width * k); c.height = Math.round(r.height * k); } const x = c.getContext('2d'); x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, r.width, r.height); return [x, r.width, r.height]; }
  draw(s, t) {
    if ((this.n = (this.n || 0) + 1) % 3) return; const h = s.head, A = this.app;
    $('r-roof').textContent = h[H.roof + 1] < -1 ? `${(-h[H.roof + 1]).toFixed(0)} m down` : `${Math.hypot(h[H.roof], h[H.roof + 2]).toFixed(2)} m`; $('r-peak').textContent = h[H.roof + 1] < -1 ? 'collapsed' : `${h[H.peakRoof].toFixed(2)} m`; $('r-ground').textContent = `${(Math.hypot(h[H.a], h[H.a + 2]) / 9.81).toFixed(2)} g`;
    let g = 0, c = 0; for (const m of s.module) if (m === 2) g++; else if (m > 2) g++; for (let i = 0; i < NCOL; i++) if (s.crush[i] > 40 || s.state[i] === 2) c++; $('r-glass').textContent = `${Math.min(GLASS_COUNT, g)} of ${GLASS_COUNT}`; $('r-cols').textContent = `${c} of ${NCOL}`;
    if (A.replay) { $('status').textContent = `Replay, ${(t - A.rec.start).toFixed(1)} s of ${(A.rec.end - A.rec.start).toFixed(1)} s`; $('rate').textContent = `${this.speed}x`; if (A.replay.playing) $('scrub').value = (t - A.rec.start) / Math.max(0.01, A.rec.end - A.rec.start); }
    this.drawDrift(s); this.drawTrace(t);
  }
  drawDrift(s) {
    const f = this.fit($('drift')); if (!f) return; const [x, w, h] = f, L = this.limits || LOOSE, max = L === TIGHT ? 0.08 : 0.04, x0 = 22, W = w - x0 - 4, foot = 16 * L.length + 4, top = 2, rowH = (h - foot - top) / STORIES, gap = Math.min(2, rowH * 0.25), X = (d) => x0 + W * Math.sqrt(Math.min(1, d / max)); x.font = '500 11px "Barlow Semi Condensed", sans-serif'; x.textBaseline = 'middle';
    for (let i = 0; i < STORIES; i++) { const y = top + (STORIES - 1 - i) * rowH, d = s.drift[i], p = s.peak[i], col = p < L[0][0] ? OK : p < L[1][0] ? AMBER : p < L[2][0] ? '#c0561c' : RED; x.fillStyle = '#e2e7e3'; x.fillRect(x0, y + gap / 2, W, rowH - gap); x.globalAlpha = 0.35; x.fillStyle = col; x.fillRect(x0, y + gap / 2, X(p) - x0, rowH - gap); x.globalAlpha = 1; x.fillRect(x0, y + gap / 2, X(d) - x0, rowH - gap); if (i % Math.max(1, Math.ceil(11 / rowH)) === 0) { x.fillStyle = SOFT; x.textAlign = 'right'; x.fillText(i === 0 ? 'L' : String(i + 1), x0 - 5, y + rowH / 2 + 0.5); } }
    L.forEach(([d, name], i) => { const a = Math.round(X(d)) - 0.5; x.strokeStyle = i === 0 ? '#8b6410' : RED; x.lineWidth = 1; x.beginPath(); x.moveTo(a, top); const y = h - foot + 10 + i * 16; x.lineTo(a, y); x.stroke(); x.fillStyle = INK; const label = `${name} ${+(d * 100).toFixed(1)}%`, tw = x.measureText(label).width, px = a + 5 + tw <= w ? a + 5 : Math.max(0, a - 5 - tw); x.textAlign = 'left'; if (px < a) { x.fillStyle = '#eef1ee'; x.fillRect(px - 2, y - 8, tw + 4, 13); } x.fillStyle = INK; x.fillText(label, px, y - 1); });
  }
  drawTrace(t) {
    const f = this.fit($('trace')); if (!f) return; const [x, w, h] = f, A = this.app, T = this.trace, r = this.rec, live = !A.replay, mid = h * 0.52; let t0, t1; if (!live) { t0 = A.rec.start; t1 = Math.max(A.rec.end, t0 + 1); } else if (r && t < r.start + r.duration + 25) { t0 = r.start - 1; t1 = r.start + r.duration + 4; if (t > t1 - 2) { t1 = t + 2; } } else { t1 = Math.max(t, 24); t0 = t1 - 24; }
    const X = (q) => ((q - t0) / (t1 - t0)) * w; x.strokeStyle = '#e0e6e1'; x.lineWidth = 1; x.beginPath(); const step = t1 - t0 > 90 ? 10 : t1 - t0 > 35 ? 5 : 1; for (let q = Math.ceil(t0 / step) * step; q < t1; q += step) { x.moveTo(X(q) + 0.5, 0); x.lineTo(X(q) + 0.5, h); } x.moveTo(0, mid); x.lineTo(w, mid); x.stroke(); x.font = '500 12px "Barlow Semi Condensed", sans-serif'; x.textBaseline = 'alphabetic';
    let pk = 0.02; if (r && live) pk = Math.max(pk, r.pga); for (let i = 0; i < T.length; i += 3) if (T[i][0] >= t0 && T[i][0] <= t1) pk = Math.max(pk, Math.hypot(T[i][1], T[i][2]) / 9.81); const Y = (g) => mid - (g / pk) * h * 0.4;
    const main = r ? [Math.cos((r.params.directionDeg * Math.PI) / 180), Math.sin((r.params.directionDeg * Math.PI) / 180)] : [Math.cos((this.table.dir * Math.PI) / 180), Math.sin((this.table.dir * Math.PI) / 180)];
    if (r && live && r.start + r.duration > t0) { x.strokeStyle = '#b9cbd8'; x.beginPath(); for (let i = 0; i < r.ax.length; i++) { const q = r.start + i * r.dt, y = Y((r.ax[i] * main[0] + r.az[i] * main[1]) / 9.81); i ? x.lineTo(X(q), y) : x.moveTo(X(q), y); } x.stroke(); }
    const cut = live ? Infinity : t; const line = (get, col, lw) => { x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); let on = false; for (const q of T) { if (q[0] < t0 || q[0] > t1 || q[0] > cut) continue; const px = X(q[0]), y = get(q); on ? x.lineTo(px, y) : x.moveTo(px, y); on = true; } x.stroke(); };
    if (!live) { const c2 = cut; void c2; x.globalAlpha = 0.3; x.strokeStyle = PEN; x.beginPath(); let on = false; for (const q of T) { const px = X(q[0]), y = Y((q[1] * main[0] + q[2] * main[1]) / 9.81); on ? x.lineTo(px, y) : x.moveTo(px, y); on = true; } x.stroke(); x.globalAlpha = 1; }
    line((q) => Y((q[1] * main[0] + q[2] * main[1]) / 9.81), PEN, 1.2); let rm = 0.05; for (const q of T) if (Math.abs(q[3]) < 4 && Math.abs(q[4]) < 4) rm = Math.max(rm, Math.hypot(q[3], q[4])); line((q) => mid - Math.max(-1, Math.min(1, (q[3] * main[0] + q[4] * main[1]) / rm)) * h * 0.4, RED, 1.2);
    if (r) for (const [q, n] of [[r.tP, 'P-waves'], [r.tS, 'S-waves']]) { const a = X(r.start + q); if (a > 0 && a < w) { x.strokeStyle = SOFT; x.setLineDash([3, 3]); x.beginPath(); x.moveTo(a, 0); x.lineTo(a, h); x.stroke(); x.setLineDash([]); x.fillStyle = SOFT; const tight = n[0] === 'P' && X(r.start + r.tS) - a < 54; const ty = tight ? h - 19 : h - 6; x.textAlign = 'left'; x.fillStyle = 'rgba(248,250,247,.85)'; x.fillRect(a + 2, ty - 10, x.measureText(n).width + 4, 13); x.fillStyle = SOFT; x.fillText(n, a + 4, ty); } }
    const a = X(t); x.strokeStyle = INK; x.lineWidth = 1.5; x.beginPath(); x.moveTo(a, 0); x.lineTo(a, h); x.stroke(); x.textAlign = 'left'; const lab = (s, c, px) => { const tw = x.measureText(s).width; x.fillStyle = 'rgba(248,250,247,.85)'; x.fillRect(px - 3, 3, tw + 6, 15); x.fillStyle = c; x.fillText(s, px, 14.5); return px + tw + 16; }; lab(`Roof, full height ${rm.toFixed(2)} m`, RED, lab(`Ground, full height ${pk.toFixed(2)} g`, PEN, 7));
  }
}
void GROUND_TYPES; void RULE;
