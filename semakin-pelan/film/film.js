// The film as one function of time: film.draw(seconds).
import { Press } from './engine.js';
import { Text, fonts, Stage } from './stage.js';
import { CUTS, END, FPS } from './script.js';
import * as A from './shots1.js';
import * as B from './shots2.js';
import * as D from './shots3.js';

const SHOTS = { ...A, ...B, ...D };
export class Film {
  constructor(canvas, w, h, o = {}) { this.w = w; this.h = h; this.press = new Press(canvas, w, h, o); this.gl = this.press.gl; this.text = new Text(w, h); this.made = new Map(); }
  async load() { await fonts(); this.none = new Stage(this, { water: false, sky: false }); return this; }
  shotAt(T) { let i = 0; while (i + 1 < CUTS.length && T >= CUTS[i + 1][1] - 1e-6) i++; return CUTS[i][0]; }
  shot(id) { if (!this.made.has(id)) { const m = SHOTS[id]; this.made.set(id, m ? m(this) : (T) => { this.none.weather({ vig: 0 }); this.none.look([0, 0, 1], [0, 0, 0]); this.text.paint(T, id, (x) => { x.fillStyle = '#555'; x.font = '40px monospace'; x.fillText(id, 60, 80); }); this.none.draw(T); }); } return this.made.get(id); }
  draw(T) { T = Math.max(0, Math.min(END, T)); this.press.fin.m.uniforms.uFrame.value = Math.round(T * FPS); this.painted = false; const d = this.shot(this.shotAt(T)), p = this.text.paint; let done = false; this.text.paint = (...a) => { done = true; return p.apply(this.text, a); }; const sd = Stage.prototype.draw, me = this; Stage.prototype.draw = function (t) { if (!done) p.call(me.text, T, '', null); return sd.call(this, t); }; try { d(T); } finally { delete this.text.paint; Stage.prototype.draw = sd; } }
}
