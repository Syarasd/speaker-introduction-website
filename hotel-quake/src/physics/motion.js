// Turns "what the ground is doing" into acceleration samples for the solver.
// Three sources, all consistent in acceleration, velocity and displacement:
//   record  a generated earthquake
//   table   live shake-table command (sine plus hand-driven target)
//   settle  the ground glides back to rest after "stop"
export class GroundMotion {
  constructor() { this.reset(); }
  reset() {
    this.t = 0; this.mode = 'rest'; this.record = null; this.recordT = 0;
    this.a = [0, 0, 0]; this.v = [0, 0, 0]; this.d = [0, 0, 0];
    this.phase = 0; this.ampNow = 0; this.freqNow = 1;
    this.table = { amp: 0, freq: 1, dir: 0, vertical: false, padX: 0, padZ: 0, wave: true };
    this.base = [0, 0, 0]; this.pad = [0, 0];
  }
  playRecord(rec) { this.record = rec; this.recordT = 0; this.mode = 'record'; this.base = this.d.slice(); this.v0 = this.v.slice(); }
  startTable() { this.mode = 'table'; this.phase = 0; this.ampNow = 0; this.pad = [this.d[0], this.d[2]]; }
  stop() { if (this.mode !== 'rest') this.mode = 'settle'; }
  get active() { return this.mode === 'record' || this.mode === 'table'; }
  /** Fills n samples (ax, ay, az in m/s2) at step dt into out. */
  fill(out, n, dt) {
    const a = this.a, v = this.v, d = this.d;
    for (let i = 0; i < n; i++) {
      let ax = 0, ay = 0, az = 0;
      if (this.mode === 'record') {
        const r = this.record, x = this.recordT / r.dt, k = Math.floor(x);
        if (k >= r.n - 1) this.mode = 'settle';
        else {
          const f = x - k, g = 1 - f;
          ax = r.ax[k] * g + r.ax[k + 1] * f; ay = r.ay[k] * g + r.ay[k + 1] * f; az = r.az[k] * g + r.az[k + 1] * f;
        }
        this.recordT += dt;
      }
      if (this.mode === 'table') {
        const s = this.table;
        this.ampNow += (s.amp - this.ampNow) * Math.min(1, dt / 0.25);       // knobs are smoothed, so no jerks
        this.freqNow += (s.freq - this.freqNow) * Math.min(1, dt / 0.15);
        this.phase += 2 * Math.PI * this.freqNow * dt;
        // The table cannot travel without limit: at low frequency the stroke caps the acceleration.
        const w = 2 * Math.PI * this.freqNow, amp = Math.min(this.ampNow * 9.81, 1.5 * w * w);
        const th = (s.dir * Math.PI) / 180, sn = amp * Math.sin(this.phase);
        ax = sn * Math.cos(th); az = sn * Math.sin(th); ay = s.vertical ? 0.5 * amp * Math.sin(this.phase * 1.0 + 1.1) : 0;
        // Sine displacement for this acceleration; the pad adds a target position on top of it.
        const wx = -ax / (w * w), wz = -az / (w * w), wy = -ay / (w * w);
        const cs = (amp * Math.cos(this.phase)) / w;
        const wvx = -cs * Math.cos(th), wvz = -cs * Math.sin(th), wvy = s.vertical ? (-0.5 * amp * Math.cos(this.phase + 1.1)) / w : 0;
        const wn = 5, lim = 1.5 * 9.81; // hand-driven actuator: 0.8 Hz, critically damped, 1.5 g at most
        const ease = Math.min(1, dt / 0.14); this.pad[0] += (s.padX - this.pad[0]) * ease; this.pad[1] += (s.padZ - this.pad[1]) * ease;
        const px = wn * wn * (this.pad[0] + wx - d[0]) + 2 * wn * (wvx - v[0]);
        const pz = wn * wn * (this.pad[1] + wz - d[2]) + 2 * wn * (wvz - v[2]);
        const py = wn * wn * (wy - d[1]) + 2 * wn * (wvy - v[1]);
        const m = Math.hypot(px, pz), c = m > lim ? lim / m : 1;
        ax += px * c; az += pz * c; ay += Math.max(-lim, Math.min(lim, py));
      } else if (this.mode === 'settle') {
        const wn = 2.2;
        ax = -wn * wn * d[0] - 2 * wn * v[0]; ay = -wn * wn * d[1] - 2 * wn * v[1]; az = -wn * wn * d[2] - 2 * wn * v[2];
        if (Math.abs(ax) + Math.abs(ay) + Math.abs(az) < 1e-4 && Math.hypot(...v) < 1e-4) { this.mode = 'rest'; v.fill(0); ax = ay = az = 0; }
      }
      out[i * 3] = ax; out[i * 3 + 1] = ay; out[i * 3 + 2] = az;
      v[0] += ax * dt; v[1] += ay * dt; v[2] += az * dt;
      d[0] += v[0] * dt; d[1] += v[1] * dt; d[2] += v[2] * dt;
      a[0] = ax; a[1] = ay; a[2] = az;
    }
    this.t += n * dt;
  }
}
