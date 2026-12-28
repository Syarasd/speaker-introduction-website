/* ============================================================
   timeline.js : when everything happens. Picture, music and
   captions all read the clock from here.

   144 beats a minute, 48 bars = 80 seconds exactly. A resting heart
   of 72 beats lands on every second beat of the music, and the
   injured heart's 144 on every one, so the pulse is the drummer.
   ============================================================ */
const BPM = 144, Q = 60 / BPM, BAR = Q * 4, BARS = 48, LENGTH = BARS * BAR;

/* [first bar, last bar, caption line 1, line 2] */
const CAPTIONS = [
  [3.1, 5, 'This is Sam. Heart rate: 72.', 'Everything is normal.'],
  [5.4, 7, 'Then a stray arrow hits', 'the chest.'],
  [7.2, 10, 'It slips between two ribs, through', "the heart's sac, into the muscle."],
  [10, 12.5, 'The right ventricle sits in front,', 'so it is hit most often.'],
  [12.5, 15, 'The heart keeps beating. The arrow', 'twitches with every beat.'],
  [15, 17, 'Blood leaks into the tight sac', 'around the heart.'],
  [17, 19, "The sac can't stretch fast enough.", 'The heart gets squeezed.'],
  [19, 21, "This is tamponade. The heart can't", "fill, so it can't pump."],
  [21, 24, 'Blood pressure crashes. The brain', 'runs short of oxygen. Shock sets in.'],
  [24, 26, 'Step 1: Call emergency services.', 'Right away.'],
  [26, 28, 'Step 2: Do NOT pull the arrow out.', 'It may be plugging the hole.'],
  [28, 30, 'Step 3: Keep it still. Press around', 'the arrow, never on it.'],
  [30, 32, 'Most victims never reach hospital.', 'Every minute counts.'],
  [32, 35, 'Ultrasound shows blood around', 'the heart. Straight to surgery!'],
  [35, 37, 'Surgeons open the chest,', 'then the tight sac.'],
  [37, 39, 'The trapped blood drains away.', 'The heart can fill again!'],
  [39, 41, 'The arrow comes out. A finger', 'plugs the hole.'],
  [41, 43, 'Stitches close it, often while', 'the heart is still beating.'],
  [43, 45, 'Then intensive care, scans, and', 'weeks of healing.'],
  [45, 46.9, "Sam's heart beats on, 72 a minute,", 'just like before.'],
  [46.9, 48, 'A cartoon for learning,', 'not medical advice.']
];

/* every heartbeat, in quarter notes: [from, to, gap] */
const BEATS = [];
for (const [a, b, g] of [[0, 24, 2], [24, 66, 1.5], [66, 150, 1], [150, 168, 1.5], [168, 192, 2]]) for (let q = a; q < b; q += g) BEATS.push({ t: q * Q, gap: g * Q, rate: Math.round(BPM / g) });
/* how strongly it squeezes, by bar */
const POWER = [[0, 1], [6, 1], [15, .9], [19, .45], [23.5, .2], [24, .3], [35, .3], [37, .35], [38.6, .8], [43, .9], [45, 1]];
function beatAt(t) { let i = 0; while (i + 1 < BEATS.length && BEATS[i + 1].t <= t) i++; return BEATS[i]; }
function squeeze(t) { const s = t - beatAt(t).t; return s < .07 ? s / .07 : clamp(1 - (s - .07) / .26); }
/* the trace on the monitor: little bump, sharp spike, soft bump */
function ecg(t) {
  if (t < 0) return 0;
  const bt = beatAt(t), s = t - bt.t, nx = bt.t + bt.gap - t, g = (d, w) => Math.exp(-(d * d) / (w * w));
  return g(s - .03, .012) * 1 - g(s - .058, .014) * .32 - g(s - .005, .01) * .15 + g(s - .2, .035) * .26 + g(nx - .07, .02) * .16;
}
const PRESSURE = [[0, 120], [6, 120], [6.4, 104], [10, 98], [15, 94], [21, 66], [23.6, 52], [30, 50], [35, 56], [37.2, 58], [39, 98], [40.1, 92], [43, 108], [45, 120], [48, 120]];
const HEALTH = [[0, 5], [6, 5], [6.05, 4], [12, 3.5], [17, 3], [19, 2], [22, 1], [24, .5], [33, .5], [34, 1], [37.2, 1], [38, 2], [39, 2.5], [41, 3], [42.6, 4], [44, 4.5], [45.6, 5]];
/* bars at which the arrow tip meets skin, muscle, ribs, sac, heart */
const LAYER_T = [7.25, 7.75, 8.25, 8.75, 9.25];
