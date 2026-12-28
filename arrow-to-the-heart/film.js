/* ============================================================
   film.js : puts scenes, status bar and captions together
   ============================================================ */
const SCENES = [[0, 3, sTitle], [3, 7, sWalk], [7, 10, sInside], [10, 15, sHeart], [15, 21, sSqueeze], [21, 24, sShock], [24, 26, sCall], [26, 28, sDont], [28, 30, sHold], [30, 32, sDrive], [32, 35, sScan], [35, 36, sTheatre], [36, 43, sOperate], [43, 45, sWard], [45, 48, sClear]];
const STAGE = [[3, 'THE HIT'], [15, 'THE SQUEEZE'], [24, 'FIRST AID'], [30, 'RESCUE'], [35, 'SURGERY'], [43, 'RECOVERY']];

function statusBar(b, t) {
  rect(0, 0, W, 13, C.k); rect(0, 12, W, 1, C.d);
  const rate = b < 47.99 ? beatAt(t).rate : 72, warn = rate > 130 && Math.floor(t * 4) % 2 === 0; spr(HP[0], 4, 3 - (squeeze(t) > .4 ? 1 : 0)); text(rate, 14, 3, warn ? C.r4 : C.w);
  const p = curve(PRESSURE, b) + (b > 6 && b < 43 ? Math.round(Math.sin(t * 2)) : 0), s = Math.round(p) + '/' + Math.round(p * .667); text('BP', 46, 3, C.g); text(s, 66, 3, p < 80 ? C.r4 : C.w);
  const x0 = 134, w = 122, amp = clamp(curve(POWER, b) + .1, .25, 1); let last = null; for (let i = 0; i <= w; i++) { const y = Math.round(8 - ecg(t - (w - i) / 62) * 7 * amp); line(x0 + i, last ?? y, x0 + i, y, i > w - 3 ? C.w : C.e2); last = y; }
  const h = Math.round(curve(HEALTH, b) * 2) / 2; for (let i = 0; i < 5; i++) { const v = h - i; if (h <= 1 && i === 0 && Math.floor(t * 5) % 2) { spr(HP[2], 268, 3); continue; } spr(HP[v >= 1 ? 0 : v >= .5 ? 1 : 2], 268 + i * 10, 3); }
}
function captionBox(b, t) {
  rect(0, 149, W, 31, C.k); box(3, 151, 314, 27, C.w); box(4, 152, 312, 25, C.K);
  const c = CAPTIONS.find(c => b >= c[0] && b < c[1]); if (!c) return; const n = Math.floor((t - c[0] * BAR) * 62), a = c[2], z = c[3];
  text(a.slice(0, n), 12, 155, C.w); text(z.slice(0, Math.max(0, n - a.length)), 12, 166, C.w);
}
let calm = false;                                                      // set for viewers who ask for less motion: no flash, no shake
/* draw the film at t seconds into out (a Uint32Array of 320 x 180) */
function drawFilm(t, out) {
  t = clamp(t, 0, LENGTH - 1e-4); const b = t / BAR; fade = 0; flash = 0; shakeX = 0; shakeY = 0; noclip();
  const [a, z, fn] = SCENES.find(s => b >= s[0] && b < s[1]); fn(b, t); noclip();
  if (b >= 3) { statusBar(b, t); captionBox(b, t); }
  if (b > 2.86 && b < 3) fade = Math.ceil(seg(b, 2.86, 3) * 4); if (b >= 3 && b < 3.1) fade = Math.floor(4 - seg(b, 3, 3.1) * 4);
  if ([30, 32, 35, 43, 45].some(x => b >= x && b < x + .06)) fade = 2;
  if (b >= 24 && b < 24.1) fade = Math.floor(4 - seg(b, 24, 24.1) * 4);
  if (calm) { flash = 0; shakeX = 0; shakeY = 0; }
  toRGBA(out);
}
