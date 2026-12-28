// Sound, synthesized live. Rumble follows ground velocity, creaking follows drift, and single sounds are
// triggered by solver events, delayed and softened with distance from the camera.
const VOICES = 44;
export class Sound {
  constructor() { this.on = true; this.ctx = null; this.last = {}; this.creakAt = 0; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = (this.ctx = new C());
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 7; comp.attack.value = 0.004; comp.release.value = 0.25; this.out = c.createGain(); this.out.gain.value = this.on ? 0.85 : 0; this.ear = c.createBiquadFilter(); this.ear.type = 'lowpass'; this.ear.frequency.value = 19000; this.out.connect(this.ear); this.ear.connect(comp); comp.connect(c.destination);
    const n = c.sampleRate * 4, white = c.createBuffer(1, n, c.sampleRate), brown = c.createBuffer(1, n, c.sampleRate), w = white.getChannelData(0), b = brown.getChannelData(0); let s = 0; for (let i = 0; i < n; i++) { w[i] = Math.random() * 2 - 1; s = (s + 0.02 * w[i]) / 1.02; b[i] = s * 3.4; } const f = 4000; for (let i = 0; i < f; i++) b[i] = b[i] * (i / f) + b[n - f + i] * (1 - i / f);
    this.white = white; this.brown = brown;
    const loop = (buf, type, freq, q) => { const src = c.createBufferSource(); src.buffer = buf; src.loop = true; src.loopEnd = (n - f) / c.sampleRate; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = freq; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; src.connect(fl); fl.connect(g); g.connect(this.out); src.start(); return { g, fl }; };
    this.rumble = loop(brown, 'lowpass', 70, 0.7); this.rattle = loop(white, 'bandpass', 1900, 1.4); this.roar = loop(brown, 'lowpass', 420, 0.4);
  }
  /** A blast d metres away: the sound comes when it has travelled here, and one close by leaves the ears muffled for a while. */
  boom(d, reach) {
    if (!this.ctx || !this.on || this.busy > 7) return; this.busy = (this.busy || 0) + 1; setTimeout(() => { this.busy--; }, 900); const t = this.ctx.currentTime + d / 343, g = Math.min(1.7, (6 + 14 * reach) / (6 + d)); this.burst(this.white, 0.16, 'lowpass', 5200, 0.6, 1.5 * g, t, 500); this.burst(this.brown, 1.5, 'lowpass', 900, 0.5, 2.1 * g, t, 60); this.tone(85, 24, 0.9, 1.1 * g, t); this.burst(this.brown, 2.8, 'lowpass', 260, 0.4, 0.7 * g, t + 0.25, 50);
    if (d < 16) { const f = this.ear.frequency, now = Math.max(t, this.ctx.currentTime); f.cancelScheduledValues(now); f.setValueAtTime(19000, now); f.exponentialRampToValueAtTime(330 + d * 60, now + 0.05); f.setValueAtTime(330 + d * 60, now + 0.7); f.exponentialRampToValueAtTime(19000, now + 3.4 - d * 0.1); this.tone(3900, 3850, 2.2, 0.035 * (1 - d / 16), now + 0.05); }
  }
  launch(k) { if (!this.ctx || !this.on) return; const t = this.ctx.currentTime; this.burst(this.white, 0.35, 'bandpass', 900 * k, 0.7, 0.8, t, 260); this.burst(this.brown, 0.7, 'lowpass', 600, 0.5, 0.9, t, 90); }
  click() { if (!this.ctx || !this.on) return; const t = this.ctx.currentTime; this.burst(this.white, 0.03, 'bandpass', 2400, 3, 0.35, t); this.burst(this.white, 0.02, 'bandpass', 1500, 3, 0.2, t + 0.06); }
  step(k) { if (!this.ctx || !this.on) return; const t = this.ctx.currentTime; this.burst(this.brown, 0.09, 'lowpass', 480 + Math.random() * 200, 0.7, 0.32 * k, t, 120); }
  setOn(v) { this.on = v; if (this.ctx) this.out.gain.setTargetAtTime(v ? 0.85 : 0, this.ctx.currentTime, 0.05); }
  /** Continuous layers: ground speed (m/s), storey drift rate (1/s), kinetic energy of falling parts (J), closeness 0-1. */
  update(groundSpeed, driftRate, drift, falling, near) {
    if (!this.ctx || !this.on) return; const t = this.ctx.currentTime, k = (g, v) => g.gain.setTargetAtTime(v, t, 0.06);
    k(this.rumble.g, Math.min(1.5, 2.6 * Math.pow(groundSpeed, 0.6))); this.rumble.fl.frequency.setTargetAtTime(48 + 60 * Math.min(1, groundSpeed), t, 0.1);
    k(this.rattle.g, Math.min(0.09, 0.03 * Math.pow(groundSpeed * 3, 1.2) * (0.35 + near))); k(this.roar.g, Math.min(1.5, Math.pow(falling / 1.2e9, 0.55) * 1.5));
    const act = driftRate * 26; if (drift > 0.0006 && t > this.creakAt && Math.random() < act) { this.creakAt = t + 0.07 + Math.random() * 0.25; this.creak(Math.min(0.5, act * 0.5) * (0.3 + near), drift); }
  }
  /** At most so many sounds at the same time: what is quietest is not missed among them. */
  voice(n, gain) { if ((this.voices ||= 0) >= (gain > 0.6 ? VOICES : VOICES * 0.7) || !(gain > 0)) return false; this.voices++; n.onended = () => { this.voices--; n.disconnect(); }; return true; }
  burst(buf, dur, type, freq, q, gain, when, f2) { const c = this.ctx, s = c.createBufferSource(); if (!this.voice(s, gain)) return; s.buffer = buf; const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, when); if (f2) f.frequency.exponentialRampToValueAtTime(f2, when + dur); f.Q.value = q; const g = c.createGain(); g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gain, when + 0.003); g.gain.exponentialRampToValueAtTime(0.0008, when + dur); s.connect(f); f.connect(g); g.connect(this.out); s.start(when, Math.random() * 3, dur + 0.05); }
  tone(f0, f1, dur, gain, when, type = 'sine') { const c = this.ctx, o = c.createOscillator(); if (!this.voice(o, gain * 3)) return; o.type = type; o.frequency.setValueAtTime(f0, when); o.frequency.exponentialRampToValueAtTime(Math.max(18, f1), when + dur); const g = c.createGain(); g.gain.setValueAtTime(0.0001, when); g.gain.linearRampToValueAtTime(gain, when + 0.004); g.gain.exponentialRampToValueAtTime(0.0006, when + dur); o.connect(g); g.connect(this.out); o.start(when); o.stop(when + dur + 0.02); }
  creak(gain, drift) { const c = this.ctx, t = c.currentTime, base = 90 + Math.random() * 260, n = 5 + Math.random() * 12 | 0; let at = t; for (let i = 0; i < n; i++) { this.burst(this.white, 0.03, 'bandpass', base * (6 + Math.random()), 14, gain * 0.55 * (1 - i / n), at); at += 0.012 + Math.random() * 0.028 * (1 + drift * 20); } this.tone(base, base * (0.8 + Math.random() * 0.5), 0.12 + Math.random() * 0.2, gain * 0.05, t, 'sawtooth'); }
  event(e, camera, near) {
    if (!this.ctx || !this.on) return; if (!(near >= 0)) near = 0; const d = Math.hypot(e.x - camera.x, e.y - camera.y, e.z - camera.z), now = this.ctx.currentTime, gate = { crush: 0.05, impact: 0.05, hit: 0.03, glass: 0.05, shear: 0.03, crack: 0.05, partition: 0.05, thud: 0.04 }[e.k] ?? 0.05; if (now - (this.last[e.k] || 0) < gate) return; this.last[e.k] = now;
    const t = now + Math.min(0.35, d / 343), g = Math.min(1, 14 / (8 + d)) , E = Math.min(2.2, Math.pow(Math.max(0, e.e || 1) / 1e5, 0.3)), r = Math.random();
    switch (e.k) {
      case 'shear': this.burst(this.white, 0.09, 'bandpass', 900 + r * 900, 0.8, 0.95 * g, t); this.burst(this.white, 0.3, 'lowpass', 500, 0.7, 0.9 * g, t); this.tone(120, 45, 0.25, 0.6 * g, t); break;
      case 'crack': case 'rebar': this.burst(this.white, 0.06, 'bandpass', 1400 + r * 1600, 1, 0.4 * g, t); break;
      case 'partition': this.burst(this.white, 0.12, 'bandpass', 700 + r * 700, 1, 0.32 * g * (0.5 + near), t); break;
      case 'wallout': this.burst(this.white, 0.5, 'lowpass', 1400, 0.6, 0.4 * g, t, 300); break;
      case 'glasscrack': this.burst(this.white, 0.05, 'highpass', 4200, 1, 0.22 * g, t); this.tone(3200 + r * 2000, 2800, 0.08, 0.05 * g, t); break;
      case 'glass': this.burst(this.white, 0.22, 'highpass', 3000, 0.8, 0.5 * g, t); for (let i = 0; i < 9; i++) { const f = 2300 + Math.random() * 5200; this.tone(f, f * 0.97, 0.05 + Math.random() * 0.2, 0.06 * g, t + 0.02 + Math.random() * 0.5); } this.burst(this.white, 0.35, 'highpass', 4800, 0.7, 0.3 * g, t + Math.min(3, Math.sqrt((2 * Math.max(0, e.y)) / 9.81))); break;
      case 'impact': case 'crush': case 'slab': this.tone(70 + r * 30, 26, 0.5 + 0.3 * E, 0.75 * g * E, t); this.burst(this.brown, 0.9, 'lowpass', 700, 0.5, 1.3 * g * E, t, 90); this.burst(this.white, 0.25, 'bandpass', 420 + r * 300, 0.6, 0.45 * g * E, t); break;
      case 'hit': case 'snap': case 'fixture': case 'beam': case 'facade': this.burst(this.white, 0.12, 'bandpass', 300 + r * 900, 0.8, 0.5 * g * E, t); this.tone(130 + r * 60, 50, 0.16, 0.4 * g * E, t); break;
      case 'thud': if (near > 0.5) { this.burst(this.white, 0.08, 'lowpass', 900, 0.7, 0.35, now); this.tone(160 + r * 80, 70, 0.12, 0.3, now); } break;
    }
  }
}
