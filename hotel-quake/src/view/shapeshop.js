import { budget } from './budget.js';
import source from 'shape-source';
/** Takes orders for broken surfaces and hands them back when they are ready, the newest order of each customer first. */
class Shop {
  constructor() { this.n = 0; this.open = new Map(); this.line = []; this.ready = []; this.busy = 0; }
  start() { this.w = new Worker(URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))); this.w.onmessage = ({ data }) => { this.busy--; this.ready.push([this.open.get(data.id), data.d]); this.open.delete(data.id); this.next(); }; }
  ask(job, done) { if (!this.w) this.start(); this.line.push([job, done]); if (this.line.length > 60) this.line.splice(0, this.line.length - 60); this.next(); }
  next() { while (this.busy < 2 && this.line.length) { const [job, done] = this.line.pop(), id = ++this.n; this.open.set(id, done); this.busy++; this.w.postMessage({ id, job }); } }
  /** Once per picture: puts on what has come back, for at most so many milliseconds. */
  deliver(ms) { const t0 = performance.now(); while (this.ready.length && performance.now() - t0 < ms && (ms > 1e6 || !budget.over())) { const [done, d] = this.ready.shift(); done?.(d); } }
  get idle() { return !this.busy && !this.line.length && !this.ready.length; }
}
export const shop = new Shop();
