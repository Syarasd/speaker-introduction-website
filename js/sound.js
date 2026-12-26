// The music, split into the speaker's three voices, with the shape of its loudness known in advance.
import { SCORE } from './score.js';
export const TRACKS = SCORE;
const RATE = 30;                                             // envelope samples per second

export class Sound {
  constructor() {
    this.i = 0; this.playing = false; this.at = 0; this.t0 = 0; this.vol = 0.7; this.repeat = false; this.on = true; this.buffers = {}; this.listeners = []; this.solo = 'all'; this.dim = 0; this.box = 0; this.kick = 0;
    this.env = TRACKS.map((t) => { const b = Uint8Array.from(atob(t.env), (c) => c.charCodeAt(0)); return b; });
  }
  get track() { return TRACKS[this.i]; }
  emit() { this.listeners.forEach((f) => f(this)); }
  time() { return this.playing ? this.ctx.currentTime - this.t0 - (this.lag || 0) : this.at; }
  // Loudness of one band (0 low, 1 mid, 2 high) `ago` seconds in the past, 0..1.
  level(band, ago = 0) {
    if (!this.fade) return 0; const e = this.env[this.i], n = e.length / 3, len = this.track.len; let t = this.time() - ago; if (t < 0) { if (t < -0.02 && !this.looped) return 0; t += len; }
    const x = (((t % len) + len) % len) * RATE, k = Math.floor(x), f = x - k, a = e[(k % n) * 3 + band], b = e[((k + 1) % n) * 3 + band];
    return (a + (b - a) * f) / 255 * this.fade;
  }
  tick(dt) { const goal = this.playing ? 1 : 0; this.fade = Math.abs(goal - (this.fade || 0)) < 0.002 ? goal : (this.fade || 0) + (goal - (this.fade || 0)) * Math.min(1, dt * (goal ? 9 : 4)); if (this.playing && !this.looped && this.time() > this.track.len) { this.looped = true; if (!this.repeat) this.next(1, true); } }

