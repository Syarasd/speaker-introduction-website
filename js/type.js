// Headlines that feel the sound: each letter swells when the wavefront from the speaker reaches it.
export class Swell {
  constructor(el, { rest = 300, gain = 520, band = 1, speed = 1050 } = {}) {
    this.el = el; Object.assign(this, { rest, gain, band, speed }); this.letters = []; this.live = false; this.flatTimer = 0;
    const text = [...el.childNodes].map((n) => (n.nodeName === 'BR' ? ' ' : n.textContent)).join(''); if (!el.closest('[aria-hidden="true"]')) el.setAttribute('aria-label', text);
    const make = (node) => { const words = node.textContent.split(/(\s+)/), out = document.createDocumentFragment(); for (const w of words) { if (!w) continue; if (/^\s+$/.test(w)) { out.append(' '); continue; } const s = document.createElement('span'); s.className = 'w'; s.setAttribute('aria-hidden', 'true'); for (const ch of w) { const l = document.createElement('span'); l.className = 'l'; l.textContent = ch; s.append(l); this.letters.push({ l, d: 0, w: rest }); } out.append(s); } node.replaceWith(out); };
    for (const n of [...el.childNodes]) if (n.nodeType === 3) make(n);
  }
  // Letter boxes keep the width they have at rest, so nothing around them moves.
  measure() {
    const L = this.letters; for (const o of L) { o.l.style.width = ''; o.l.style.fontWeight = this.rest; }
    const r = L.map((o) => o.l.getBoundingClientRect()), box = this.el.getBoundingClientRect(), fs = parseFloat(getComputedStyle(this.el).fontSize) || 60;
    L.forEach((o, i) => { o.x = r[i].left + r[i].width / 2 - box.left; o.y = r[i].top + r[i].height / 2 - box.top; o.width = r[i].width / fs; o.w = this.rest; });
    L.forEach((o) => { o.l.style.width = o.width.toFixed(4) + 'em'; });
  }
  update(sx, sy, level) {
    const b = this.el.getBoundingClientRect();
    for (const o of this.letters) {
      const d = Math.hypot(b.left + o.x - sx, b.top + o.y - sy) / this.speed, e = level(this.band, d) * Math.exp(-d * 0.55);
      const w = Math.round((this.rest + this.gain * e) / 6) * 6; if (w !== o.w) { o.w = w; o.l.style.fontWeight = w; }
    }
    this.live = true;
  }
  rested() { if (!this.live) return; this.live = false; for (const o of this.letters) if (o.w !== this.rest) { o.w = this.rest; o.l.style.fontWeight = this.rest; } }
}
