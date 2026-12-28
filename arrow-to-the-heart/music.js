/* ============================================================
   music.js : the sound chip. Two pulse waves, one stepped triangle,
   one noise channel, plus a spare voice for effects. render() writes
   the whole 80 seconds into two arrays of samples; nothing recorded.
   ============================================================ */
const SR = 44100;
const NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const freq = n => typeof n === 'number' ? n : 440 * 2 ** ((NOTE[n.slice(0, -1)] + 12 * +n.slice(-1) - 57) / 12);

/* ---------- the score. Each token is a sixteenth: a note, "." to hold
   it, "-" for silence. One line is one bar. ---------- */
const LEAD = {
  // title: a fanfare, cut off by the arrow
  0: 'C5 . C5 C5 C5 . E5 . G5 . . . E5 . G5 .', 1: 'C6 . . . . . B5 . A5 . . . G5 . . .', 2: '- - - - - - - - - - - - - - - -',
  // Sam's walk: the heart's tune
  3: 'E5 . . G5 . . E5 . C5 . D5 . E5 . . .', 4: 'D5 . . F5 . . D5 . B4 . C5 . D5 . E5 F5',
  // inside: one climbing note for each layer
  // hit: the same tune, gone minor
  10: 'C5 . . E5 . . C5 . A4 . B4 . C5 . . .', 11: 'B4 . . D5 . . B4 . G4 . A4 . B4 . . .',
  12: 'C5 . . E5 . . A5 . G5 . F5 . E5 . . .', 13: 'D5 . C5 . B4 . E5 . A4 . . . . . . .', 14: 'F4 . A4 . C5 . F5 . E5 . . . G#4 . B4 .',
  // squeezed: long falling notes
  15: 'A4 . . . . . . . . . . . B4 . C5 .', 16: 'B4 . . . . . . . . . . . . . . .', 17: 'C5 . . . . . . . . . . . B4 . A4 .', 18: 'A4 . . . . . . . . . . . . . . .', 19: 'F4 . . . . . . . A4 . . . . . . .', 20: 'G#4 . . . . . . . . . . . - - - -',
  // rescue
  24: 'A4 . A4 . C5 . E5 . . . D5 . C5 . D5 .', 25: 'E5 . . . . . D5 . C5 . B4 . G4 . B4 .', 26: 'A4 . . C5 . . E5 . A5 . . . G5 . E5 .', 27: 'F5 . . E5 . . D5 . E5 . . . . . - -',
  28: 'F5 . F5 . A5 . F5 . E5 . E5 . G5 . E5 .', 29: 'D5 . D5 . F5 . D5 . E5 . . . G#5 . B5 .', 30: 'A5 . . . G5 . A5 . C6 . . . A5 . G5 .', 31: 'F5 . . . E5 . F5 . A5 . . . B5 . . .',
  // scan
  32: 'D5 . . . - - - - F5 . . . E5 . D5 .', 33: 'Bb4 . . . - - - - D5 . . . C5 . Bb4 .', 34: 'B4 . . . D5 . . . E5 . . . G#5 . . .',
  // surgery
  35: 'E4 . - E4 G4 . - A4 . . B4 . - - - -', 36: 'E4 . - E4 G4 . - B4 . . A4 . G4 . F#4 .',
  37: 'G4 . . C5 . . E5 . G5 . . . F#5 . E5 .', 38: 'F#5 . . D5 . . F#5 . A5 . . . B5 . . .',
  39: 'B4 . - B4 . . - - C5 . - C5 . . - -', 40: '- - - - D#5 . F#5 . B5 . . . . . . .',
  41: 'E5 . . . B4 . E5 . G5 . . . E5 . G5 .', 42: 'A5 . . . F#5 . A5 . B5 . . . D6 . . .',
  // healing
  43: 'A4 . . . C5 . . . F5 . . . . . E5 .', 44: 'D5 . . . . . F5 . G5 . . . B5 . . .',
  // clear
  45: 'E5 . . G5 . . C6 . B5 . A5 . G5 . . .', 46: 'A5 . F5 . A5 . C6 . B5 . G5 . B5 . D6 .', 47: 'E6 . . . . . . . . . - - - - - -'
};
const HARM = {                                                         // second pulse: chords as fast arpeggios, or a second part
  0: 'E4 . E4 E4 E4 . G4 . C5 . . . G4 . C5 .', 1: 'E5 . . . . . D5 . F5 . . . D5 . . .',
  3: 'C4 G4 E4 G4 C4 G4 E4 G4 A3 E4 C4 E4 A3 E4 C4 E4', 4: 'G3 D4 B3 D4 G3 D4 B3 D4 G3 D4 B3 D4 G3 B3 D4 G4',
  10: 'A3 - E4 - C4 - E4 - A3 - E4 - C4 - E4 -', 11: 'G3 - D4 - B3 - D4 - G3 - D4 - B3 - D4 -', 12: 'A3 - E4 - C4 - E4 - A3 - E4 - C4 - E4 -', 13: 'F3 - A3 - G#3 - B3 - A3 - E4 - C4 - A3 -', 14: 'F3 - C4 - A3 - C4 - E3 - B3 - G#3 - B3 -',
  15: 'A3 C4 E4 C4 A3 C4 E4 C4 A3 C4 E4 C4 A3 C4 E4 C4', 16: 'G#3 B3 E4 B3 G#3 B3 E4 B3 G#3 B3 E4 B3 G#3 B3 E4 B3', 17: 'G3 C4 E4 C4 G3 C4 E4 C4 G3 C4 E4 C4 G3 C4 E4 C4',
  18: 'F#3 A3 D4 A3 F#3 A3 D4 A3 F#3 A3 D4 A3 F#3 A3 D4 A3', 19: 'F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3 F3 A3 C4 A3', 20: 'E3 G#3 B3 G#3 E3 G#3 B3 G#3 E3 G#3 B3 G#3 - - - -',
  24: 'A3 C4 E4 A4 E4 C4 A3 C4 E4 A4 E4 C4 A3 C4 E4 C4', 25: 'C4 E4 G4 C5 G4 E4 C4 E4 G3 B3 D4 G4 D4 B3 G3 B3', 26: 'A3 C4 E4 A4 E4 C4 A3 C4 C4 E4 G4 C5 G4 E4 C4 E4', 27: 'D4 F4 A4 D5 A4 F4 D4 F4 E4 G#4 B4 E5 B4 G#4 E4 G#4',
  28: 'F3 A3 C4 F4 C4 A3 F3 A3 C4 E4 G4 C5 G4 E4 C4 E4', 29: 'D4 F4 A4 D5 A4 F4 D4 F4 E4 G#4 B4 E5 B4 G#4 E4 G#4', 30: 'A3 C4 E4 A4 E4 C4 A3 C4 E4 A4 E4 C4 A3 C4 E4 C4', 31: 'F3 A3 C4 F4 C4 A3 F3 A3 G3 B3 D4 G4 D4 B3 G3 B3',
  32: 'D4 - F4 - A4 - F4 - D4 - F4 - A4 - F4 -', 33: 'Bb3 - D4 - F4 - D4 - Bb3 - D4 - F4 - D4 -', 34: 'E4 - G#4 - B4 - G#4 - E4 - G#4 - B4 - D5 -',
  35: 'B3 - - B3 - - B3 - E4 - - B3 - - G3 -', 36: 'B3 - - B3 - - B3 - E4 - - B3 - - D#4 -', 37: 'C4 E4 G4 E4 C4 E4 G4 E4 C4 E4 G4 E4 C4 E4 G4 E4', 38: 'D4 F#4 A4 F#4 D4 F#4 A4 F#4 D4 F#4 A4 F#4 D4 F#4 A4 F#4',
  39: 'D#4 - - D#4 - - - - E4 - - E4 - - - -', 40: '- - - - B3 D#4 F#4 D#4 B3 D#4 F#4 B4 F#4 D#4 F#4 B4', 41: 'E4 G4 B4 G4 E4 G4 B4 G4 C4 E4 G4 E4 C4 E4 G4 E4', 42: 'D4 F#4 A4 F#4 D4 F#4 A4 F#4 G4 B4 D5 B4 G4 B4 D5 G5',
  43: 'F4 . A4 . C5 . A4 . F4 . A4 . C5 . A4 .', 44: 'D4 . F4 . A4 . F4 . G4 . B4 . D5 . F5 .',
  45: 'C5 G4 E4 G4 C5 G4 E4 G4 E5 C5 G4 C5 E5 C5 G4 C5', 46: 'F4 A4 C5 A4 F4 A4 C5 A4 G4 B4 D5 B4 G4 B4 D5 G5', 47: 'C5 E5 G5 C6 G5 E5 C5 E5 G5 C6 - - - - - -'
};
const BASS = {
  0: 'C3 . C3 C3 C3 . C3 . E3 . . . G3 . . .', 1: 'A2 . . . . . G2 . F2 . . . G2 . . .',
  3: 'C3 . - C3 G2 . C3 . A2 . - A2 E2 . A2 .', 4: 'G2 . - G2 D3 . G2 . G2 . - G2 B2 . D3 .',
  7: 'A1 . . . . . . . . . . . . . . .', 8: 'Bb1 . . . . . . . . . . . . . . .', 9: 'B1 . . . . . . . C2 . . . . . . .',
  10: 'A2 . - - A2 . A2 . E2 . - - G2 . - -', 11: 'G2 . - - G2 . G2 . D2 . - - G2 . - -', 12: 'A2 . - - A2 . A2 . E2 . - - A2 . - -', 13: 'D2 . - D2 E2 . - E2 A2 . - A2 A2 . G2 .', 14: 'F2 . - F2 F2 . F2 . E2 . - E2 E2 . E2 .',
  15: 'A2 . . . - - A2 . A2 . . . - - A2 .', 16: 'G#2 . . . - - G#2 . G#2 . . . - - G#2 .', 17: 'G2 . . . - - G2 . G2 . . . - - G2 .', 18: 'F#2 . . . - - F#2 . F#2 . . . - - F#2 .', 19: 'F2 . . . . . . . F2 . . . . . . .', 20: 'E2 . . . . . . . . . . . . . - -',
  21: 'D2 . . . . . . . . . . . . . . .', 22: 'Eb2 . . . . . . . . . . . . . . .', 23: 'D2 . . . . . . . . . . . - - - -',
  24: 'A2 A2 - A2 A2 A2 - A2 A2 A2 - A2 A2 A2 G2 A2', 25: 'C3 C3 - C3 C3 C3 - C3 G2 G2 - G2 G2 G2 A2 B2', 26: 'A2 A2 - A2 A2 A2 - A2 C3 C3 - C3 C3 C3 B2 C3', 27: 'D3 D3 - D3 D3 D3 - D3 E2 E2 - E2 E2 E2 F#2 G#2',
  28: 'F2 F2 - F2 F2 F2 - F2 C3 C3 - C3 C3 C3 - C3', 29: 'D3 D3 - D3 D3 D3 - D3 E2 E2 - E2 E2 E2 F#2 G#2', 30: 'A2 A2 - A2 A2 A2 - A2 A2 A2 - A2 A2 A2 G2 A2', 31: 'F2 F2 - F2 F2 F2 - F2 G2 G2 - G2 G2 G2 A2 B2',
  32: 'D2 . . . - - D2 . D2 . . . - - - -', 33: 'Bb1 . . . - - Bb1 . Bb1 . . . - - - -', 34: 'E2 . . . E2 . E2 . E2 E2 E2 E2 E2 E2 E2 E2',
  35: 'E2 . - E2 - - G2 . A2 . - A2 - - B2 .', 36: 'E2 . - E2 - - G2 . A2 . - A2 B2 . B2 .', 37: 'C3 . - C3 - - C3 . G2 . - G2 C3 . G2 .', 38: 'D3 . - D3 - - D3 . A2 . - A2 D3 . A2 .',
  39: 'B1 . - - B1 . - - C2 . - - C2 . - -', 40: '- - - - B2 . B2 . B2 . - B2 F#2 . B2 .', 41: 'E2 . - E2 E2 . E2 . C2 . - C2 C2 . G2 .', 42: 'D2 . - D2 D2 . D2 . G2 . - G2 A2 . B2 .',
  43: 'F2 . . . C3 . . . A2 . . . C3 . . .', 44: 'D2 . . . A2 . . . G2 . . . D3 . . .',
  45: 'C3 . - C3 G2 . C3 . E3 . - E3 C3 . G2 .', 46: 'F2 . - F2 F2 . A2 . G2 . - G2 G2 . B2 .', 47: 'C3 . . . G2 . . . C2 . . . . . . .'
};
const DRUM = {                                                         // k kick, s snare, h hat, o open hat, t tom
  0: 'k-hhk-h-k-h-s-s-', 1: 'k-h-s-h-k-h-ssss', 3: 'k-h-s-h-k-k-s-h-', 4: 'k-h-s-h-k-k-s-hh',
  8: '----h-------h---', 9: '----h-------h-hh',
  10: 'k-h-s-h-hkh-s-h-', 11: 'k-h-s-h-hkh-s-h-', 12: 'k-h-s-h-hkh-s-h-', 13: 'k-h-s-h-k-h-s-hh', 14: 'k-h-s-h-k-s-sshh',
  15: 'k-----h-----h---', 16: 'k-----h-----h---', 17: 'k-----------h---', 18: 'k---------------',
  24: 'khhkshhkkhhhshhk', 25: 'khhkshhkkhhhshss', 26: 'khhkshhkkhhhshhk', 27: 'khhkshhkkhkhssss', 28: 'khhkshhkkhhhshhk', 29: 'khhkshhkkhkhssss', 30: 'khhkshhkkhhhshhk', 31: 'khhkshhkkhkhssss',
  32: 'k-h---h-k-h---h-', 33: 'k-h---h-k-h---h-', 34: 'k-h-h-h-k-hhshss', 35: 'k-hks-h-k-hks-hh', 36: 'k-hks-h-k-hks-ss', 37: 'k-hks-h-k-hks-hh', 38: 'k-hks-h-k-hks-ss',
  39: 'k-------k-------', 40: '----k-h-s-h-k-s-', 41: 'k-hks-h-k-hks-hh', 42: 'k-hks-h-k-hks-ss', 43: '--h---h---h---h-', 44: '--h---h---h-h-hh', 45: 'k-hks-hkk-hks-hh', 46: 'k-hks-hkk-hkssss', 47: 'k---s-s-k-------'
};

