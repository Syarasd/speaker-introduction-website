// Batu lepas: kumpulan tetap (pool) batu yang terbang, memantul sedikit, menggelinding, lalu menyatu dengan tanah. Tiap batu membawa volume nyata.
export const BEBAS = 0, GERAK = 1, DIAM = 2, TENGGELAM = 3;
export class Kerikil {
  constructor(cfg, n, bumi) {
    this.c = cfg.stones; this.n = n; this.bumi = bumi; this.X = new Float32Array(n * 3); this.V = new Float32Array(n * 3); this.Q = new Float32Array(n * 4); this.O = new Float32Array(n * 3); this.r = new Float32Array(n); this.vol = new Float64Array(n); this.asal = new Float32Array(n); this.segar = new Float32Array(n); this.st = new Uint8Array(n); this.t = new Float32Array(n); this.oy = new Float32Array(n);
    for (let i = 0; i < n; i++) this.Q[i * 4 + 3] = 1; this.p = 0; this.aktif = 0; this.diam = 0; this.tua = 0; this.hilang = 0; this.ganti = 1; this.kena = 0; this.dampak = [0, 0, 0, 0];
    let s = 0; for (let i = 0; i < 4096; i++) s += this.faktor((i + .5) / 4096) ** 3; this.E3 = s / 4096; this.utang = 0;
  }
  faktor(u) { return .45 + 1.75 * u * u * u; }                      // sebaran ukuran: banyak kecil, sedikit besar
  slot() { for (let k = 0; k < 48; k++) { const i = this.p = (this.p + 1) % this.n; if (this.st[i] === BEBAS) return i; } for (let k = 0; k < 400; k++) { const i = this.tua = (this.tua + 1) % this.n; if (this.st[i] === TENGGELAM || this.st[i] === DIAM) return i; } return -1; }
  // batu baru dengan volume padat `vol`; bila pool penuh materialnya langsung menjadi tanah, tak pernah hilang
  lempar(x, y, z, vx, vy, vz, vol, asal, segar = 1, r) {
    const c = this.c, i = this.slot(); if (i < 0) { this.bumi.tabur(x, z, vol, asal, .35, segar * 255); return -1; } const a = this.bumi, k = i * 3; this.X[k] = x; this.X[k + 1] = y; this.X[k + 2] = z; this.V[k] = vx; this.V[k + 1] = vy; this.V[k + 2] = vz; const R = this.c.radius; this.r[i] = Math.min(R[1], Math.max(R[0], r ?? Math.cbrt(vol * 1.12 * .2387) * ((i & 7) < 4 ? c.sizeOne : c.sizeClump))); this.vol[i] = vol; this.asal[i] = asal; this.segar[i] = segar; this.st[i] = GERAK; this.t[i] = 0; this.oy[i] = .35;
    let s = 0; for (let j = 0; j < 4; j++) { const v = a.acak() - .5; this.Q[i * 4 + j] = v; s += v * v; } s = 1 / Math.sqrt(s || 1); for (let j = 0; j < 4; j++) this.Q[i * 4 + j] *= s; for (let j = 0; j < 3; j++) this.O[k + j] = (a.acak() - .5) * 9; this.ganti = 1; return i;
  }
  // pecah volume menjadi beberapa batu berukuran campur; posisi dan kecepatan dari fungsi `asalnya(o)`
  curah(vol, dt, asal, segar, asalnya, laju) {
    if (vol <= 0 && this.utang <= 0) return; this.utang += vol; this.asalU = this.asalU === undefined || this.utang <= vol ? asal : (this.asalU * (this.utang - vol) + asal * vol) / this.utang; const maks = this.n * .45 * dt, vp = Math.max(this.c.parcel, (laju ?? vol) / Math.max(maks, .2)), o = [0, 0, 0, 0, 0, 0]; let n = 0;
    while (this.utang > vp * .5 && n++ < 400) { const f = this.faktor(this.bumi.acak()), v = Math.min(this.utang, vp * f ** 3 / this.E3); asalnya(o); this.lempar(...o, v, this.asalU, segar); this.utang -= v; if (this.utang < 1e-9) this.utang = 0; }
  }
  diUdara() { let s = this.utang; for (let i = 0; i < this.n; i++) if (this.st[i] === GERAK) s += this.vol[i]; return s; }
  langkah(dt) {
    const { X, V, Q, O, r, st, t, bumi, c } = this, e = .14; let aktif = 0, diam = 0, ganti = 0, kena = 0; for (let i = 0; i < this.n; i++) {
      const s = st[i]; if (s === BEBAS) continue; const k = i * 3; if (s === DIAM) { diam++; const h = bumi.tinggi(X[k], X[k + 2]), y = h + r[i] * this.oy[i]; if (this.oy[i] > .12) this.oy[i] = Math.max(.12, this.oy[i] - dt * .5); const d = y - X[k + 1]; if (d > .002 || d < -.002) { if (d < -.6) { st[i] = GERAK; this.vol[i] = 0; t[i] = 0; } else X[k + 1] = y; ganti = 1; } continue; }
      if (s === TENGGELAM) { X[k + 1] -= dt * r[i] * 1.2; t[i] += dt; ganti = 1; if (t[i] > 1.4) { st[i] = BEBAS; X[k + 1] = -1e5; } continue; }
      aktif++; ganti = 1; t[i] += dt; V[k + 1] -= 9.81 * dt; let x = X[k] += V[k] * dt, y = X[k + 1] += V[k + 1] * dt, z = X[k + 2] += V[k + 2] * dt; const h = bumi.tinggi(x, z), dasar = h + r[i] * .35; let w = 1;
      if (y < dasar) {
        const nx0 = (bumi.tinggi(x - e, z) - bumi.tinggi(x + e, z)) / (2 * e), nz0 = (bumi.tinggi(x, z - e) - bumi.tinggi(x, z + e)) / (2 * e), l = 1 / Math.sqrt(nx0 * nx0 + nz0 * nz0 + 1), nx = nx0 * l, ny = l, nz = nz0 * l, vn = V[k] * nx + V[k + 1] * ny + V[k + 2] * nz; X[k + 1] = dasar;
        if (vn < 0) { const kuat = -vn, pantul = kuat > 1.1 ? c.bounce * (.6 + .8 * bumi.acak()) : 0; if (kuat > 1.1) { kena++; if (kuat > 2.2 && bumi.acak() < .25) { const D = this.dampak; D[0] = x; D[1] = h; D[2] = z; D[3] = kuat; } } let a = V[k] - vn * nx, b = V[k + 1] - vn * ny, d = V[k + 2] - vn * nz; const vt = Math.sqrt(a * a + b * b + d * d), rem = Math.min(vt, c.friction * kuat * .55 + (kuat > 1.1 ? 0 : c.roll * 9.81 * ny * dt)), f = vt > 1e-6 ? (vt - rem) / vt : 0; a *= f; b *= f; d *= f; V[k] = a + kuat * pantul * nx; V[k + 1] = b + kuat * pantul * ny; V[k + 2] = d + kuat * pantul * nz; const g = 1 / Math.max(r[i], .05); O[k] = d * g; O[k + 1] *= .9; O[k + 2] = -a * g;
          const v2 = V[k] ** 2 + V[k + 1] ** 2 + V[k + 2] ** 2; if ((pantul === 0 && v2 < c.sleepSpeed ** 2 && Math.hypot(nx0, nz0) < c.roll + .28) || t[i] > 9) { this.tidur(i); continue; } } }
      if (y < h - 60 || !(y === y)) { this.tidur(i); continue; }
      const ox = O[k] * dt * .5, oy = O[k + 1] * dt * .5, oz = O[k + 2] * dt * .5, q = i * 4, a = Q[q], b = Q[q + 1], d = Q[q + 2], g = Q[q + 3]; let A = a + ox * g + oy * d - oz * b, B = b + oy * g + oz * a - ox * d, D = d + oz * g + ox * b - oy * a, G = g - ox * a - oy * b - oz * d; w = 1 / Math.sqrt(A * A + B * B + D * D + G * G); Q[q] = A * w; Q[q + 1] = B * w; Q[q + 2] = D * w; Q[q + 3] = G * w;
    }
    if (diam > this.n * .72) for (let k = 0, m = Math.ceil(this.n * .004); k < this.n && m; k++) { const i = this.tua = (this.tua + 1) % this.n; if (st[i] === DIAM) { st[i] = TENGGELAM; t[i] = 0; m--; } }
    this.aktif = aktif; this.diam = diam; this.kena = kena; if (ganti) this.ganti = 1;
  }
  tidur(i) { const k = i * 3, v = this.vol[i]; if (v > 0) this.bumi.tabur(this.X[k], this.X[k + 2], v, this.asal[i], .14 + Math.cbrt(v) * .8, this.segar[i] * 255); this.vol[i] = 0; this.st[i] = DIAM; this.V[k] = this.V[k + 1] = this.V[k + 2] = 0; }
  // batu diam di jejak bucket: yang tersenggol ikut terlempar (tanpa volume, materialnya sudah dihitung sebagai tanah), yang masuk mulut lenyap ke muatan
  sentuh(atap, sel, v, dalamMulut) { const { X, st } = this; for (let i = 0; i < this.n; i++) { if (st[i] !== DIAM) continue; const k = i * 3, a = atap[sel(X[k], X[k + 2])]; if (a > 1e8 || X[k + 1] < a - .02) continue; if (dalamMulut(X[k], X[k + 1], X[k + 2])) { st[i] = TENGGELAM; this.t[i] = 1.1; } else { st[i] = GERAK; this.t[i] = 0; this.vol[i] = 0; this.V[k] = v[0] * .9; this.V[k + 1] = Math.max(0, v[1]) + .8; this.V[k + 2] = v[2] * .9; } this.ganti = 1; } }
  bersih() { this.st.fill(BEBAS); this.vol.fill(0); this.utang = 0; for (let i = 0; i < this.n; i++) this.X[i * 3 + 1] = -1e5; this.ganti = 1; }
}
