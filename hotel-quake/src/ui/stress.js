// The stress test in the page: a fixed scene, measured from the first frame to the last. Results can be copied.
import { SCENE } from '../physics/stress-scene.js';
import { PRESET_BUILDINGS } from '../physics/building.js';
const mb = (b) => Math.round(b / 1048576);
export class Stress {
  constructor(app) { this.app = app; this.on = false; this.last = null; }
  /** What this is running on, as far as the browser tells. */
  device() { const g = this.app.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'), gpu = e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER); return { gpu, software: /swiftshader|llvmpipe|software/i.test(gpu), browser: (navigator.userAgent.match(/(Edg|Firefox|Chrome|Version)\/[\d.]+/) || [navigator.userAgent])[0], cores: navigator.hardwareConcurrency || 0, memoryGB: navigator.deviceMemory || 0, screen: `${innerWidth} x ${innerHeight} at ${this.app.renderer.getPixelRatio()}`, quality: this.app.quality === 'auto' ? `automatic, step ${this.app.paceOf?.step ?? 2} of 7` : this.app.quality }; }
  start() { const A = this.app; if (this.on) return; A.leaveReplay(); this.wait = true; this.done = 0; A.ui.tableOn = false; this.back = A.physicsMode; A.setPhysics('game'); A.send('speed', { value: 1 }); A.send('reset', { building: { ...PRESET_BUILDINGS[SCENE.building] }, scene: 'stress' }); }
  /** The new building stands: go. */
  begin() { this.wait = false; this.on = true; this.f = []; this.js = []; this.tris = 0; this.calls = 0; this.mem = 0; this.rates = []; this.prev = performance.now(); this.t0 = this.prev; this.app.setCamera('orbit'); this.app.send('scene', {}); }
  stop(note) { if (!this.on && !this.wait) return; this.on = this.wait = false; if (this.back) this.app.setPhysics(this.back); this.app.send('pause'); if (note) this.app.ui.toast(note); }
  /** Once per drawn frame. js: time the page itself needed, ms. */
  frame(t, js, rate) {
    if (!this.on) return; const n = performance.now(), d = n - this.prev, L = this.app.pipe.load; this.prev = n; this.f.push(d); this.js.push(js); if (L) { this.tris = Math.max(this.tris, L.triangles); this.calls = Math.max(this.calls, L.calls); this.trisSum = (this.trisSum || 0) + L.triangles; } if (performance.memory) this.mem = Math.max(this.mem, performance.memory.usedJSHeapSize);
    this.rates.push([t, n]); if (t >= SCENE.end || n - this.t0 > (this.limit || 420000)) this.finish(t);
  }
  finish(t) {
    this.on = false; const f = this.f.slice(1), s = f.slice().sort((a, b) => a - b), js = this.js.slice().sort((a, b) => a - b), sum = f.reduce((a, b) => a + b, 0), wall = (this.prev - this.t0) / 1000;
    let low = 1e9; for (let i = 0, j = 0, q = 0; i < f.length; i++) { q += f[i]; while (q > 1000 && j < i) { low = Math.min(low, ((i - j + 1) * 1000) / q); q -= f[j++]; } } if (low > 1e8) low = (f.length * 1000) / sum;      // fewest frames in any second
    let slow = 1e9; for (let i = 0, j = 0; i < this.rates.length; i++) { while (this.rates[i][1] - this.rates[j][1] > 2000) { slow = Math.min(slow, ((this.rates[i][0] - this.rates[j][0]) * 1000) / (this.rates[i][1] - this.rates[j][1])); j++; } }
    const L = this.app.renderer.info, R = this.last = { date: new Date().toISOString().slice(0, 10), averageFps: +((f.length * 1000) / sum).toFixed(1), lowestFps: +low.toFixed(1), longestFreeze: Math.round(s.at(-1)), frames95: +s[Math.floor(s.length * 0.95)].toFixed(1), pageWork: +js[Math.floor(js.length / 2)].toFixed(1), pageWorkMax: +js.at(-1).toFixed(1), physics: +(t / wall).toFixed(3), physicsLowest: slow > 1e8 ? +(t / wall).toFixed(3) : +slow.toFixed(3), simulated: +t.toFixed(1), triangles: this.tris, drawCalls: this.calls, geometries: L.memory.geometries, textures: L.memory.textures, memoryMB: mb(this.mem), mode: this.app.physicsMode, physicsCores: this.cores || 1, ...this.device() };
    this.app.send('pause'); if (this.back) this.app.setPhysics(this.back); this.app.ui.stressDone(R, this.text(R));
  }
  text(R) { return [`Hotel Paloma stress test, ${R.date}`, `Frames per second: ${R.averageFps} on average, ${R.lowestFps} at the lowest`, `Longest freeze: ${R.longestFreeze} ms (19 of 20 frames under ${R.frames95} ms)`, `Page work per frame: ${R.pageWork} ms, at most ${R.pageWorkMax} ms`, `Physics speed: ${R.physics}x real time, ${R.physicsLowest}x at the lowest (${R.mode} mode, ${R.physicsCores} core${R.physicsCores > 1 ? 's' : ''})`, `Most triangles: ${R.triangles.toLocaleString('en')}, most draw calls: ${R.drawCalls}`, `Page memory: ${R.memoryMB ? R.memoryMB + ' MB' : 'not told by this browser'}`, `Graphics: ${R.gpu}${R.software ? ' (drawn in software, not a graphics card)' : ''}`, `${R.browser}, ${R.cores} processor cores${R.memoryGB ? `, ${R.memoryGB} GB or more` : ''}, picture ${R.screen}, quality ${R.quality}`].join('\n'); }
}
