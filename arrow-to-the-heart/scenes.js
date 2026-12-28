/* ============================================================
   scenes.js : the film. Each scene draws itself from the time
   alone, so any second can be shown at any moment. b counts bars.
   Picture lives between the status bar (y 13) and captions (y 149).
   ============================================================ */
const TOP = 13, BOT = 149;
const step = (t, fps = 12) => Math.floor(t * fps) / fps;
const pulseBox = (b, from, to, n = 4) => Math.floor((b - from) / (to - from) * n);

/* ---------- shared scenery ---------- */
function cloud(x, y, s = 1) { group(() => { for (const [a, b, r] of [[0, 0, 7], [9, -4, 9], [20, -2, 8], [29, 1, 6]]) disc(x + a * s, y + b * s, r * s, C.w); rect(x - 4 * s, y + 2 * s, 38 * s, 5 * s, C.w); }); dith(x - 6 * s, y + 3 * s, 42 * s, 5 * s, C.b3, (i, j) => fb[j * W + i] === C.w ? .5 : 0); }
function meadow(cam, dusk) {
  sky(TOP, 118, dusk ? [C.p, C.P, C.r4, C.y3] : [C.b2, C.b2, C.b3, C.b3, C.w]);
  if (!dusk) { disc(262, 34, 11, C.y3); disc(262, 34, 8, C.w); }
  for (const [x, y, s] of [[40, 40, 1], [190, 30, .8], [330, 48, 1.2], [470, 34, .9]]) cloud(((x - cam * .12) % 520 + 560) % 520 - 60, y, s);
  for (let x = 0; x < W; x++) {                                       // hills, two layers
    const a = x + cam * .25, h1 = 84 - 12 * Math.sin(a * .021) - 6 * Math.sin(a * .047 + 2); rect(x, h1, 1, 124 - h1, dusk ? C.v : C.t1);
    if (bay(x, 0) > .5) rect(x, h1 + 1, 1, 3, dusk ? C.p : C.t2);
    const c = x + cam * .5, h2 = 101 - 7 * Math.sin(c * .034 + 1) - 4 * Math.sin(c * .09); rect(x, h2, 1, 124 - h2, dusk ? C.D : C.e1); rect(x, h2, 1, 2, dusk ? C.v : C.e2);
  }
  for (let i = 0; i < 9; i++) {                                       // trees
    const x = ((i * 83 + hash(i, 9) * 30 - cam * .7) % 520 + 560) % 520 - 60, y = 119, s = 11 + hash(i) * 6;
    rect(x - 2, y - 16, 4, 16, C.m0); group(() => { disc(x, y - 24, s, dusk ? C.D : C.e0); disc(x - 2, y - 27, s - 3, dusk ? C.d : C.e1); if (!dusk) for (let k = 0; k < 7; k++) rect(x - 6 + hash(i, k) * 9, y - 34 + hash(k, i) * 13, 2, 1, C.e2); }, C.k);
  }
  const g = 122; rect(0, g, W, BOT - g + 3, dusk ? C.e0 : C.e2); rect(0, g, W, 2, dusk ? C.e1 : C.e3);
  for (let x = -16; x < W + 16; x += 16) { const o = x - ((cam % 16) + 16) % 16, n = Math.floor((x + cam) / 16); rect(o, g + 9, 16, 30, n % 2 ? C.m1 : C.m2); for (let k = 0; k < 4; k++) rect(o + k * 4, g + 7 + (hash(n, k) * 3 | 0), 4, 4, dusk ? C.e0 : C.e1); for (let k = 0; k < 3; k++) rect(o + hash(n, k + 5) * 13, g + 14 + hash(n, k + 9) * 12, 3, 2, n % 2 ? C.m0 : C.m1); if (hash(n, 1) > .55 && !dusk) { rect(o + 6, g - 4, 1, 4, C.e1); rect(o + 5, g - 6, 3, 3, hash(n, 2) > .5 ? C.w : C.r3); px(o + 6, g - 5, C.y3); } }
}
function butt(x, y) {                                                  // straw target on legs
  line(x - 12, y, x - 5, y - 34, C.m0); line(x + 12, y, x + 5, y - 34, C.m0); line(x - 11, y, x - 4, y - 34, C.m1); line(x + 11, y, x + 4, y - 34, C.m1);
  disc(x, y - 30, 17, C.k); for (const [r, c] of [[16, C.w], [12.5, C.k], [9.5, C.b2], [6.5, C.r3], [3, C.y3]]) disc(x, y - 30, r, c);
}
function pulseRings(t, x, y, cols, gap = 22) {                         // rings thrown off by each beat
  cls(cols[0]); const bt = beatAt(t), s = t - bt.t;
  remap(0, TOP, W, BOT - TOP, (v, i, j) => { const d = Math.hypot(i - x, (j - y) * 1.05), n = Math.floor(d / gap), k = clamp(1 - Math.abs(d - s * 300) / 26) + (n % 2 ? .28 : 0); return k > bay(i, j) * .9 + .1 ? cols[k > .75 && bay(i, j) < .5 ? 2 : 1] : v; });
}
function tag(s, x, y, o = {}) { const w = s.length * 8 + 7; box(x - 1, y - 1, w + 2, 13, C.k); box(x, y, w, 11, o.bg || C.w); text(s, x + 4, y + 2, o.c || C.k); }
function check(x, y, c = C.e2) { group(() => { line(x, y + 3, x + 3, y + 6, c); line(x, y + 4, x + 3, y + 7, c); line(x + 3, y + 6, x + 8, y, c); line(x + 3, y + 7, x + 8, y + 1, c); }, C.k); }
function drops(t0, t, x, y, n, dir, seed = 0) {                        // a few square drops thrown out
  const s = t - t0; if (s < 0 || s > .9) return;
  for (let i = 0; i < n; i++) { const a = dir + (hash(i, seed) - .5) * 1.5, v = 40 + hash(i, seed + 7) * 85, X = x + Math.cos(a) * v * s, Y = y + Math.sin(a) * v * s + 150 * s * s, z = hash(i, 5) > .6 ? 3 : 2; rect(X, Y, z, z, i % 3 ? C.r2 : C.r3); }
}

/* ---------- 0 title ---------- */
function sTitle(b, t) {
  sky(0, H, [C.K, C.n, C.n, C.v, C.p]); const hit = b >= 2;
  for (let i = 0; i < 46; i++) { const x = hash(i, 1) * W, y = hash(i, 2) * 120, on = hash(i, Math.floor(t * 3 + i)) > .25; if (on) { px(x, y, i % 5 ? C.l : C.y3); if (i % 9 === 0) { px(x - 1, y, C.P); px(x + 1, y, C.P); px(x, y - 1, C.P); px(x, y + 1, C.P); } } }
  const c = Math.round((hit && b < 2.45 ? .9 : squeeze(t)) * 3) / 3, X = 160, Y = 103;
  if (hit) { const k = seg(b, 2, 2.35); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, r0 = 40 + k * 90, r1 = r0 + 26 * (1 - k); if (k < 1) poly([[X + Math.cos(a) * r0, Y + Math.sin(a) * r0], [X + Math.cos(a + .06) * r1, Y + Math.sin(a + .06) * r1], [X + Math.cos(a - .06) * r1, Y + Math.sin(a - .06) * r1]], i % 2 ? C.y3 : C.w); } }
  const s = iconHeart(38, c, hit && b < 2.12 ? [C.w, C.w, C.w, C.w, C.w, C.w] : RED); spr(s, X - s.w / 2, Y - s.h / 2 + 2);
  // the arrow
  if (b > 1.6) {
    const k = seg(b, 1.62, 2), w = hit ? Math.sin((t - 2 * BAR) * 60) * 5 * Math.exp(-(t - 2 * BAR) * 5) : 0, tx = lerp(-170, 0, ei(k)), A = [52 + tx, 88 + w + tx * .1], B = [168 + tx, 104 + tx * .1];
    arrow(A[0], A[1], B[0], B[1], { cut: hit ? 14 : 0 });
    if (hit) { ell(155, 102, 3, 4, C.r0); drops(2 * BAR, t, 152, 102, 14, Math.PI * 1.1, 3); }
  }
  const dy = hit ? Math.round(Math.sin((b - 2) * 40) * 3 * Math.exp(-(b - 2) * 6)) : 0, drop = b < .3 ? -40 * (1 - eb(seg(b, 0, .3))) : 0;
  big('ARROW', 160, 12 + drop + dy, { times: 2, al: 'c', ramp: [C.w, C.y3, C.y2, C.o], out: C.k, sh: C.r1, sd: 3 });
  big('TO THE HEART', 160, 47 + drop + dy, { al: 'c', ramp: [C.w, C.w, C.l], out: C.k, sh: C.r1 });
  const sel = b > 2.75; if (sel ? Math.floor(t * 14) % 2 : Math.floor(t * 2.4) % 2 === 0) text(sel ? '\x3e START \x3c' : 'PRESS START', 160, 152, sel ? C.y3 : C.w, { al: 'c', out: C.k });
  text('WHAT HAPPENS, AND HOW IT IS TREATED', 160, 167, C.r5, { al: 'c' });
  if (hit) { shakeX = Math.sin(t * 90) * 4 * Math.exp(-(b - 2) * 9); shakeY = Math.cos(t * 77) * 3 * Math.exp(-(b - 2) * 9); if (b < 2.05) flash = 1; }
}

