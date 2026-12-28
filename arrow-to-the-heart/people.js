/* ============================================================
   people.js : Sam, Sam's friend, the medics, hands and props
   ============================================================ */
const SKIN = { H: C.K, h: C.m1, S: C.s2, L: C.s3, s: C.s1, k: C.k, w: C.w, m: C.s0 };
const HEAD_ROWS = [
  '....HHHHHHH.....', '..HHHhHHHhHHH...', '.HHhHHHhHHHHHH..', '.HHHHHHHHHHhHHH.', 'HHhHHhHHHHHHHSS.', 'HHHHHHHHSSSSSLS.', 'HHHhHHSSSSSSLLS.', 'HHHHHsSSSSwkSwkS',
  '.HHsSsSSSSwkSwkS', '.HHssSSSSSSSSSSS', '..HHsSSSSSSSSSS.', '....sSSSSmmmmS..', '....ssSSSSSSSS..', '.....sssSSSS....', '......sssS......', '......sssS......'];
const mapRows = (rows, m) => spriteFrom(rows, m);
const KAI = { H: C.y1, h: C.y2, S: C.s3, L: C.r5, s: C.s2, k: C.k, w: C.w, m: C.r1 };
const shut = HEAD_ROWS.map((r, i) => i === 7 ? 'HHHHHsSSSSSSSSSS' : i === 8 ? '.HHsSsSSSSkkSkkS' : r);
const HEADS = {
  sam: mapRows(HEAD_ROWS, SKIN), samShut: mapRows(shut, SKIN), kai: mapRows(HEAD_ROWS, KAI),
  samOw: mapRows(HEAD_ROWS.map((r, i) => i === 7 ? 'HHHHHsSSSSkSSkSS' : i === 8 ? '.HHsSsSSSSSkSSkS' : i === 11 ? '....sSSSSmwwmS..' : i === 12 ? '....ssSSSmmmmS..' : r), SKIN)
};
/* a quarter turn: face to the sky */
const layBack = s => { const d = canvas(s.h, s.w); for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) d.d[(s.w - 1 - x) * s.h + y] = s.d[y * s.w + x]; return d; };
const SAM_LYING = layBack(HEADS.samShut);

