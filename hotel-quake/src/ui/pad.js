// The controller. A browser reports any device that calls itself a game controller, also ones that rest with an axis at its
// end, and those would turn the view and shove the hotel for ever. So: only controllers whose layout is known count, a stick
// counts from the moment it has been seen at rest, the place where it rests is its zero, and nothing happens before the
// controller has been touched.
const DEAD = 0.14, REST = 0.35, LOOKS = 8;
export class Pad {
  constructor() { this.known = new Map(); this.off = false; this.on = null; this.stamp = 0; }
  /** The controller in use as { axes: [left x, left y, right x, right y], buttons: [0 to 1] }, or null. Read once per picture. */
  read() {
    let list = []; try { list = [...(navigator.getGamepads?.() || [])]; } catch { /* the page this one is shown in does not allow controllers */ }
    const here = new Set(); for (const g of list) {
      if (!g || !g.connected || g.mapping !== 'standard' || g.axes.length < 4) continue; const id = `${g.index} ${g.id}`; here.add(id); let k = this.known.get(id); if (!k) this.known.set(id, (k = { rest: [0, 0, 0, 0], n: [0, 0, 0, 0], last: -1, out: null }));
      const axes = [0, 1, 2, 3].map((i) => { const v = g.axes[i]; if (!Number.isFinite(v)) return 0; if (k.n[i] < LOOKS) { if (Math.abs(v) < REST) { k.rest[i] += (v - k.rest[i]) / ++k.n[i]; } return 0; } const d = v - k.rest[i], l = Math.abs(d); return l < DEAD ? 0 : Math.sign(d) * Math.min(1, (l - DEAD) / (1 - DEAD - Math.abs(k.rest[i]))); }), buttons = g.buttons.map((b) => Math.max(b.value || 0, b.pressed ? 1 : 0));
      k.out = { axes, buttons }; if (axes.some((v) => v) || buttons.some((v) => v > 0.4)) k.last = ++this.stamp;
    }
    for (const id of this.known.keys()) if (!here.has(id)) this.known.delete(id);
    // the one that was touched last
    let best = null; for (const k of this.known.values()) if (k.last > 0 && (!best || k.last > best.last)) best = k; this.on = best; return best && !this.off ? best.out : null;
  }
}