/* ---------- 1 the hit ---------- */
function sWalk(b, t) {
  const stop = 5, w = seg(b, 3, stop), cam = lerp(0, 170, w), wx = lerp(30, 372, w), X = wx - cam, G = 124, hitT = 6 * BAR;
  const chestX = X - 5, chestY = G - 27, slow = b >= 5.3 && b < 6;
  if (b >= 6 && b < 6.32) {                                           // the hit, in two colours
    cls(C.y2); const cxh = chestX, cyh = chestY;
    const star = (n, r0, r1, sd, c) => { const P = []; for (let i = 0; i < n * 2; i++) { const a = i / n * Math.PI + sd, r = (i % 2 ? r0 : r1) * (.8 + hash(i, sd * 9 | 0) * .4); P.push([cxh + Math.cos(a) * r, cyh + Math.sin(a) * r * .8]); } poly(P, c); };
    const f = b < 6.16 ? 1 : 2; star(11, 62, 128, f, C.r1); star(10, 48, 100, f + 1, C.w);
    const save = fb.slice(); person(X + 4, G, { pose: 'hit', fx: true }); arrow(chestX - 56, chestY - 6, chestX + 9, chestY, { cut: 5 }); rect(0, G, W, 40, C.k);
    remap(0, 0, W, H, (v, i, j) => v !== save[j * W + i] || j >= G ? C.k : v);
    if (b < 6.05) flash = 4; shakeX = Math.sin(t * 100) * 5 * (1 - seg(b, 6, 6.32)); shakeY = Math.cos(t * 83) * 4 * (1 - seg(b, 6, 6.32)); return;
  }
  meadow(cam);
  rect(56 - cam + 40, G - 30, 3, 32, C.m0); box(58 - cam, G - 42, 78, 15, C.k); box(59 - cam, G - 41, 76, 13, C.m2); rect(61 - cam, G - 40, 72, 1, C.s3); text('ARCHERY', 69 - cam, G - 38, C.k);
  butt(228 - cam, G + 2); arrow(192 - cam, G - 38, 226 - cam, G - 30, { cut: 6 });
  const hit = b >= 6, fall = seg(b, 6.32, 6.7);
  if (slow) { remap(0, TOP, W, BOT - TOP, (v, i, j) => DUSKMAP[v]); }
  if (!hit) {
    const turned = b >= 5.22; person(X, G, { pose: b < stop ? 'walk' : 'stand', p: step(t - 3 * BAR, 14) * 9, fx: turned, face: b > 5.6 ? 'samOw' : undefined });
    if (b >= 5 && b < 5.4) { const y = G - 68 - 4 * Math.sin(seg(b, 5, 5.12) * Math.PI); group(() => { rect(X - 2, y, 5, 9, C.y3); rect(X - 2, y + 11, 5, 4, C.y3); }, C.k); }
    if (slow) {
      const k = seg(b, 5.36, 6), kk = k < .8 ? k * .92 : lerp(.736, 1, ei((k - .8) / .2)), tipX = lerp(-20, chestX, kk), tipY = lerp(chestY - 22, chestY, kk);
      for (let i = 0; i < 9; i++) { const y = tipY - 24 + i * 6 + hash(i, 2) * 4, l = 20 + hash(i, Math.floor(t * 20)) * 50, x = tipX - 60 - hash(i, 4) * 130; rect(x, y, l, 1, i % 2 ? C.w : C.b3); }
      arrow(tipX - 64, tipY - 5 - (1 - kk) * 4, tipX, tipY);
    }
  } else {
    person(X + 4 + eo(fall) * 6, G, { pose: 'hit', fx: true, face: 'samOw' }); const ax = chestX + 2 + eo(fall) * 6 + 5; arrow(ax - 62, chestY - 6, ax, chestY, { cut: 7 }); drops(6.32 * BAR, t, ax - 4, chestY, 7, Math.PI * 1.15, 5);
    const r = lerp(190, 0, es(seg(b, 6.5, 6.92))); if (r < 189) iris(ax - 4, chestY, r);
  }
}
const DUSKMAP = (() => { const m = []; const to = { b2: 'b0', b3: 'b1', w: 'b2', l: 'b1', e2: 't0', e3: 't1', e1: 'n', e0: 'K', t1: 'n', t2: 'b0', m2: 'v', m1: 'K', m0: 'k', y3: 'b3', y2: 'b2', s3: 'p', r3: 'p', r2: 'v' }; for (let i = 0; i < 64; i++) m[i] = i; for (const k in to) m[C[k]] = C[to[k]]; return m; })();