const TOPS = { sam: [C.y1, C.y2, C.y3], kai: [C.t0, C.t1, C.t2] };
/* x,y = the ground under their feet */
function person(x, y, o = {}) {
  const who = o.who || 'sam', F = o.fx ? -1 : 1, [t0, t1, t2] = TOPS[who], p = o.p || 0, pose = o.pose || 'stand', back = C.D, front = C.d;
  const X = a => x + a * F, r = (a, b, w, h, c) => rect(F > 0 ? x + a : x - a - w, y + b, w, h, c);
  const limb = (a, r1, c) => { for (let i = 1; i < a.length; i++) thick(X(a[i - 1][0]), y + a[i - 1][1], X(a[i][0]), y + a[i][1], r1, c); };
  group(() => {
    if (pose === 'kneel') {
      limb([[-1, -13], [7, -13], [6, -2]], 2.6, front); limb([[-2, -12], [-1, -3], [-10, -2]], 2.6, back); r(4, -3, 8, 3, C.w);
      r(-6, -30, 13, 18, t1); r(-6, -30, 3, 18, t0); r(4, -29, 3, 8, t2);
      spr(HEADS[who], F > 0 ? x - 7 : x - 9, y - 46, { fx: F < 0 });
      if (o.arm) limb([[1, -26], ...o.arm], 2.1, t2), disc(X(o.arm[o.arm.length - 1][0]), y + o.arm[o.arm.length - 1][1], 2, who === 'kai' ? C.s3 : C.s2);
      return;
    }
    const w = pose === 'walk', a = w ? Math.sin(p) : 0, b = w ? Math.sin(p + Math.PI) : 0, bob = w ? Math.round(Math.abs(Math.sin(p)) * 1.4) : 0, hit = pose === 'hit';
    const leg = (s, c, lift) => { const fx = hit ? (lift ? 9 : 3) : s * 8, up = w ? Math.max(0, -Math.cos(p + (lift ? Math.PI : 0))) * 4 * (Math.abs(s) < .95 ? 1 : 0) : 0; limb([[0, -17 + bob], [fx * .5 + (w ? 1.5 : 0), -9 - up * .5], [fx, -3 - up]], 2.6, c); r(fx - 3, -3 - up, 8, 3, C.w); r(fx - 3, -1 - up, 8, 1, C.r2); };
    const lean = hit ? -5 : 0;
    // far arm
    if (hit) limb([[-3, -30], [4, -34], [11, -37]], 2, t0); else limb([[0, -30 + bob], [-a * 5, -23 + bob], [-a * 8 + 2, -18 + bob]], 2, t0);
    leg(b, back, 1); leg(a, front, 0);
    r(-7 + lean * .6, -34 + bob, 14, 11, t1); r(-7 + lean * .25, -24 + bob, 14, 9, t1); r(-7 + lean * .6, -34 + bob, 3, 11, t0); r(-7 + lean * .25, -24 + bob, 3, 9, t0); r(3 + lean * .6, -33 + bob, 3, 9, t2); r(-6, -16 + bob, 12, 2, t0);
    r(-9 + lean, -36 + bob, 7, 5, t0);                                                   // hood
    const face = HEADS[o.face || who]; spr(face, F > 0 ? x - 8 + lean * 1.4 : x - 8 - lean * 1.4, y - 50 + bob + (hit ? 2 : 0), { fx: F < 0 });
    if (o.arm) limb([[0, -30 + bob], ...o.arm], 2.2, t2), disc(X(o.arm[o.arm.length - 1][0]), y + o.arm[o.arm.length - 1][1], 2.2, who === 'kai' ? C.s3 : C.s2);
    else { const h = hit ? [[-3, -30], [-12, -33], [-18, -39]] : [[0, -30 + bob], [a * 5 - 1, -23 + bob], [a * 8 + 2, -18 + bob]]; limb(h, 2.2, t2); disc(X(h[2][0]), y + h[2][1], 2, who === 'kai' ? C.s3 : C.s2); }
  }, C.k);
}
/* flat on the ground, head to the left */
function lying(x, y, o = {}) {
  group(() => {
    spr(SAM_LYING, x, y - 16);
    rect(x + 15, y - 13, 24, 12, C.y2); rect(x + 15, y - 13, 24, 2, C.y3); rect(x + 15, y - 4, 24, 3, C.y1); rect(x + 13, y - 11, 4, 9, C.y1);
    rect(x + 39, y - 11, 22, 9, C.d); rect(x + 39, y - 5, 22, 3, C.D); rect(x + 61, y - 13, 5, 11, C.w); rect(x + 64, y - 13, 2, 11, C.r2);
    thick(x + 20, y - 4, x + 34, y - 3, 2.2, C.y3); disc(x + 36, y - 3, 2, C.s2);
  }, C.k);
}