  graph() {
    const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });
    const G = (v = 1) => { const g = c.createGain(); g.gain.value = v; return g; }, F = (type, f, q = 0.7071) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    this.bus = G();
    // Linkwitz-Riley splits at 150 Hz and 2.8 kHz: two Butterworth sections each way, so the three parts add up flat.
    const chain = (...n) => { n.reduce((a, b) => (a.connect(b), b)); return n[n.length - 1]; };
    const low = G(), mid = G(), high = G(), sum = G();
    const rest = F('highpass', 150); chain(this.bus, F('lowpass', 150), F('lowpass', 150), F('allpass', 2800), low, sum);
    this.bus.connect(rest); const r2 = F('highpass', 150); rest.connect(r2);
    chain(r2, F('lowpass', 2800), F('lowpass', 2800), mid, sum); chain(r2, F('highpass', 2800), F('highpass', 2800), high, sum);
    this.bands = { low, mid, high };
    // "inside the cabinet": the highs close in, a little boxy ring
    this.lid = F('lowpass', 19000, 0.5); this.ring = F('peaking', 320, 1.1); this.ring.gain.value = 0;
    this.out = G(this.vol ** 1.6); this.gate = G(0);
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -4; lim.ratio.value = 12; lim.attack.value = 0.003; lim.release.value = 0.18; lim.knee.value = 4;
    chain(sum, this.lid, this.ring);
    // edge echoes: four late copies, as a box with corners would add
    this.dry = G(1); this.wet = G(0); this.ring.connect(this.dry).connect(this.out);
    for (const [ms, g] of [[0.29, -0.42], [0.41, -0.30], [0.62, 0.20], [1.05, -0.12]]) { const d = c.createDelay(0.01), a = G(g); d.delayTime.value = ms / 1000; this.ring.connect(d).connect(a).connect(this.wet); } this.wet.connect(this.out);
    chain(this.out, this.gate, lim, c.destination);
    this.rattleGain = G(0); this.cupNoise(); this.apply();
  }
  // A cup that will not sit still: tiny porcelain clicks, driven by the bass when one disc works alone.
  cupNoise() {
    const c = this.ctx, n = c.sampleRate * 2, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 46; k++) { const at = Math.floor(rnd() * (n - 4000)), f = 2300 + rnd() * 2600, g = 0.25 + rnd() * 0.75; for (let i = 0; i < 2600; i++) d[at + i] += g * Math.exp(-i / 240) * (Math.sin(i * f * 6.2832 / c.sampleRate) + 0.6 * Math.sin(i * f * 2.71 * 6.2832 / c.sampleRate)) * 0.3; }
    const src = c.createBufferSource(); src.buffer = b; src.loop = true; src.connect(this.rattleGain).connect(this.out); src.start();
  }
  async load(i) {
    if (this.buffers[i]) return this.buffers[i];
    return (this.buffers[i] = fetch(TRACKS[i].src).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((b) => this.ctx.decodeAudioData(b)).catch((e) => { delete this.buffers[i]; throw e; }));
  }
  async play(from) {
    if (!this.ctx) this.graph(); this.want = true; this.waiting = true; this.failed = false; this.emit(); const id = (this.job = (this.job || 0) + 1);
    if (this.ctx.state !== 'running') this.ctx.resume();
    let buf; try { buf = await this.load(this.i); } catch { this.waiting = false; this.want = false; this.failed = true; this.emit(); return; }
    if (id !== this.job || !this.want) return;
    this.stopSource(); const T = this.track, s = (this.src = this.ctx.createBufferSource()); s.buffer = buf; s.loop = true; s.loopStart = T.pre; s.loopEnd = T.pre + T.len; s.connect(this.bus);
    const at = (from ?? this.at) % T.len, when = this.ctx.currentTime + 0.03; s.start(when, T.pre + at); this.t0 = when - at; this.lag = Math.min(0.25, this.ctx.outputLatency || this.ctx.baseLatency || 0);
    this.looped = false; this.playing = true; this.waiting = false; this.gate.gain.cancelScheduledValues(0); this.gate.gain.setTargetAtTime(1, when, 0.03); this.emit();
    this.load((this.i + 1) % TRACKS.length).catch(() => {});
  }
  stopSource() { if (this.src) { try { this.src.stop(this.ctx.currentTime + 0.05); } catch {} this.src = null; } }
  pause() { this.want = false; if (!this.playing) { this.waiting = false; this.emit(); return; } this.at = Math.max(0, this.time()) % this.track.len; this.playing = false; this.gate.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03); const s = this.src; this.src = null; setTimeout(() => { try { s.stop(); } catch {} }, 180); this.emit(); }
  toggle() { this.want ? this.pause() : this.play(); }
  next(d = 1, auto = false) { const was = this.want; this.go((this.i + d + TRACKS.length) % TRACKS.length, was || auto); }
  go(i, play = true) { this.i = i; this.at = 0; this.stopSource(); this.playing = false; if (play) this.play(0); else this.emit(); }
  volume(v) { this.vol = Math.min(1, Math.max(0, v)); if (this.out) this.out.gain.setTargetAtTime(this.vol ** 1.6, this.ctx.currentTime, 0.03); this.emit(); }
  // What the chapters ask of the sound.
  set({ solo, dim, box, kick }) { let ch = false; if (solo !== undefined && solo !== this.solo) { this.solo = solo; ch = true; } for (const [k, v] of [['dim', dim], ['box', box], ['kick', kick]]) if (v !== undefined && v !== this[k] && (v === 0 || v === 1 || Math.abs(v - this[k]) > 0.012)) { this[k] = v; ch = true; } if (ch) this.apply(); }
  apply() {
    if (!this.ctx) return; const t = this.ctx.currentTime, k = (p, v, tc = 0.08) => p.setTargetAtTime(v, t, tc);
    for (const b of ['low', 'mid', 'high']) k(this.bands[b].gain, this.solo === 'all' || this.solo === b ? (this.solo === 'high' ? 1.7 : this.solo === 'low' ? 1.25 : 1) : 0.012);
    k(this.lid.frequency, 19000 * Math.pow(0.055, this.dim)); k(this.ring.gain, 5 * this.dim); k(this.wet.gain, this.box); k(this.dry.gain, 1 - 0.12 * this.box); k(this.rattleGain.gain, this.kick * 0.5, 0.02);
  }
}