/* ---------- 2 the way in ---------- */
const LAYERS = [['SKIN', 96], ['MUSCLE', 168], ['RIBS', 262], ['SAC', 372], ['HEART', 402]];
const TIPX = [[7, 0], [7.25, 96], [7.5, 128], [7.75, 168], [8, 206], [8.25, 262], [8.5, 318], [8.75, 372], [9, 392], [9.25, 402], [9.45, 446], [10, 450]];
function sInside(b, t) {
  const tip = curve(TIPX, b), cam = clamp(tip - 170, -20, 300), Y = 80, sq = squeeze(t);
  const face = LAYERS.map(([n, x], i) => {                            // each surface bulges, then lets go
    const T = LAYER_T[i], before = clamp((tip - x + 16) / 16) * (b < T ? 1 : 0), spring = b >= T ? Math.exp(-(b - T) * 14) * Math.cos((b - T) * 60) : 0;
    return { x, push: b < T ? before * 9 : spring * 9, beat: i === 4 ? -sq * 7 : i === 3 ? -sq * 2 : 0 };
  });
  for (let y = TOP; y < BOT; y++) {
    const g = Math.exp(-(((y - Y) / 12) ** 2)), wob = Math.sin(y * .13) * 1.5, X = face.map((f, i) => f.x + f.push * g + f.beat * (.6 + .4 * Math.sin(y * .05)) + wob * (i > 2 ? 1.6 : 1) + (i > 2 ? ((y - Y) / 26) ** 2 * 1.6 : 0));
    for (let x = 0; x < W; x++) {
      const w = x + cam, n = hash(w >> 1, y >> 1); let c;
      if (w < X[0] - 12) c = (Math.abs(y - Y) < 40 && n > .985) ? C.d : (y >> 3) % 2 ? C.K : C.k;
      else if (w < X[0]) c = (w + y) % 6 < 2 ? C.y1 : w < X[0] - 10 ? C.y3 : C.y2;                                       // hoodie
      else if (w < X[0] + 3) c = C.s0; else if (w < X[0] + 10) c = C.s1; else if (w < X[0] + 24) c = n > .8 ? C.s3 : C.s2;                                                                                                                          // skin
      else if (w < X[1]) { const q = Math.hypot((w % 14) - 7, ((y + ((w / 14 | 0) % 2) * 6) % 12) - 6); c = q > 6 ? C.y2 : q > 4.4 ? C.y3 : C.r5; }                                                                                                       // fat
      else if (w < X[1] + 2) c = C.r0; else if (w < X[2] - 8) c = (y + Math.sin(w * .06) * 3 + n) % 7 < 1.4 ? C.r1 : (y + Math.sin(w * .06) * 3) % 7 > 5.6 ? C.r4 : n > .7 ? C.r2 : C.r3;                                                    // muscle
      else if (w < X[2] + 46) c = ((w + y * .6 + n) % 6 | 0) < 1 ? C.r1 : n > .5 ? C.r2 : C.p;                                                                                                                                                               // between ribs
      else if (w < X[3]) c = n > .93 ? C.v : (w * .7 + y) % 17 < 1 ? C.v : C.K;                                                                                                                                                                              // chest space
      else if (w < X[3] + 4) c = w < X[3] + 1 ? C.k : w < X[3] + 3 ? C.r5 : C.r4; else if (w < X[4]) c = n > .9 ? C.b3 : C.b1;                                                                                                                               // sac, thin fluid
      else if (w < X[4] + 2) c = C.r0; else if (w < X[4] + 40) { const m = (w - X[4]) * .5 + y * .9 + Math.sin(y * .1) * 5; c = m % 9 < 1.5 ? C.r1 : m % 9 > 7 ? C.r4 : n > .75 ? C.r2 : C.r3; }                                                              // heart muscle
      else if (w < X[4] + 42) c = C.r0; else c = n > .97 ? C.r2 : C.r1;                                                                                                                                                                                       // chamber
      fb[y * W + x] = c;
    }
  }
  // blood cells drifting in the chamber
  for (let i = 0; i < 16; i++) { const x = 455 + hash(i, 3) * 110 - cam, y = TOP + ((hash(i, 4) * 140 + t * (18 + hash(i) * 22) - sq * 6) % 140); if (x > 448 - cam - sq * 6) { clip(0, TOP, W, BOT - TOP); ell(x, y, 5, 4, C.r0); ell(x, y, 4, 3, C.r3); ell(x, y, 2, 1, C.r2); noclip(); } }
  // ribs, cut across
  clip(0, TOP, W, BOT - TOP);
  for (const [ry, h] of [[34, 17], [127, 18]]) { const x = 281 - cam, p = b >= 8.25 && b < 8.6 ? Math.sin((b - 8.25) * 50) * 2 * Math.exp(-(b - 8.25) * 9) : 0, y = ry + (ry < Y ? -p : p); ell(x, y, 21, h, C.k); ell(x, y, 20, h - 1, C.y3); ell(x - 1, y - 1, 18, h - 3, C.w); ell(x + 1, y + 1, 14, h - 6, C.s3); for (let i = 0; i < 26; i++) { const a = hash(i, ry) * 6.3, r = Math.sqrt(hash(i, 8)); disc(x + 1 + Math.cos(a) * r * 11, y + 1 + Math.sin(a) * r * (h - 8), 1.3, i % 3 ? C.r3 : C.r2); } }
  // the track behind the tip, then the arrow
  const sx = tip - cam; if (tip > 88) { const a = Math.max(-2, 90 - cam), e = sx - 9; if (e > a) { rect(a, Y - 5, e - a, 11, C.r0); dith(a, Y - 6, e - a, 1, C.r0, .5); dith(a, Y + 6, e - a, 1, C.r0, .5); } }
  const tw = b > 9.3 ? sq * 2 : 0; arrow(sx - 190, Y, sx - tw, Y, { z: 2 });
  LAYER_T.forEach((T, i) => { const s = t - T * BAR; if (s >= 0 && s < .28) for (let k = 0; k < 10; k++) { const a = Math.PI + (hash(k, i) - .5) * 2.4, r = 6 + s * 130 * (.4 + hash(k, i + 9)); rect(sx + Math.cos(a) * r - 6, Y + Math.sin(a) * r * 1.3, 2, 2, [C.s3, C.r4, C.w, C.b3, C.r3][i]); } });
  noclip();
  LAYERS.forEach(([n, x], i) => { const T = LAYER_T[i]; if (b < T) return; const X = clamp([x + 2, x + 10, x + 2, x - 26, x + 14][i] - cam, -60, 262), k = eo(seg(b, T, T + .12)), y = i === 2 ? 62 : 18; if (X > -58) tag(n, X, lerp(y - 8, y, k), { bg: [C.s3, C.r4, C.w, C.b3, C.r3][i], c: i === 4 ? C.w : C.k }); });
  if (b < 7.18) iris(110, 80, lerp(0, 220, ei(seg(b, 7, 7.18))));
  if (b >= 9.25 && b < 9.6) { const k = Math.exp(-(b - 9.25) * 12); shakeX = Math.sin(t * 95) * 4 * k; shakeY = Math.cos(t * 80) * 3 * k; if (b < 9.28) flash = 1; }
}

/* ---------- 3 and 4 the heart, then the squeeze ---------- */
const HX = 116, HY = 12;
function heartWound(c, z) { const w = heartPoint(HEART.wound, c, z); return [HX + w[0], HY + w[1]]; }
function sHeart(b, t) {
  const sq = squeeze(t), w = heartWound(sq, 0), pop = b < 10.2 ? eb(seg(b, 10, 10.2)) : 1;
  pulseRings(t, HX + 72, HY + 80, [C.K, C.r0, C.v]);
  clip(0, TOP, W, BOT - TOP); drawHeart(HX, HY + (1 - pop) * 40, sq);
  if (b >= 10.4 && b < 12.4) {                                       // name the chamber
    const on = Math.floor((b - 10.4) * 4) % 2 === 0 || b > 11.4, P = smooth(RV.map(p => heartPoint(p, sq, 0)).map(p => [p[0] + HX, p[1] + HY]), 6);
    if (on) { group(() => poly(P, C.y3), C.w); remap(0, TOP, W, BOT - TOP, (v, i, j) => layer[j * W + i] ? (bay(i, j) < .45 ? C.y3 : heartSprite(sq, 0).d[(j - HY) * HW + i - HX] || v) : v); for (let i = 0; i < P.length; i++) line(...P[i], ...P[(i + 1) % P.length], C.y3); }
    line(80, 122, 170, 116, C.k); line(80, 121, 170, 115, C.y3); tag('RIGHT', 8, 109, { bg: C.y3 }); tag('VENTRICLE', 8, 121, { bg: C.y3 });
  }
  const j = sq * 9, A = [22, 46 - j]; ell(w[0] - 1, w[1], 4, 5, C.r0); arrow(A[0], A[1], w[0] + 4, w[1] + 2, { cut: 5 });
  for (let i = 0; i < 3; i++) { const k = ((t * .8 + i / 3) % 1); rect(w[0] - 2 - i, w[1] + 4 + k * 26, 2, 3, k < .85 ? C.r1 : C.r0); }
  if (b >= 12.5) {                                                   // show the twitch
    const k = seg(b, 12.5, 12.65); if (sq > .25) for (const s of [-1, 1]) for (let i = 0; i < 2; i++) { const y = A[1] + s * (13 + i * 5); line(A[0] - 2 + i * 2, y, A[0] + 14 - i * 2, y + s * -1, i ? C.y2 : C.y3); }
    tag('TWITCH', 12, lerp(80, 84, k) + (sq > .3 ? -1 : 0), { bg: C.y3 }); text('LUB', 262, 60, sq > .3 ? C.w : C.r1); text('DUB', 278, 72, t - beatAt(t).t > .15 && t - beatAt(t).t < .32 ? C.w : C.r1);
  }
  noclip();
}
const FILL = [[15, 0], [15.3, .06], [17, .55], [19, .9], [20, 1], [21, 1]];
function drawSac(x, y, level, o = {}) {                                // level 0..1: how high the blood stands
  const P = once('sac' + (o.k || 0), () => { const s = canvas(HW + 8, HH + 8), d = polyDepth(smooth(SAC.map(p => [p[0] + 4, p[1] + 4]))); s.dep = new Float32Array(s.w * s.h); for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) s.dep[j * s.w + i] = d(i + .5, j + .5); return s; });
  const top = lerp(142, 44, level), t = o.t || 0;
  for (let j = 0; j < P.h; j++) for (let i = 0; i < P.w; i++) { const d = P.dep[j * P.w + i]; if (d <= 0) continue; const X = x + i - 4, Y = y + j - 4, wave = Math.sin(i * .16 + t * 5) * 1.6 + Math.sin(i * .07 - t * 3) * 1.4; let c = 0; if (d < 1.2) c = C.r5; else if (d < 2.4) c = C.r4; else if (j > top + wave) c = j < top + wave + 2 ? C.r4 : j < top + wave + 4 ? C.r3 : (hash(i >> 1, (j + Math.floor(t * 14)) >> 1) > .965 ? C.r3 : C.r2); else c = bay(X, Y) < .5 ? C.v : 0; if (c) px(X, Y, c); }
}
function sSqueeze(b, t) {
  const fill = curve(FILL, b), z = curve([[15, 0], [16.6, 0], [17.4, .3], [18.6, .72], [20, 1], [21, 1]], b), amp = curve(POWER, b), sq = squeeze(t) * (amp + .15), w = heartWound(sq, z);
  const dark = b > 19; pulseRings(t, HX + 72, HY + 80, dark ? [C.k, C.K, C.r0] : [C.K, C.n, C.v], 26);
  clip(0, TOP, W, BOT - TOP);
  const push = b >= 17 ? Math.exp(-((b * 2) % 1) * 3.2) : 0;
  drawSac(HX, HY, fill, { t }); drawHeart(HX, HY, sq, z);
  const j = sq * 7; ell(w[0] - 1, w[1], 4, 5, C.r0); arrow(22, 48 - j, w[0] + 4, w[1] + 2, { cut: 5 });
  if (b < 18) for (let i = 0; i < 5; i++) { const k = (t * 1.5 + i / 5) % 1; rect(w[0] - 3 - k * 5 + hash(i) * 5, w[1] + 3 + k * 24, 2, 3, C.r4); }
  if (b >= 17) for (const [x, y, a] of [[HX + 26, HY + 118, -.75], [HX + 74, HY + 140, -1.57], [HX + 128, HY + 104, -2.7], [HX + 124, HY + 58, 2.75], [HX + 18, HY + 60, .5]]) { // fat arrows pressing in
    const r = 13 - push * 9, X = x - Math.cos(a) * r, Y = y - Math.sin(a) * r, u = Math.cos(a), v = Math.sin(a), q = (m, n) => [X + u * m - v * n, Y + v * m + u * n]; group(() => poly([q(10, 0), q(1, -8), q(1, -3.5), q(-7, -3.5), q(-7, 3.5), q(1, 3.5), q(1, 8)], push > .5 ? C.w : C.y3), C.k);
  }
  // gauge
  const ml = Math.round(fill * 150 / 5) * 5, gx = 282, gy = 32, gh = 96; box(gx - 2, gy - 2, 20, gh + 4, C.k); box(gx - 1, gy - 1, 18, gh + 2, C.w); rect(gx + 1, gy + 1, 14, gh - 2, C.K); const f = Math.round((gh - 2) * fill); rect(gx + 1, gy + gh - 1 - f, 14, f, fill > .9 && Math.floor(t * 8) % 2 ? C.r4 : C.r3); rect(gx + 1, gy + gh - 1 - f, 14, 2, C.r5); rect(gx + 3, gy + gh - f, 2, Math.max(0, f - 4), C.r4); for (let i = 1; i < 6; i++) rect(gx + 11, gy + i * gh / 6, 4, 1, C.g);
  text('BLOOD', 291, 19, C.w, { al: 'c', out: C.k }); text(ml + ' mL', 288, 133, fill > .9 ? C.r4 : C.w, { al: 'c', out: C.k });
  if (b >= 19) {                                                     // its name, across the screen, then out of the way
    const k = seg(b, 19, 19.1) * (1 - seg(b, 20.05, 20.15)), y = 78; if (b < 19.15) shakeX = Math.sin(t * 90) * 3;
    if (k > 0) { const h = Math.round(16 * k); rect(0, y - h - 1, W, h * 2 + 2, C.k); rect(0, y - h, W, h * 2, C.r1); rect(0, y - h, W, 1, C.r3); rect(0, y + h - 1, W, 1, C.r3); if (k === 1) big('TAMPONADE', 160, y - 7, { al: 'c', ramp: [C.w, C.w, C.r5, C.r4], out: C.k, sh: C.r0 }); }
    if (b >= 20.15) { tag('TAMPONADE', 8, 121, { bg: C.r3, c: C.w }); }
  }
  noclip();
}