/* ---------- medics, from the front ---------- */
const DOC = ['...tttttttt...', '..tTTTttttttt..', '.tTttttttttttt.', '.tttttttttttttt', '.ttttttttttttt.', '.hSSSSSSSSSSSh.', '.SSkkSSSSSkkSS.', '.SSkwSSSSSkwSS.', '.SSSSSSSSSSSSS.', '.MMMMMMMMMMMMM.', '.MWWMMMMMMMMMM.', '..MMMMMMMMMMM..', '..mMMMMMMMMMm..', '...mMMMMMMMm...', '....sSSSSSs....'];
const medic = (S, s, h, t, T) => spriteFrom(DOC, { t, T, S, s, h, k: C.k, w: C.w, M: C.t3, W: C.w, m: C.t2 });
const MEDICS = [medic(C.s3, C.s2, C.y0, C.t1, C.t2), medic(C.s1, C.s0, C.k, C.b1, C.b2), medic(C.s2, C.s1, C.m0, C.t1, C.t2)];
function doctor(x, y, i, o = {}) {                                     // x,y = middle of the waist
  const c = i === 1 ? [C.b0, C.b1, C.b2] : [C.t0, C.t1, C.t2];
  group(() => {
    if (o.legs) for (const s of [-9, 2]) { rect(x + s, y - 1, 8, o.legs, s < 0 ? c[0] : c[1]); rect(x + s - 1, y - 1 + o.legs, 10, 4, C.w); }
    rect(x - 13, y - 28, 26, 28, c[1]); rect(x - 13, y - 28, 4, 28, c[0]); rect(x + 7, y - 27, 4, 12, c[2]); poly([[x - 4, y - 28], [x + 4, y - 28], [x, y - 21]], c[0]);
    const L = o.l || [-14, -6], R = o.r || [14, -6];
    thick(x - 12, y - 24, x + (L[0] - 12) / 2 - 2, y + L[1] / 2 - 8, 3, c[1]); thick(x + (L[0] - 12) / 2 - 2, y + L[1] / 2 - 8, x + L[0], y + L[1], 2.6, c[1]); disc(x + L[0], y + L[1], 3, C.b3);
    thick(x + 12, y - 24, x + (R[0] + 12) / 2 + 2, y + R[1] / 2 - 8, 3, c[2]); thick(x + (R[0] + 12) / 2 + 2, y + R[1] / 2 - 8, x + R[0], y + R[1], 2.6, c[2]); disc(x + R[0], y + R[1], 3, C.b3);
    spr(MEDICS[i], x - 7, y - 43 + (o.nod || 0));
  }, C.k);
}

/* ---------- a big fist round something upright, and flat hands ---------- */
const HANDS = {};
function fist(x, y, skin, sleeve) {                                    // x,y = where the shaft passes
  const key = 'f' + skin[2] + sleeve[1]; if (!HANDS[key]) {
    const s = canvas(230, 90);
    solid(s, tubeDepth([[54, 30], [240, 52]], 17), 17, sleeve); solid(s, tubeDepth([[36, 30], [58, 32]], 17), 16, skin, { out: skin[0] });
    [6, 18, 30, 42].forEach((yy, i) => solid(s, tubeDepth([[13 + (i === 3 ? 3 : i === 0 ? 2 : 0), yy + 7], [36, yy + 6]], 6.7), 6.5, skin, { out: skin[0] }));
    solid(s, tubeDepth([[50, 14], [36, 5], [20, 5]], 6), 6, skin, { out: skin[0], lift: .06 }); HANDS[key] = s;
  }
  spr(HANDS[key], x - 20, y - 30);
}
function palm(x, y, skin, sleeve, fx) {                                // pressing down; x,y = fingertips
  const key = 'p' + skin[2] + sleeve[1]; if (!HANDS[key]) {
    const s = canvas(200, 180), up = 100;
    solid(s, tubeDepth([[62, 42 + up], [200, -66 + up]], 15), 15, sleeve); solid(s, tubeDepth([[46, 54 + up], [66, 40 + up]], 14), 14, skin, { out: skin[0] });
    solid(s, tubeDepth([[52, 46 + up], [36, 42 + up]], 5.4), 5.4, skin, { out: skin[0] });
    [0, 1, 2, 3].forEach(i => solid(s, tubeDepth([[46 + i * 2, 54 + i * 4 + up], [16 + i * 4, 60 + i * 5 + up]], 5.4), 5.2, skin, { out: skin[0] })); HANDS[key] = s;
  }
  const s = HANDS[key]; spr(s, fx ? x - s.w + 12 : x - 12, y - 166, { fx });
}
const SKIN_R = [C.s0, C.s1, C.s2, C.s2, C.s3, C.r5], PALE_R = [C.s0, C.s2, C.s2, C.s3, C.r5, C.w], GLOVE = [C.b0, C.b1, C.b2, C.b2, C.b3, C.w], TEAL_R = [C.t0, C.t0, C.t1, C.t1, C.t2, C.t3], WHITE_R = [C.d, C.g, C.l, C.l, C.w, C.w], YEL_R = [C.y0, C.y1, C.y1, C.y2, C.y2, C.y3], GREY_R = [C.D, C.d, C.g, C.g, C.l, C.w];

const cached = {}; const once = (k, f) => cached[k] || (cached[k] = f());