/* ---------- voices ---------- */
function blep(p, d) { if (p < d) { p /= d; return p + p - p * p - 1; } if (p > 1 - d) { p = (p - 1) / d; return p * p + p + p + 1; } return 0; }

function renderSong() {
  const N = Math.round(LENGTH * SR), bus = { m: [new Float32Array(N), new Float32Array(N)], f: [new Float32Array(N), new Float32Array(N)] };
  /* pulse wave. duty .125 thin, .25 classic, .5 hollow */
  function pulse(b, t, len, f0, vol, o = {}) {
    let i0 = Math.round(t * SR), n = Math.round(len * SR), ph = 0, duty = o.duty ?? .25; const pan = o.pan || 0, L = bus[b][0], R = bus[b][1], gl = vol * (1 - Math.max(0, pan)), gr = vol * (1 + Math.min(0, pan));
    const rel = Math.min(n, Math.round((o.rel ?? .012) * SR));
    for (let i = 0; i < n && i0 + i < N; i++) {
      const s = i / SR; if (i0 + i < 0) continue;
      let f = f0; if (o.to) f = f0 * (o.to / f0) ** (i / n);
      if (o.vib && s > .16) f *= 1 + .007 * Math.sin(s * 2 * Math.PI * 6);
      if (o.arp) f *= 2 ** (o.arp[Math.floor(s * 30) % o.arp.length] / 12);
      const d = f / SR; ph += d; if (ph >= 1) ph -= 1;
      let v = (ph < duty ? 1 : -1) + blep(ph, d) - blep((ph + 1 - duty) % 1, d) + (1 - 2 * duty);
      // volume moves in sixteen steps, as the chip's did
      let e = o.dec ? Math.exp(-s / o.dec) * (1 - (o.sus || 0)) + (o.sus || 0) : 1; e = Math.ceil(e * 15) / 15;
      if (i < 60) e *= i / 60; if (n - i < rel) e *= (n - i) / rel;
      v *= e; L[i0 + i] += v * gl; R[i0 + i] += v * gr;
    }
  }
  /* triangle in sixteen steps: that is the grit in the bass */
  function tri(b, t, len, f0, vol, o = {}) {
    const i0 = Math.round(t * SR), n = Math.round(len * SR); let ph = 0;
    for (let i = 0; i < n && i0 + i < N; i++) {
      const s = i / SR, f = o.to ? o.to + (f0 - o.to) * Math.exp(-s / (o.fall || .03)) : f0; ph += f / SR; if (ph >= 1) ph -= 1;
      let v = Math.round((ph < .5 ? ph * 4 - 1 : 3 - ph * 4) * 7.5) / 7.5, e = o.dec ? Math.exp(-s / o.dec) : 1;
      if (i < 40) e *= i / 40; if (n - i < 300) e *= (n - i) / 300;
      bus[b][0][i0 + i] += v * e * vol; bus[b][1][i0 + i] += v * e * vol;
    }
  }
  /* noise from a 15-bit shift register; short = the metallic loop */
  function noise(b, t, len, rate, vol, o = {}) {
    const i0 = Math.round(t * SR), n = Math.round(len * SR), pan = o.pan || 0; let r = 1, a = 0, v = 1, lp = 0;
    for (let i = 0; i < n && i0 + i < N; i++) {
      const s = i / SR; a += (o.to ? rate * (o.to / rate) ** (i / n) : rate) / SR;
      while (a >= 1) { a -= 1; const f = (r ^ r >> (o.short ? 6 : 1)) & 1; r = r >> 1 | f << 14; v = r & 1 ? 1 : -1; }
      let e = o.dec ? Math.exp(-s / o.dec) : 1; if (o.swell) e = Math.sin(Math.PI * Math.min(1, i / n)) ** 1.5; if (o.rise) e = (i / n) ** 2; e = Math.ceil(e * 15) / 15; if (n - i < 200) e *= (n - i) / 200;
      lp += (v - lp) * .75;
      if (i0 + i >= 0) { bus[b][0][i0 + i] += lp * e * vol * (1 - Math.max(0, pan)); bus[b][1][i0 + i] += lp * e * vol * (1 + Math.min(0, pan)); }
    }
  }
  const S16 = Q / 4, T = bar => bar * BAR;
  function track(score, fn) {
    for (const bar in score) {
      const tk = score[bar].trim().split(/\s+/); if (tk.length !== 16) throw new Error('bar ' + bar + ' has ' + tk.length + ' steps: ' + score[bar]);
      for (let i = 0; i < 16; i++) if (NOTE[tk[i].slice(0, -1)] !== undefined) { let n = 1; while (i + n < 16 && tk[i + n] === '.') n++; fn(T(+bar) + i * S16, n * S16, freq(tk[i]), +bar); }
    }
  }
  const quiet = b => b >= 43 && b < 45 ? .75 : 1;
  track(LEAD, (t, l, f, b) => {
    const soft = b >= 15 && b < 21 || b >= 43 && b < 45, o = { duty: soft ? .5 : .25, dec: soft ? .5 : .22, sus: .45, vib: l > .3, pan: -.15 }, v = (soft ? .13 : .155) * quiet(b);
    pulse('m', t, l * .94, f, v, o); if (b < 47) pulse('m', t + S16 * 3, l * .8, f, v * .22, { ...o, pan: .6 });
  });
  track(HARM, (t, l, f, b) => pulse('m', t, l * (b >= 43 && b < 45 ? .95 : .8), f, (b >= 24 && b < 32 ? .062 : .072), { duty: .125, dec: .12, sus: .25, pan: .3 }));
  track(BASS, (t, l, f, b) => tri('m', t, l * .9, f, b >= 21 && b < 24 || b >= 7 && b < 10 ? .24 : .27));
  for (const b in DRUM) [...DRUM[b]].forEach((c, i) => {
    const t = T(+b) + i * S16;
    if (c === 'k') { tri('m', t, .13, 210, .36, { to: 45, fall: .022, dec: .08 }); noise('m', t, .02, 9000, .07, { dec: .008 }); }
    if (c === 's') { noise('m', t, .16, 15000, .17, { dec: .05 }); tri('m', t, .06, 260, .16, { to: 140, dec: .03 }); }
    if (c === 'h') noise('m', t, .04, 40000, .05, { dec: .012, pan: .25 });
    if (c === 'o') noise('m', t, .14, 40000, .05, { dec: .05, pan: .25 });
  });
  // slow motion: a held shimmer under the arrow's way in
  for (let i = 0; i < 48; i++) pulse('m', T(7) + i * S16, S16 * .7, freq(['A3', 'C4', 'E4', 'D#4'][i % 4]) * (i > 31 ? 2 ** (2 / 12) : i > 15 ? 2 ** (1 / 12) : 1), .035 + i * .0006, { duty: .125, dec: .06, pan: i % 2 ? .5 : -.5 });

  /* ---------- effects ---------- */
  const blip = (t, n, v = .12, l = .07, o = {}) => pulse('f', t, l, freq(n), v, { duty: .5, dec: .06, sus: .2, ...o });
  // the heart itself: lub-dub
  for (const b of BEATS) {
    const br = b.t / BAR; if (br >= 2 && br < 2.4) continue;
    const v = curve([[0, .3], [2, .3], [2.5, .5], [3, .16], [6, .16], [6.05, .55], [10, .5], [10.05, .34], [15, .36], [17, .55], [21, .46], [23, .3], [24, .2], [32, .2], [35, .2], [43, .2], [45, .2], [46.9, .3], [47.4, .75]], br);
    tri('f', b.t, .13, 118, v, { to: 42, fall: .03, dec: .075 }); tri('f', b.t + Math.min(.15, b.gap * .34), .1, 135, v * .55, { to: 55, fall: .02, dec: .05 });
  }
  // title
  noise('f', T(1.62), BAR * .38, 3000, .16, { to: 26000, rise: 1 });
  function thunk(t, v = 1) { noise('f', t, .5, 14000, .34 * v, { to: 900, dec: .12 }); tri('f', t, .4, 170, .6 * v, { to: 34, fall: .05, dec: .16 }); pulse('f', t, .3, 1200, .1 * v, { to: 90, duty: .5, dec: .12 }); }
  thunk(T(2)); for (let i = 0; i < 9; i++) pulse('f', T(2) + .05 + i * .045, .04, 330 + (i % 2) * 60, .07 * (1 - i / 9), { duty: .125 });    // shaft wobbling
  ['G4', 'F#4', 'F4', 'E4'].forEach((n, i) => pulse('f', T(2.25) + i * .11, .1, freq(n), .1, { duty: .25 }));
  blip(T(2.75), 'C6', .13, .08); blip(T(2.75) + .08, 'G6', .13, .2, { dec: .1 });
  // walk, alert, arrow, hit
  for (let i = 0; i < 8; i++) noise('f', T(3) + i * Q + Q / 2, .03, 4000, .035, { dec: .012 });
  blip(T(5), 'B5', .16, .06); blip(T(5) + .07, 'E6', .16, .22, { dec: .14 });
  noise('f', T(5.36), T(.64), 2200, .24, { to: 20000, rise: 1, pan: -.5 }); pulse('f', T(5.36), T(.64), 220, .05, { to: 1500, duty: .125, pan: -.4 });
  thunk(T(6), 1.25); noise('f', T(6), 1.1, 8000, .26, { to: 500, dec: .3 }); pulse('f', T(6) + .1, 1.4, 3520, .028, { duty: .5, dec: .5 });
  // each layer
  LAYER_T.forEach((b, i) => { noise('f', T(b), .1, 6000 - i * 600, .2, { dec: .03 }); pulse('f', T(b), .16, freq(['A4', 'Bb4', 'C5', 'Eb5', 'F#5'][i]), .15, { duty: .5, dec: .07, sus: .15 }); });
  thunk(T(LAYER_T[4]), .8);
  // blood filling the sac, then the squeeze
  for (let i = 0; i < 26; i++) { const t = T(15.1 + i * .2), f = 170 + i * 9 + hash(i, 3) * 90; pulse('f', t, .06, f, .055, { to: f * 1.9, duty: .5, pan: hash(i) - .5 }); }
  for (const b of [17, 17.5, 18, 18.5, 19, 19.5, 20, 20.5]) pulse('f', T(b), .22, 95, .1, { to: 58, duty: .5, dec: .12 });
  // shock: the alarm nobody wants
  for (const b of [21, 21.5, 22, 22.5, 23]) { pulse('f', T(b), .13, 988, .075, { duty: .5 }); pulse('f', T(b) + .16, .13, 740, .075, { duty: .5 }); }
  // step 1 phone, step 2 wrong, step 3 right
  thunk(T(24), .5);
  for (const b of [24.5, 25, 25.5]) for (let i = 0; i < 8; i++) pulse('f', T(b) + i * .035, .034, i % 2 ? 1319 : 1047, .075, { duty: .5, pan: .3 });
  for (const b of [27, 27.12]) pulse('f', T(b), b > 27.05 ? .42 : .15, 98, .24, { duty: .5 }); noise('f', T(27), .15, 5000, .15, { dec: .05 });
  for (const b of [28.5, 28.75]) noise('f', T(b), .1, 2600, .16, { dec: .04 }); blip(T(29.25), 'E6', .12, .08); blip(T(29.25) + .08, 'A6', .12, .24, { dec: .12 });
  // siren
  for (let i = 0; i < 8; i++) { const t = T(30) + i * Q; pulse('f', t, Q * .96, i % 2 ? 659 : 880, .06, { duty: .5, pan: curve([[0, -.7], [8, .7]], i) }); }
  // scanner ping, monitor beeps
  for (const b of [32, 33, 34]) { const f = b === 34 ? 1976 : 1760; pulse('f', T(b), .5, f, .09, { duty: .5, dec: .1 }); pulse('f', T(b) + .16, .4, f, .035, { duty: .5, dec: .1, pan: .6 }); }
  for (const b of BEATS) { const br = b.t / BAR; if (br >= 35 && br < 45) pulse('f', b.t, .05, 1319, br < 43 ? .035 : .05, { duty: .5, pan: .5 }); }
  // surgery: cut, drain, pull, plug, four stitches
  noise('f', T(36), T(.9), 9000, .09, { to: 24000, swell: 1 }); blip(T(37), 'G5', .1); blip(T(37) + .07, 'C6', .1, .15);
  noise('f', T(37.1), T(1.5), 2400, .1, { to: 5200, swell: 1, pan: .5 }); for (let i = 0; i < 14; i++) pulse('f', T(37.1 + i * .11), .05, 420 - i * 14, .045, { to: 240, duty: .5, pan: .5 });
  for (let i = 0; i < 8; i++) pulse('f', T(37.4 + i * .17), .06, 260 * 2 ** (i * 2 / 12), .06, { duty: .25 });
  pulse('f', T(39.4), T(.6), 110, .07, { to: 330, duty: .125 });
  noise('f', T(40), .25, 3000, .3, { to: 26000, dec: .1 }); pulse('f', T(40), .22, 240, .16, { to: 1800, duty: .25 });
  noise('f', T(40.05), T(.2), 7000, .12, { dec: .16 }); tri('f', T(40.25), .16, 320, .5, { to: 110, fall: .02, dec: .07 }); blip(T(40.25), 'B4', .12, .1);
  ['E5', 'G5', 'A5', 'B5'].forEach((n, i) => { const t = T(41 + i * .5); noise('f', t - .07, .07, 12000, .07, { to: 30000 }); blip(t, n, .15, .09, { duty: .25 }); blip(t + .09, n, .1, .12, { duty: .125 }); });
  ['G5', 'B5', 'D6', 'G6'].forEach((n, i) => blip(T(42.75) + i * .06, n, .11, .1));
  // weeks ticking by
  for (let i = 0; i < 8; i++) blip(T(44) + i * BAR / 9, i === 7 ? 'G6' : 'C6', .07, .04, { duty: .125 });
  // clear
  noise('f', T(45), .8, 20000, .12, { dec: .22 }); [0, 1, 2].forEach(i => { blip(T(46 + i * .25), 'C6', .1, .06); blip(T(46 + i * .25) + .06, 'E6', .1, .12); });
  noise('f', T(47), 1, 22000, .12, { dec: .28 });

  /* ---------- mix ---------- */
  const out = [new Float32Array(N), new Float32Array(N)]; let peak = 0;
  for (let c = 0; c < 2; c++) {
    let a = 0, b = 0, hx = 0, hy = 0; const M = bus.m[c], F = bus.f[c];
    for (let i = 0; i < N; i++) {
      const br = i / SR / BAR;
      let m = M[i];
      // as the sac fills the music goes under water
      const cut = br > 15 && br < 24 ? curve([[15, 12000], [17, 3200], [19, 900], [21, 520], [23.9, 420], [24, 16000]], br) : 16000, k = 1 - Math.exp(-2 * Math.PI * cut / SR);
      a += (m - a) * k; b += (a - b) * k; m = b;
      const x = m + F[i], y = x - hx + .9965 * hy; hx = x; hy = y;         // no rumble below 25 Hz
      const s = Math.tanh(y * 1.25); out[c][i] = s; peak = Math.max(peak, Math.abs(s));
    }
  }
  const fadeN = Math.round(.12 * SR), g = .72 / peak;
  for (const o of out) for (let i = 0; i < N; i++) o[i] *= g * (N - i < fadeN ? (N - i) / fadeN : 1);
  return out;
}
function toWav([L, R]) {
  const n = L.length, b = new DataView(new ArrayBuffer(44 + n * 4)), s = (o, x) => [...x].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); b.setUint32(4, 36 + n * 4, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 2, true); b.setUint32(24, SR, true); b.setUint32(28, SR * 4, true); b.setUint16(32, 4, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) { b.setInt16(44 + i * 4, Math.round(L[i] * 32767), true); b.setInt16(46 + i * 4, Math.round(R[i] * 32767), true); }
  return b.buffer;
}