/* ---------- 5 shock ---------- */
const BODY = [[80, 22], [94, 28], [98, 46], [91, 64], [92, 74], [118, 82], [134, 96], [140, 130], [142, 160], [18, 160], [20, 130], [26, 96], [42, 82], [68, 74], [69, 64], [62, 46], [66, 28]];
const VES = [[[84, 104], [82, 84], [80, 62], [80, 50]], [[84, 104], [98, 92], [118, 100], [126, 150]], [[84, 104], [66, 90], [42, 98], [34, 150]], [[84, 104], [84, 126], [80, 150]]];
function sShock(b, t) {
  const k = seg(b, 21, 24), sick = seg(b, 21.6, 23.2), sq = squeeze(t); cls(C.k);
  for (let y = TOP; y < BOT; y++) for (let x = 0; x < W; x++) if (x % 16 === 0 || y % 16 === 0) fb[y * W + x] = C.n; clip(0, TOP, W, BOT - TOP);
  const body = once('body', () => { const s = canvas(160, 162); solid(s, polyDepth(smooth(BODY, 6)), 22, [C.D, C.n, C.b0, C.b0, C.b1, C.b2], { lift: -.08 }); return s; }); spr(body, 0, 0);
  const cols = [C.r3, C.r2, C.r1, C.v], vc = cols[Math.min(3, Math.floor(sick * 3.9))], brainOK = 1 - sick;
  for (const V of VES) { const L = smoothOpen(V, 6); for (let i = 1; i < L.length; i++) for (const d of [-1, 0, 1]) line(L[i - 1][0] + d, L[i - 1][1], L[i][0] + d, L[i][1], d ? C.r0 : vc); const n = Math.round(lerp(7, 2, sick)); for (let i = 0; i < n; i++) { const u = ((t * lerp(.9, .22, sick) + i / n) % 1) * (L.length - 1), a = Math.floor(u), q = [lerp(L[a][0], L[a + 1][0], u - a), lerp(L[a][1], L[a + 1][1], u - a)]; rect(q[0] - 1, q[1] - 1, 3, 3, sick > .75 ? C.r3 : C.w); } }
  const br = once('brain', () => { const mk = R => { const s = canvas(40, 32); solid(s, polyDepth(smooth([[6, 18], [5, 10], [12, 4], [22, 3], [32, 7], [35, 16], [30, 23], [20, 24], [12, 23]], 6)), 10, R); for (const L of [[[10, 9], [15, 12], [13, 17]], [[18, 4], [19, 9], [24, 11], [22, 16]], [[28, 8], [28, 13], [32, 15]], [[8, 18], [16, 20], [22, 19], [28, 21]]]) lineIn(s, smoothOpen(L, 5), R[1]); return s; }; return [mk([C.r0, C.r1, C.r3, C.r4, C.r5, C.w]), mk([C.r0, C.p, C.P, C.r4, C.r5, C.w]), mk([C.K, C.v, C.p, C.P, C.P, C.l]), mk([C.k, C.D, C.d, C.d, C.g, C.g])]; });
  spr(br[Math.min(3, Math.floor(sick * 4))], 60, 26);
  const hs = iconHeart(13, Math.round(sq * 2) / 2); spr(hs, 84 - hs.w / 2, 103 - hs.h / 2); arrow(24, 84 - sq * 3, 82, 102, { cut: 5 });
  // status window
  const x = 152, y = 22; box(x, y, 160, 120, C.k); box(x + 1, y + 1, 158, 118, C.w); box(x + 2, y + 2, 156, 116, C.n);
  text('SAM', x + 10, y + 10, C.w); const on = Math.floor(t * 4) % 2 === 0; if (b > 21.3) { if (on) box(x + 98, y + 7, 52, 13, C.r2); text('SHOCK', x + 104, y + 10, on ? C.w : C.r3); }
  const bar = (yy, name, v, c, val) => { text(name, x + 10, yy, C.b3); text(val, x + 150, yy, C.w, { al: 'r' }); box(x + 10, yy + 11, 140, 9, C.k); const n = Math.round(clamp(v) * 17); for (let i = 0; i < 17; i++) rect(x + 12 + i * 8, yy + 13, 7, 5, i < n ? c : C.D); if (i0(n) && on) rect(x + 12, yy + 13, 7, 5, C.w); };
  const i0 = n => n <= 4 && n > 0, sys = curve(PRESSURE, b); bar(y + 28, 'PRESSURE', sys / 130, sys < 70 ? C.r3 : C.y2, Math.round(sys) + '/' + Math.round(sys * .66)); bar(y + 58, 'PULSE', .96, C.y2, '144'); bar(y + 88, 'BRAIN O2', lerp(.8, .16, sick), sick > .5 ? C.r3 : C.b2, sick > .55 ? 'LOW' : 'OK');
  noclip(); if (b > 23.55) fade = Math.floor(seg(b, 23.55, 23.95) * 4.9);
}

