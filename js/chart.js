// How loud each pitch is straight ahead, for a small source set in the front of a hard ball and of a hard cube of the same
// width (20 cm), against the same source in open air. In dB, 76 steps from 100 Hz to 10 kHz.
// The ball is the exact series solution. The box is a boundary element calculation, checked against the ball to 0.1 dB.
const BALL = [0.03,0.04,0.05,0.06,0.07,0.08,0.1,0.12,0.15,0.18,0.22,0.26,0.32,0.38,0.46,0.56,0.67,0.79,0.94,1.11,1.29,1.5,1.72,1.96,2.2,2.44,2.68,2.9,3.1,3.27,3.4,3.5,3.56,3.6,3.64,3.71,3.82,4,4.21,4.42,4.58,4.66,4.67,4.67,4.72,4.88,5.06,5.17,5.15,5.14,5.24,5.4,5.43,5.39,5.48,5.59,5.56,5.6,5.7,5.66,5.73,5.75,5.76,5.81,5.81,5.84,5.87,5.86,5.9,5.91,5.9,5.92,5.94,5.95,5.96,5.97];
const BOX = [0.09,0.11,0.13,0.16,0.18,0.22,0.26,0.31,0.37,0.44,0.53,0.63,0.75,0.88,1.04,1.22,1.43,1.65,1.9,2.16,2.44,2.72,3.01,3.29,3.57,3.82,4.06,4.28,4.51,4.78,5.11,5.55,6.13,6.81,7.55,8.23,8.77,9.11,9.26,9.31,9.36,9.47,9.65,9.8,9.86,9.81,9.68,9.46,9.08,8.52,7.94,7.31,6.04,3.61,1.67,0.94,0.92,2.4,4.44,6.11,7.27,8.54,8.7,8.43,7.71,6.64,5.05,3.66,3.95,5.31,6.24,7.69,7.53,7.12,4.89,3.81];
const N = BALL.length, LO = 100, HI = 10000, hz = (i) => LO * (HI / LO) ** (i / (N - 1)), NS = 'http://www.w3.org/2000/svg';
const sign = (v) => (v < 0.05 ? '0' : '+' + v.toFixed(1)) + ' dB', round = (f) => (f < 1000 ? Math.round(f / 10) * 10 : Math.round(f / 100) * 100).toLocaleString('en-US');

export function build(el) {
  const NOTE = 'Calculated for a ball and a box 20 cm wide, each with one small driver in front.';
  el.innerHTML = '<p class="c-title">How evenly each one plays, low to high</p><svg role="img" aria-label="Line chart. The ball gets louder smoothly, by 6 decibels from low notes to high. The box swings up and down between 1 and 10 decibels."></svg><figcaption></figcaption><table class="sr"><caption>Loudness straight ahead</caption><thead><tr><th>Pitch</th><th>Ball</th><th>Box</th></tr></thead><tbody></tbody></table>';
  const svg = el.querySelector('svg'), cap = el.querySelector('figcaption'); cap.textContent = NOTE; let on = 'ball', G = null;
  el.querySelector('tbody').innerHTML = [0, 11, 26, 38, 49, 56, 62, 67, 75].map((i) => `<tr><th>${round(hz(i))} Hz</th><td>${sign(BALL[i])}</td><td>${sign(BOX[i])}</td></tr>`).join('');
  const add = (n, a, t) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (t) e.textContent = t; svg.append(e); return e; };
  const pick = (name, still) => {
    on = name; svg.querySelectorAll('[data-of]').forEach((e) => e.classList.toggle('on', e.dataset.of === name));
    const line = svg.querySelector(`path[data-of="${name}"]`); if (!line) return; svg.insertBefore(line, G.mark);           // the chosen line lies on top
    if (!still && !matchMedia('(prefers-reduced-motion: reduce)').matches) line.animate([{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { duration: 1100, easing: 'cubic-bezier(.3,0,.2,1)' });
  };
  const draw = () => {
    const W = Math.round(el.clientWidth) || 460, short = innerWidth / innerHeight < 0.9 || innerHeight < 600, H = short ? 118 : 156, l = 4, r = 4, t = 22, b = 26, X = (i) => l + (W - l - r) * i / (N - 1), Y = (v) => t + (H - t - b) * (1 - v / 10.4);
    svg.textContent = ''; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H); G = { X, Y, W, H };
    for (const v of [0, 5, 10]) { add('line', { class: 'grid', x1: l, x2: W - r, y1: Y(v), y2: Y(v) }); if (v) add('text', { x: l, y: Y(v) - 5 }, v === 5 ? '+5 dB' : '+10 dB'); }
    [[LO, 'start'], [1000, 'middle'], [HI, 'end']].forEach(([f, a]) => add('text', { x: X(Math.log(f / LO) / Math.log(HI / LO) * (N - 1)), y: H - 6, 'text-anchor': a }, f.toLocaleString('en-US') + ' Hz'));
    const path = (A) => A.map((v, i) => { if (!i) return `M${X(0).toFixed(1)} ${Y(v).toFixed(1)}`; const p = A[Math.max(0, i - 2)], q = A[i - 1], n = A[Math.min(N - 1, i + 1)], h = X(1) - X(0); return `C${(X(i - 1) + h / 3).toFixed(1)} ${Y(q + (v - p) / 6).toFixed(1)} ${(X(i) - h / 3).toFixed(1)} ${Y(v - (n - q) / 6).toFixed(1)} ${X(i).toFixed(1)} ${Y(v).toFixed(1)}`; }).join('');
    G.mark = add('g', { class: 'probe' }); for (const [k, A] of [['box', BOX], ['ball', BALL]]) svg.insertBefore(add('path', { class: 'line ' + k, 'data-of': k, pathLength: 1, d: path(A) }), G.mark);
    add('text', { class: 'name', 'data-of': 'box', x: X(43), y: Y(9.86) - 8, 'text-anchor': 'middle' }, 'Box'); add('text', { class: 'name', 'data-of': 'ball', x: X(46.5), y: Y(5.05) + 19, 'text-anchor': 'middle' }, 'Ball');
    G.hair = document.createElementNS(NS, 'line'); G.dots = [BALL, BOX].map((_, i) => { const c = document.createElementNS(NS, 'circle'); c.setAttribute('r', 5); c.setAttribute('class', i ? 'box' : 'ball'); return c; }); G.mark.append(G.hair, ...G.dots); G.mark.style.opacity = 0;
    pick(on, true);
  };
  const read = (e) => { const q = svg.getBoundingClientRect(), i = Math.min(N - 1, Math.max(0, Math.round((e.clientX - q.left - 4) / (q.width - 8) * (N - 1)))), x = G.X(i);
    for (const [k, v] of [['x1', x], ['x2', x], ['y1', G.Y(10.4)], ['y2', G.Y(0)]]) G.hair.setAttribute(k, v); [BALL, BOX].forEach((A, j) => { G.dots[j].setAttribute('cx', x); G.dots[j].setAttribute('cy', G.Y(A[i])); }); G.mark.style.opacity = 1; cap.textContent = `At ${round(hz(i))} Hz the ball is at ${sign(BALL[i])}, the box at ${sign(BOX[i])}.`; };
  svg.addEventListener('pointermove', read); svg.addEventListener('pointerdown', read); // A mouse takes the reading away with it; a finger leaves it standing until it taps somewhere else.
  const clear = () => { G.mark.style.opacity = 0; cap.textContent = NOTE; }; svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') clear(); }); document.addEventListener('pointerdown', (e) => { if (!svg.contains(e.target)) clear(); });
  draw(); return { pick, draw };
}