/* ---------- 6 first aid ---------- */
function sCall(b, t) {
  meadow(170, true); const G = 128; butt(44, G);
  const s = b < 24.15 ? 1 - eb(seg(b, 24, 24.15)) : 0; lying(98, G + 4); arrow(118 - squeeze(t) * 1.2, G - 58, 125, G - 8, { cut: 5 }); person(184 + s * 60, G + 3, { who: 'kai', pose: 'kneel', fx: true, arm: [[-2, -24], [5, -34]] }); rect(184 + s * 60 - 9, G - 38, 5, 9, C.k); rect(184 + s * 60 - 8, G - 37, 3, 5, C.t3);
  if (b >= 24.3) {                                                   // the phone
    const k = eb(seg(b, 24.3, 24.5)), ringing = (b * 2) % 1 < .28, X = 252 + (ringing ? Math.round(Math.sin(t * 70)) * 2 : 0), Y = 20 + (1 - k) * 130; clip(0, TOP, W, BOT - TOP);
    group(() => { box(X - 31, Y, 62, 98, C.D); box(X - 30, Y + 1, 60, 96, C.d); rect(X - 27, Y + 9, 54, 76, C.w); box(X - 6, Y + 88, 12, 5, C.D); rect(X - 8, Y + 4, 16, 2, C.k); }, C.k);
    rect(X - 27, Y + 9, 54, 34, C.r3); const num = ['112', '911', '999', '119'][Math.floor(clamp((b - 24.5) / 1.5, 0, .99) * 4)]; big(num, X, Y + 17, { al: 'c', ramp: [C.w, C.w, C.r5], out: C.r1, sh: C.r1, sd: 1 });
    for (let i = 0; i < 9; i++) { const px0 = X - 17 + (i % 3) * 13, py = Y + 48 + (i / 3 | 0) * 11, dn = Math.floor(t * 9) % 9 === i; box(px0, py, 9, 8, dn ? C.y2 : C.l); }
    if (ringing) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const x = X + s * (36 + i * 5), h = 8 + i * 6; line(x, Y + 26 - h, x + s * 3, Y + 26, C.w); line(x + s * 3, Y + 26, x, Y + 26 + h, C.w); }
    noclip();
  }
}
function chest(t, bg, jx = 0) {                                       // close on the chest, arrow upright
  sky(TOP, BOT, bg); clip(0, TOP, W, BOT - TOP); const br = Math.round(Math.sin(t * 2.4));
  const Yt = x => 116 + ((x - 160) / 150) ** 2 * 26 - br; for (let x = 0; x < W; x++) { const y = Math.round(Yt(x)); rect(x, y, 1, 50, C.y2); rect(x, y - 1, 1, 1, C.k); rect(x, y, 1, 2, C.y3); if (bay(x, 1) > .4) rect(x, y + 2, 1, 2, C.y3); for (let j = 14; j < 40; j++) if (j / 34 > bay(x, y + j) + .1) px(x, y + j, C.y1); }
  for (const [a, c] of [[-1, 26], [1, 30]]) for (let i = 0; i < 26; i++) { const x = 160 + a * (c + i * 2), y = Yt(x) + 5 + i * .8; rect(x, y, 2, 1, C.y1); }
  const w = squeeze(t); ell(160, 117 - br, 11, 4, C.r1); ell(160, 117 - br, 7, 3, C.r0); arrow(158 + jx * 4 + w * 2 - 1, 26 - br + jx, 160 + jx, 124 - br, { z: 1.9, cut: 8 }); ell(160, 119 - br, 9, 2, C.r1);
}
function sDont(b, t) {
  const pull = curve([[26, 0], [26.45, 0], [26.95, 1], [27, 1], [27.15, 0], [28, 0]], b), x = curve([[26, 170], [26.35, 0], [27.12, 0], [27.45, 190]], b), wrong = b >= 27;
  chest(t, [C.K, C.r0, C.r1, C.r1], Math.sin(t * 50) * (pull > .1 && !wrong ? 1 : 0)); fist(160 + eo(clamp(x / 190)) * 190 + (pull > .1 && !wrong ? Math.sin(t * 50) : 0), 70 - pull * 4, PALE_R, TEAL_R);
  if (wrong) { const k = b < 27.1 ? lerp(1.7, 1, seg(b, 27, 27.1)) : 1, on = b < 27.4 ? Math.floor((b - 27) * 16) % 2 === 0 || b > 27.25 : 1; if (on) group(() => { const s = 40 * k; for (const g of [-1, 1]) poly([[160 - s, 78 - g * s + 8 * g], [160 - s + 9, 78 - g * s - g * 1], [160 + s, 78 + g * s - 8 * g], [160 + s - 9, 78 + g * s + g * 1]].map(p => p), C.r3), thick(160 - s, 78 - g * s, 160 + s, 78 + g * s, 6.5 * k, C.r3), thick(160 - s, 78 - g * s - 3, 160 + s, 78 + g * s - 3, 1.2 * k, C.r4); }, C.w); shakeX = Math.sin(t * 90) * 4 * Math.exp(-(b - 27) * 14); if (b < 27.03) flash = 1; }
  if (b >= 27.4) { tag("DON'T PULL!", 12, 24, { bg: C.w, c: C.r2 }); }
  noclip();
}
function sHold(b, t) {
  chest(t, [C.t0, C.t1, C.t1, C.t2]); const L = eo(seg(b, 28.1, 28.5)), R = eo(seg(b, 28.35, 28.75)), press = Math.round(Math.max(0, Math.sin((b - 28.75) * 12.57)) * 2) * (b > 28.8 ? 1 : 0);
  const roll = (x, y) => { const s = once('roll', () => { const c = canvas(56, 34); solid(c, tubeDepth([[17, 17], [40, 17]], 15), 14, WHITE_R); return c; }); spr(s, x - 28, y - 17); ring(x - 11, y, 10, C.g); ring(x - 11, y, 6, C.g); disc(x - 11, y, 2, C.d); };
  const xl = lerp(-60, 124, L), xr = lerp(380, 196, R), y = 108 + press; roll(xl, y); spr(HANDS_ROLL(), xr - 28, y - 17); ring(xr + 11, y, 10, C.g); ring(xr + 11, y, 6, C.g); disc(xr + 11, y, 2, C.d);
  const hy = lerp(-70, 0, eo(seg(b, 28.5, 28.8))); palm(xl - 6, y - 8 + hy, PALE_R, TEAL_R, true); palm(xr + 6, y - 8 + hy, PALE_R, TEAL_R, false);
  if (b >= 29.25) { const k = eb(seg(b, 29.25, 29.4)), X = 204, Y = 40; group(() => { disc(X, Y, 17 * k, C.e2); }, C.w); if (k > .8) { thick(X - 9, Y, X - 3, Y + 7, 2.4, C.w); thick(X - 3, Y + 7, X + 9, Y - 7, 2.4, C.w); } for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28 + .3, r = 22 + ((t * 22) % 9); rect(X + Math.cos(a) * r - 1, Y + Math.sin(a) * r - 1, 2, 2, C.y3); } }
  noclip();
}
const HANDS_ROLL = () => once('roll2', () => { const c = canvas(56, 34); solid(c, tubeDepth([[17, 17], [40, 17]], 15), 14, WHITE_R); return c; });

/* ---------- 7 ambulance ---------- */
function sDrive(b, t) {
  const cam = (t - 30 * BAR) * 240; sky(TOP, 116, [C.n, C.v, C.p, C.r3, C.y2]); disc(238, 98, 20, C.y3); disc(238, 98, 16, C.w);
  const city = (sp, base, c, lit, w, hmin, hvar, seed) => { const o = cam * sp, n0 = Math.floor(o / w); for (let n = n0; n < n0 + W / w + 2; n++) { const x = n * w - o, h = hmin + hash(n, seed) * hvar; rect(x, base - h, w - (hash(n, seed + 1) > .6 ? 3 : 0), h, c); if (hash(n, seed + 3) > .7) rect(x + w / 2, base - h - 8, 1, 8, c); for (let yy = base - h + 5; yy < base - 3; yy += 7) for (let xx = 4; xx < w - 6; xx += 6) if (hash(n * 31 + xx, yy) > .5) rect(x + xx, yy, 3, 3, lit); } };
  city(.12, 118, C.v, C.p, 26, 24, 40, 1); city(.35, 118, C.D, C.y1, 34, 12, 38, 5);
  rect(0, 116, W, BOT - 116, C.D); rect(0, 116, W, 2, C.g); rect(0, 118, W, 3, C.d); for (let i = -1; i < 9; i++) rect(i * 44 - (cam % 44), 134, 24, 3, C.y3);
  for (let i = 0; i < 4; i++) { const x = 340 - ((cam * 1.0 + i * 170) % 680); rect(x, 70, 2, 48, C.k); rect(x - 10, 69, 12, 2, C.k); rect(x - 12, 71, 6, 3, C.y3); }
  const X = 104 + Math.sin(t * 2.2) * 8, Y = 86 + (Math.floor(t * 16) % 2 ? 0 : 1), red = Math.floor(t * 5) % 2;
  dith(X - 34, Y - 26, 160, 60, red ? C.r3 : C.b2, (i, j) => .38 - Math.hypot(i - X - 48, (j - Y + 6) * 1.3) / 190);
  group(() => {
    box(X, Y, 72, 40, C.w); rect(X + 2, Y + 32, 70, 8, C.l); box(X + 66, Y + 8, 34, 32, C.w); poly([[X + 82, Y + 9], [X + 92, Y + 9], [X + 99, Y + 22], [X + 82, Y + 22]], C.b0); poly([[X + 84, Y + 10], [X + 89, Y + 10], [X + 86, Y + 21], [X + 84, Y + 21]], C.b3);
    rect(X, Y + 24, 100, 5, C.r3); rect(X, Y + 30, 100, 1, C.r3); rect(X + 97, Y + 32, 4, 4, C.y3); rect(X - 1, Y + 26, 3, 6, C.r2); rect(X + 70, Y + 24, 1, 14, C.g); rect(X + 74, Y + 26, 5, 1, C.d);
    rect(X + 12, Y - 4, 12, 4, red ? C.r3 : C.r1); rect(X + 50, Y - 4, 12, 4, red ? C.b1 : C.b3); rect(X + 24, Y - 2, 26, 2, C.d);
    for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3 + Math.PI / 2; thick(X + 34 - Math.cos(a) * 7, Y + 13 - Math.sin(a) * 7, X + 34 + Math.cos(a) * 7, Y + 13 + Math.sin(a) * 7, 1.8, C.b1); }
    for (const w of [18, 80]) { disc(X + w, Y + 40, 9, C.K); disc(X + w, Y + 40, 5, C.g); const a = t * 26; line(X + w - Math.cos(a) * 4, Y + 40 - Math.sin(a) * 4, X + w + Math.cos(a) * 4, Y + 40 + Math.sin(a) * 4, C.w); }
  }, C.k);
  for (let i = 0; i < 7; i++) { const x = X - 14 - ((t * 200 + i * 37) % 120), y = Y + 6 + i * 6; rect(x, y, 16 + hash(i) * 22, 1, i % 2 ? C.w : C.y3); }
  for (let i = 0; i < 3; i++) { const k = (t * 3 + i / 3) % 1; disc(X - 4 - k * 22, Y + 38 - k * 5, 3 + k * 2, k > .6 ? C.d : C.g); }
  const m = Math.floor(lerp(9 * 60 + 40, 60 * 2 + 10, seg(b, 30, 32))); tag('ER ' + String(Math.floor(m / 60)) + ':' + String(m % 60).padStart(2, '0'), 246, 20, { bg: C.y3 });
}

/* ---------- 8 the scan ---------- */
function sScan(b, t) {
  sky(TOP, BOT, [C.t1, C.t1, C.t0]); for (let x = 0; x < W; x += 24) rect(x, TOP, 1, 110, C.t0); rect(0, 122, W, 40, C.D); rect(0, 122, W, 2, C.d); clip(0, TOP, W, BOT - TOP);
  // blood going in
  rect(14, 24, 2, 100, C.l); rect(8, 24, 14, 2, C.l); group(() => { box(9, 28, 18, 28, C.r2); rect(11, 30, 3, 18, C.r3); rect(11, 38, 14, 9, C.w); }, C.k); text('O', 14, 39, C.r2); for (let i = 0; i < 18; i++) { const k = i / 17, x = lerp(18, 58, k), y = 58 + 34 * k + Math.sin(k * 3.14) * 22; rect(x, y, 2, 3, (i + Math.floor(t * 12)) % 5 === 0 ? C.r5 : C.r2); }
  // trolley, Sam, doctor
  doctor(90, 112, 1, { legs: 24, l: [-20, -13], r: [12, -10], nod: Math.floor(t * 2) % 2 }); group(() => { rect(24, 114, 100, 7, C.w); rect(24, 119, 100, 2, C.l); rect(26, 121, 2, 14, C.g); rect(118, 121, 2, 14, C.g); disc(27, 137, 3, C.k); disc(119, 137, 3, C.k); }, C.k); lying(34, 114); arrow(54, 62, 59, 104, { cut: 4 }); group(() => { rect(68, 97, 5, 4, C.w); disc(70, 95, 3, C.b3); }, C.k);
  // monitor
  const mx = 140, my = 17, mw = 172, mh = 128; box(mx, my, mw, mh, C.k); box(mx + 1, my + 1, mw - 2, mh - 2, C.l); box(mx + 2, my + 3, mw - 4, mh - 6, C.g); rect(mx + 6, my + 7, mw - 12, mh - 14, C.k);
  const ax = mx + 86, ay = my - 6, sq = squeeze(t) * .5, on = seg(b, 32, 32.3), tick = Math.floor(t * 10);
  for (let y = my + 8; y < my + mh - 8; y++) for (let x = mx + 7; x < mx + mw - 7; x++) {
    const dx = x - ax, dy = y - ay, r = Math.hypot(dx, dy), a = Math.atan2(dx, dy); if (Math.abs(a) > .72 || r < 20 || r > 124 * on + 10 || r > 126) continue;
    const u = dx - 2 + (dy - 72) * .25, v = dy - 74, e = (rx, ry, ox = 0, oy = 0) => Math.hypot((u - ox) / rx, (v - oy) / ry), n = hash(x + tick * 7, y * 3 + tick) * .6 + hash(x >> 1, y >> 1) * .4;
    let g = .32 + .3 * n - r * .0012; const k = 1 - sq * .16;
    if (e(46, 36) < 1.09) g = .95 - n * .2; if (e(46, 36) < 1) g = .02 + (n > .97 ? .2 : 0);                 // sac: bright; blood round the heart: black
    if (e(32 * k, 25 * k) < 1) g = .45 + n * .45; if (e(14 * k, 15 * k, -13) < 1 || e(12 * k, 16 * k, 12) < 1) g = .06 + (n > .93 ? .15 : 0);
    if (y % 2 && g > .1) g -= .06; const G = [C.k, C.K, C.D, C.d, C.g, C.l, C.w]; fb[y * W + x] = G[clamp(Math.floor(g * 6.6 + (bay(x, y) - .5) * .9), 0, 6)];
  }
  const sw = Math.sin(t * 5) * .7; if (on >= 1) for (let r = 20; r < 125; r += 2) { const x = Math.round(ax + Math.sin(sw) * r), y = Math.round(ay + Math.cos(sw) * r); if (y < my + mh - 9) px(x, y, C.t3); }
  text('ECHO', mx + 10, my + 10, C.t3); text(String(Math.floor(t * 30) % 60).padStart(2, '0'), mx + mw - 26, my + 10, C.d);
  if (b > 33) { const f = Math.floor(t * 4) % 2; tag('BLOOD', mx + 9, my + 104, { bg: f ? C.r3 : C.r2, c: C.w }); line(mx + 34, my + 102, mx + 48, my + 80, C.r3); line(mx + 35, my + 102, mx + 49, my + 80, C.r3); rect(mx + 47, my + 77, 4, 4, C.r3); }
  noclip(); if (b > 34.5 && Math.floor(b * 8) % 2 === 0) { rect(0, 68, W, 26, C.k); rect(0, 69, W, 24, C.r2); } if (b > 34.5) { if (Math.floor(b * 8) % 2) { rect(0, 68, W, 26, C.k); rect(0, 69, W, 24, C.r1); } big('SURGERY', 160, 74, { al: 'c', ramp: [C.w, C.w, C.y3], out: C.k, sh: C.r0 }); }
}

/* ---------- 9 surgery ---------- */
function sTheatre(b, t) {
  sky(TOP, BOT, [C.t0, C.t0, C.t1]); for (let y = 24; y < 118; y += 16) for (let x = (y / 16 | 0) % 2 * 12 - 12; x < W; x += 24) frame(x, y, 25, 17, C.t0);
  poly([[130, 34], [190, 34], [262, 122], [58, 122]], C.t2); dith(0, TOP, W, 110, C.t1, (i, j) => fb[j * W + i] === C.t2 ? .55 : 0); clip(0, TOP, W, BOT - TOP);
  rect(158, TOP, 4, 12, C.g); group(() => { ell(160, 29, 38, 9, C.l); ell(160, 27, 38, 7, C.w); for (let i = -2; i < 3; i++) ell(160 + i * 13, 32, 5, 3, C.y3); }, C.k);
  const w = Math.sin(t * 7), v = Math.sin(t * 7 + 2); doctor(82, 116, 0, { r: [34, -8 + w * 2], l: [18, 0], nod: Math.round(w * .6) }); doctor(250, 116, 1, { l: [-34, -8 + v * 2], r: [-16, 0], nod: Math.round(v * .6) }); doctor(200, 114, 2, { l: [-9, -4 + v], r: [9, -4 - v] });
  group(() => { poly([[36, 122], [60, 110], [262, 110], [286, 122], [286, 150], [36, 150]], C.t2); poly([[118, 110], [204, 110], [212, 118], [110, 118]], C.t3); }, C.k); for (let i = 0; i < 9; i++) line(52 + i * 27, 124, 46 + i * 29, 150, C.t1); arrow(150, 66, 160, 116, { cut: 5 }); ell(160, 114, 5, 2, C.r2); noclip();
}
const OX = 156, OY = 13;                                               // where the heart sits in the opening
function sOperate(b, t) {
  const open = es(seg(b, 36.95, 37.3)), fill = 1 - es(seg(b, 37.15, 38.7)), z = 1 - es(seg(b, 37.2, 38.8)), amp = curve(POWER, b), sq = squeeze(t) * clamp(amp + .1), q = heartPoint(HEART.wound, sq, z), wx = OX + q[0], wy = OY + q[1];
  sky(TOP, BOT, [C.t2, C.t1, C.t1]); for (let i = 0; i < 12; i++) line(i * 30 - 20, TOP, i * 34 - 60, BOT, C.t1); clip(0, TOP, W, BOT - TOP);
  // the opening
  const O = once('open', () => smooth([[134, 28], [170, 16], [262, 16], [298, 30], [306, 82], [296, 134], [260, 148], [172, 148], [136, 134], [126, 82]], 6)); poly(O.map(p => [216 + (p[0] - 216) * 1.06, 82 + (p[1] - 82) * 1.09]), C.t3); poly(O.map(p => [216 + (p[0] - 216) * 1.02, 82 + (p[1] - 82) * 1.04]), C.s1); poly(O, C.r2); poly(O.map(p => [216 + (p[0] - 216) * .96, 82 + (p[1] - 82) * .95]), C.r0);
  for (const s of [-1, 1]) for (const y of [50, 112]) group(() => { const x = 216 + s * 88; rect(x - 4, y - 9, 8, 18, C.l); rect(x - 4, y - 9, 3, 18, C.w); rect(s < 0 ? x - 26 : x + 4, y - 2, 22, 5, C.g); }, C.k);
  const saved = [HX, HY];
  if (open < 1) drawSac(OX, OY, fill, { t }); else for (const s of [-1, 1]) { const L = smoothOpen([[50, 34], [65, 54], [70, 86], [66, 116], [52, 142]].map(p => [216 + s * p[0], p[1]]), 6); group(() => { for (let i = 1; i < L.length; i++) thick(...L[i - 1], ...L[i], 2.6, C.r3); for (let i = 1; i < L.length; i++) thick(L[i - 1][0] - 1, L[i - 1][1], L[i][0] - 1, L[i][1], .9, C.r5); }, C.r1); }
  if (open >= 1 && fill > .02) { const y = lerp(150, 60, fill); remap(0, TOP, W, BOT - TOP, (v, i, j) => v === C.r0 && j > y + Math.sin(i * .2 + t * 6) * 1.5 ? (j < y + 3 ? C.r4 : C.r2) : v); }
  if (open > 0 && open < 1) { for (let j = 60; j < 146; j++) { const hw = Math.sin((j - 60) / 86 * Math.PI) * 46 * open; rect(222 - hw, j, hw * 2, 1, C.r0); } }
  if (b < 37) { drawHeart(OX, OY, sq, 1); remap(0, TOP, W, BOT - TOP, (v, i, j) => { const x = i - OX + 4, y = j - OY + 4, P = cached.sac0; const d = x >= 0 && y >= 0 && x < P.w && y < P.h ? P.dep[y * P.w + x] : -1; return d > 2.4 && bay(i, j) < .42 ? (y > 60 ? C.r2 : C.r3) : v; }); const k = seg(b, 36.05, 36.92), L = i => [lerp(206, 236, i), lerp(62, 142, i) ]; for (let i = 0; i < k; i += .012) { const p = L(i); rect(p[0], p[1], 2, 2, C.k); px(p[0] - 1, p[1], C.r5); } }
  else drawHeart(OX, OY, sq, z);
  const out = b >= 40, holding = b >= 39.3;
  // wound, arrow
  if (out) { ell(wx, wy, 4, 5, C.k); ell(wx, wy, 3, 4, C.r0); }
  const pull = out ? ei(seg(b, 40, 40.22)) * 150 + seg(b, 40, 40.05) * 14 : seg(b, 39.6, 40) * 5, ang = [-.8, -.42], n = Math.hypot(...ang), dx = ang[0] / n * pull, dy = ang[1] / n * pull;
  if (pull < 160) { if (!out) ell(wx - 1, wy, 4, 5, C.r0); arrow(118 + dx, 42 + dy - sq * 6 * (holding ? .3 : 1), wx + 4 + dx, wy + 2 + dy, { cut: out && pull > 16 ? 0 : 5 }); if (holding) { const hx = 146 + dx + eo(1 - seg(b, 39.3, 39.6)) * -120, hy = 54 + dy - eo(1 - seg(b, 39.3, 39.6)) * 40; const f = once('grip', () => { const s = canvas(74, 60); solid(s, tubeDepth([[4, 4], [36, 26]], 13), 13, TEAL_R); solid(s, tubeDepth([[34, 24], [46, 32]], 12), 12, GLOVE); for (let i = 0; i < 4; i++) solid(s, tubeDepth([[38 + i * 6, 26 - i * 3 + 2], [45 + i * 6, 44 - i * 3]], 4.2), 4, GLOVE); solid(s, tubeDepth([[40, 40], [54, 46]], 4.4), 4.2, GLOVE); return s; }); spr(f, hx - 50, hy - 34); } }
  if (out) drops(40 * BAR, t, wx, wy, 12, Math.PI * 1.25, 11);
  // finger on the hole
  const f = seg(b, 40.17, 40.27), lift = es(seg(b, 42.55, 42.8)); if (f > 0 && lift < 1) { const o = (1 - f) * 70 + lift * 110, s = once('finger', () => { const c = canvas(120, 80); solid(c, tubeDepth([[4, 74], [52, 40]], 17), 17, TEAL_R); solid(c, tubeDepth([[48, 42], [66, 32]], 14), 14, GLOVE); solid(c, tubeDepth([[62, 36], [86, 40]], 5.5), 5.5, GLOVE); solid(c, tubeDepth([[60, 28], [84, 26], [106, 12]], 6), 6, GLOVE); return c; }); spr(s, wx - 108 - o, wy - 12 + o * .6); }
  // four stitches with their little pads
  const ST = [41, 41.5, 42, 42.5]; ST.forEach((T, i) => { if (b < T) return; const yy = wy - 9 + i * 6, k = clamp((b - T) * 10); rect(wx - 8, yy, 17, 1, C.k); rect(wx - 8 * k, yy - 1, 16 * k, 1, C.b1); for (const s of [-10, 7]) { rect(wx + s, yy - 2, 4, 4, C.k); rect(wx + s, yy - 2, 3, 3, C.w); } });
  if (b >= 40.8 && b < 42.62) { const i = clamp(Math.floor((b - 40.8) * 2), 0, 3), k = ((b - 40.8) * 2) % 1, a = lerp(-.4, 3.5, k), r = 11, X = wx, Y = wy - 9 + i * 6; for (let j = 0; j < 14; j++) { const q0 = a + j * .11, X1 = X + Math.cos(q0) * r, Y1 = Y - Math.sin(q0) * r * .8; rect(X1, Y1, 2, 2, C.k); rect(X1, Y1, 1, 1, C.w); } let px0 = X + Math.cos(a) * r, py0 = Y - Math.sin(a) * r * .8; let q0 = null; for (let j = 0; j <= 14; j++) { const u = j / 14, q1 = [lerp(px0, 322, u), lerp(py0, 26, u) + Math.sin(u * 3.14) * 16]; if (q0) { line(q0[0], q0[1] + 1, q1[0], q1[1] + 1, C.b0); line(...q0, ...q1, C.b3); } q0 = q1; } }
  if (b >= 42.75) for (let i = 0; i < 10; i++) { const a = i * .628, r = 14 + (b - 42.75) * 90 * (.6 + hash(i) * .5); rect(wx + Math.cos(a) * r - 1, wy + Math.sin(a) * r - 1, 3, 3, i % 2 ? C.y3 : C.w); }
  // scalpel, suction
  if (b < 37) { const k = seg(b, 36.05, 36.92), X = lerp(206, 236, k), Y = lerp(62, 142, k) - (b < 36.05 ? (36.05 - b) * 200 : 0); group(() => { poly([[X, Y], [X + 5, Y - 11], [X + 10, Y - 9]], C.w); thick(X + 9, Y - 12, X + 34, Y - 40, 2.2, C.g); thick(X + 9, Y - 13, X + 34, Y - 41, .8, C.w); thick(X + 24, Y - 28, X + 70, Y - 74, 6.5, C.b2); }, C.k); }
  if (b >= 37.1 && b < 38.95) { const k = eo(seg(b, 37.1, 37.3)) * (1 - ei(seg(b, 38.7, 38.95))), X = lerp(360, 272, k), Y = lerp(170, 126, k); group(() => { thick(X, Y, X + 60, Y + 34, 4, C.t3); thick(X + 1, Y - 1, X + 60, Y + 32, 1, C.w); }, C.k); for (let i = 0; i < 8; i++) { const u = (t * 2.4 + i / 8) % 1; disc(X + u * 46, Y + u * 26, 2, C.r2); if (fill > .05) rect(X - 3 - (1 - u) * 26, Y + 6 + hash(i) * 8 * (1 - u), 2, 2, C.r3); } }
  noclip();
  // job list
  const jobs = [['OPEN SAC', 37.05], ['DRAIN', 38.75], ['ARROW OUT', 40.3], ['STITCH', 42.7]]; box(4, 70, 108, 76, C.k); box(5, 71, 106, 74, C.w); box(6, 72, 104, 72, C.n);
  jobs.forEach(([n, T], i) => { const y = 78 + i * 16, now = b < T && (i === 0 || b >= jobs[i - 1][1]); frame(11, y, 9, 9, now ? C.y3 : C.g); text(n, 25, y + 1, b >= T ? C.e2 : now ? C.y3 : C.g); if (b >= T) check(12, y - 1); if (now && Math.floor(t * 5) % 2) rect(14, y + 3, 3, 3, C.y3); });
}

/* ---------- 10 healing ---------- */
function sWard(b, t) {
  const wk = b < 44 ? 0 : clamp(Math.floor((b - 44) * 9) + 1, 1, 8), night = b < 44, dark = night || (wk >> 1) % 2 === 1, up = wk > 3;
  sky(TOP, 120, night ? [C.n, C.n, C.b0] : [C.b3, C.b3, C.w]); for (let x = 0; x < W; x += 20) dith(x, TOP, 10, 107, night ? C.b0 : C.w, .5); rect(0, 118, W, 32, night ? C.D : C.m2); rect(0, 118, W, 2, night ? C.d : C.s3); clip(0, TOP, W, BOT - TOP);
  // window with days running past
  const wx = 238; box(wx, 20, 56, 50, C.k); box(wx + 1, 21, 54, 48, C.w); rect(wx + 4, 24, 48, 42, dark ? C.K : C.b2);
  if (dark) { disc(wx + 36, 37, 7, C.y3); disc(wx + 33, 35, 6, C.K); for (let i = 0; i < 7; i++) px(wx + 7 + hash(i, 1) * 42, 27 + hash(i, 2) * 34, C.w); } else { disc(wx + 36, 37, 7, C.y3); rect(wx + 4, 56, 48, 10, C.e2); }
  rect(wx + 27, 24, 2, 42, C.w); rect(wx + 4, 44, 48, 2, C.w);
  // monitor
  group(() => { box(22, 26, 62, 42, C.d); rect(25, 29, 56, 33, C.k); rect(51, 68, 3, 52, C.g); rect(40, 119, 26, 3, C.g); }, C.k); for (let i = 0; i < 54; i++) { const now = Math.floor(t * 36) % 54, age = (now - i + 54) % 54; if (age > 48) continue; const y = 50 - ecg(t - age / 36) * 15; line(26 + i, y, 26 + i, 50 - ecg(t - (age + 1) / 36) * 15, C.e2); } text('72', 60, 31, C.e2); spr(HP[0], 50, 31 + (squeeze(t) > .4 ? 1 : 0));
  // bed
  const lift = up ? 1 : 0; group(() => { rect(96, 104, 108, 12, C.l); rect(96, 112, 108, 4, C.g); rect(200, 90, 4, 34, C.g); rect(92, 84, 4, 40, C.g); poly(lift ? [[96, 106], [96, 76], [104, 74], [130, 106]] : [[96, 106], [96, 98], [126, 98], [130, 106]], C.w); disc(98, 126, 3, C.k); disc(200, 126, 3, C.k); }, C.k);
  if (up) { group(() => { spr(HEADS.sam, 102, 60); poly([[100, 76], [116, 76], [126, 100], [106, 104]], C.b3); poly([[100, 76], [104, 76], [112, 104], [106, 104]], C.b2); rect(112, 81, 2, 12, C.w); }, C.k); for (let i = 0; i < 4; i++) rect(111 + i, 82 + i * 3, 4, 1, C.r3); group(() => { poly([[120, 96], [198, 98], [198, 110], [112, 110]], C.t1); poly([[120, 96], [198, 98], [198, 100], [118, 100]], C.t2); }, C.k); person(228, 126, { who: 'kai', pose: 'stand', fx: true, arm: [[8, -30], [14, -40 + (Math.floor(t * 6) % 2) * 3]] }); }
  else { group(() => { spr(SAM_LYING, 104, 84); poly([[119, 90], [198, 92], [198, 110], [116, 110]], C.t1); poly([[119, 90], [198, 92], [198, 95], [118, 94]], C.t2); }, C.k); doctor(268, 112, 0, { legs: 17, l: [-16, -14], r: [10, -10], nod: Math.floor(t * 2) % 2 }); group(() => { rect(242, 88, 14, 18, C.w); rect(244, 91, 10, 1, C.g); rect(244, 94, 10, 1, C.g); rect(244, 97, 7, 1, C.g); rect(246, 86, 6, 3, C.d); }, C.k); for (let i = 0; i < 2; i++) { const k = (t * .6 + i * .5) % 1; text('z', 122 + k * 8, 80 - k * 22, night ? C.w : C.d); } }
  const lab = wk ? 'WEEK ' + wk : 'INTENSIVE CARE'; tag(lab, 104, 18, { bg: wk === 8 ? C.e2 : C.y3 }); if (wk) for (let i = 0; i < 8; i++) rect(104 + i * 8, 32, 7, 4, i < wk ? C.e2 : night ? C.d : C.g);
  noclip();
}

/* ---------- 11 clear ---------- */
function sClear(b, t) {
  const cam = 400 + (t - 45 * BAR) * 26; meadow(cam); const G = 124, wave = b > 47 ? 1 : 0, p = step(t, 14) * 8;
  person(136, G, { pose: wave ? 'stand' : 'walk', p, arm: wave ? [[6, -36], [9, -46 + (Math.floor(t * 7) % 2) * 3]] : undefined }); person(174, G, { who: 'kai', pose: wave ? 'stand' : 'walk', p: p + 1.4, fx: wave ? true : false });
  const hp = iconHeart(7, Math.round(squeeze(t) * 2) / 2); spr(hp, 136 - hp.w / 2, G - 72 + Math.round(squeeze(t) * -2));
  const s = 'STAGE CLEAR!'; for (let i = 0; i < s.length; i++) { const k = eb(seg(b, 45 + i * .03, 45.2 + i * .03)); if (s[i] !== ' ') big(s[i], 160 - s.length * 8 + i * 16, lerp(-30, 19, k), { ramp: [C.w, C.y3, C.y2, C.o], out: C.k, sh: C.r1 }); }
  for (let i = 0; i < 34; i++) { const s = t - 45 * BAR - hash(i, 1) * .5; if (s < 0) continue; const x = hash(i, 2) * W + Math.sin(t * 3 + i) * 5, y = (s * (26 + hash(i, 3) * 22) + hash(i, 5) * 40) % 150 + TOP - 6; if (y < 140 && y > TOP) rect(x, y, 2 + (Math.floor(t * 6 + i) % 2), 2, [C.r3, C.y3, C.w, C.b3, C.P][i % 5]); }
  // the three things to remember
  for (const [n, x, T] of [['CALL', 40, 46], ["DON'T PULL", 87, 46.25], ['KEEP STILL', 182, 46.5]]) { const k = eb(seg(b, T, T + .14)); if (b >= T) tag(n, x + 6, lerp(28, 40, k)); }
}
