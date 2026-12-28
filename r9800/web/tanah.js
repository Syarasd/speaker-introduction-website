// Tanah: potongan 4 x 4 m yang dimuat saat dibutuhkan, tanpa batas bawah. Murni JavaScript, jalan juga di Node untuk uji.
// Tiap sel menyimpan tanah asli (B, tinggi muka padat) dan kerikil gembur di atasnya (M, tebal setara padat; S, faktor kembang).
// Tinggi muka H = B + M * S. Semua pemindahan memakai volume setara padat, jadi neraca material tepat.
export const W = 1024, MASK = W - 1, SH = 10, K = 32, KS = 5, NK = W / K, NS = NK * NK;
const rad = d => d * Math.PI / 180, clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// ---------------------------------------------------------------- derau nilai berulang 256 x 256; dua skala tak sebanding dipadu supaya tak terlihat berulang
const NT = new Float32Array(65536); { let s = 98001; for (let i = 0; i < 65536; i++) { s = Math.imul(s ^ s >>> 15, 2246822519) + 1013904223 | 0; NT[i] = ((s ^ s >>> 13) >>> 0) / 4294967296; } }
export function derau(x, z) { const i = Math.floor(x), j = Math.floor(z); let a = x - i, b = z - j; a *= a * (3 - 2 * a); b *= b * (3 - 2 * b); const i0 = i & 255, i1 = (i + 1) & 255, j0 = (j & 255) << 8, j1 = ((j + 1) & 255) << 8; const p = NT[j0 | i0], q = NT[j0 | i1], r = NT[j1 | i0], s = NT[j1 | i1]; return p + (q - p) * a + (r - p + (p - q - r + s) * a) * b; }
export const derau2 = (x, z) => .6 * derau(x, z) + .4 * derau(x * 1.6180 - z * .7265 + 31.7, x * .7265 + z * 1.6180 - 11.3);

const TETANGGA = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1]];
export class Bumi {
  constructor(cfg, dasar, benih = 7) {
    const g = this.g = cfg.ground, n = W * W; this.C = g.cell; this.A = g.cell * g.cell; this.dasar = dasar;
    for (const k of ['H', 'B', 'M', 'S', 'O', 'V']) this[k] = new Float32Array(n); this.F = new Uint8Array(n); this.L = new Uint8Array(n); this.R = new Int8Array(n); this.E = new Uint8Array(n);   // E kekerasan awal (setara kedalaman, 0,2 m); F segar (basah), L asal lapisan x 64, R relief jejak track (5 mm, hanya rupa)
    this.atap = new Float32Array(n).fill(1e9); this.tutup = [];
    this.tx = new Int32Array(NS).fill(1e9); this.tz = new Int32Array(NS).fill(1e9);              // alamat dunia tiap slot
    this.ubah = new Uint8Array(NS); this.gpu = new Uint8Array(NS); this.bangun = new Int16Array(NS); this.gerakL = new Uint8Array(NS); this.curam = new Float32Array(NS); this.kali = new Float32Array(NS);
    this.a0 = new Float64Array(NS); this.simpan = new Map(); this.cx = 0; this.cz = 0; this.waktu = 0; this.s = benih; this.putar = 0; this.pk = 0;
    this.tanL = Math.tan(rad(g.reposeLoose)); this.kembang = 1 + g.swell; this.lapis = g.layers; this.tS = g.layers.map(l => Math.tan(rad(l.stand))); this.tP = g.layers.map(l => Math.tan(rad(l.long)));
    this.hidup = 0; this.o = { bank: 0, gaya: 0, asal: 0 }; this.keluar = 0; this.masuk = 0;
  }
  acak() { let t = this.s += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }

  // ---------------------------------------------------------------- potongan
  pusat(x, z, semua) {                 // jendela 128 m mengikuti mesin; potongan yang keluar disimpan, yang masuk dimuat atau dibuat
    this.cx = Math.floor(x / (K * this.C)); this.cz = Math.floor(z / (K * this.C)); return this.alir(semua ? NS : 3);
  }
  alir(maks) {
    const h = NK / 2, { cx, cz } = this; let n = 0;
    // telusuri slot berputar supaya biayanya kecil saat tak ada yang berubah
    for (let k = 0; k < NS && n < maks; k++) { const s = (this.pk + k) % NS, sx = s % NK, sz = (s / NK) | 0, x = cx - h + ((sx - (cx - h)) % NK + NK) % NK, z = cz - h + ((sz - (cz - h)) % NK + NK) % NK; if (this.tx[s] !== x || this.tz[s] !== z) { this.lepas(s); this.muat(s, x, z); n++; if (n >= maks) { this.pk = s; } } }
    return n;
  }
  kunci(x, z) { return x * 67108864 + z; }
  lepas(s) { if (this.ubah[s]) this.simpan.set(this.kunci(this.tx[s], this.tz[s]), this.salin(s)); this.ubah[s] = 0; }
  salin(s) { const o = { x: this.tx[s], z: this.tz[s], a0: this.a0[s], B: new Float32Array(1024), M: new Float32Array(1024), S: new Float32Array(1024), F: new Uint8Array(1024), L: new Uint8Array(1024), R: new Int8Array(1024) }, i0 = (s % NK) * K, j0 = ((s / NK) | 0) * K; for (let j = 0; j < K; j++) { const q = (j0 + j) << SH | i0; for (const k of ['B', 'M', 'S', 'F', 'L', 'R']) o[k].set(this[k].subarray(q, q + K), j * K); } return o; }
  muat(s, x, z) {
    this.tx[s] = x; this.tz[s] = z; const i0 = (s % NK) * K, j0 = ((s / NK) | 0) * K, a = this.simpan.get(this.kunci(x, z)), { H, B, M, S, F, L, R, O } = this; this.dasar.isi(x, z, O, i0, j0, M, S, L, W, this.E); { const V = this.V, e = K * this.C, g = (a, b) => 1 + .7 * (derau2((x + a) * e * .043, (z + b) * e * .043) - .5), p = g(0, 0), r = g(1, 0), s_ = g(0, 1), t = g(1, 1); for (let j = 0; j < K; j++) for (let i = 0, q = (j0 + j) << SH | i0; i < K; i++, q++) { const a = i / K, b = j / K; V[q] = (p * (1 - a) + r * a) * (1 - b) + (s_ * (1 - a) + t * a) * b; } }
    let a0 = 0; for (let j = 0; j < K; j++) for (let i = 0, q = (j0 + j) << SH | i0; i < K; i++, q++) a0 += Math.fround(O[q] - M[q] * S[q]) + M[q]; this.a0[s] = a0;
    for (let j = 0; j < K; j++) { const q = (j0 + j) << SH | i0; if (a) for (const k of ['B', 'M', 'S', 'F', 'L', 'R']) this[k].set(a[k].subarray(j * K, j * K + K), q); else { F.fill(0, q, q + K); R.fill(0, q, q + K); for (let i = q; i < q + K; i++) B[i] = O[i] - M[i] * S[i]; } for (let i = q; i < q + K; i++) H[i] = B[i] + M[i] * S[i]; }
    this.ubah[s] = a ? 1 : 0; if (a) this.simpan.delete(this.kunci(x, z)); this.gpu[s] = 1; this.bangun[s] = a ? 30 : 0; this.curam[s] = a ? 1 : 0; this.kali[s] = this.waktu;
  }
  siap(q) { const s = this.slot(q); return this.tx[s] !== 1e9; }
  slot(q) { return ((q >> SH) >> KS) * NK + ((q & MASK) >> KS); }
  sel(x, z) { return (Math.round(z / this.C) & MASK) << SH | (Math.round(x / this.C) & MASK); }
  dalam(x, z, tepi = 3) { const h = (NK / 2 - tepi / 4) * K * this.C, mx = this.cx * K * this.C, mz = this.cz * K * this.C; return Math.abs(x - mx) < h && Math.abs(z - mz) < h; }
  tinggi(x, z) { if (!this.dalam(x, z, 0)) return this.jauh(x, z); const u = x / this.C, v = z / this.C, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, H = this.H, r0 = (j & MASK) << SH, r1 = ((j + 1) & MASK) << SH, i0 = i & MASK, i1 = (i + 1) & MASK; return (H[r0 | i0] * (1 - a) + H[r0 | i1] * a) * (1 - b) + (H[r1 | i0] * (1 - a) + H[r1 | i1] * a) * b; }
  jauh(x, z) { const cx = Math.floor(x / (K * this.C)), cz = Math.floor(z / (K * this.C)), a = this.simpan.get(this.kunci(cx, cz)); if (!a) return this.dasar.tinggi(x, z); const i = clamp(Math.floor(x / this.C) - cx * K, 0, K - 1), j = clamp(Math.floor(z / this.C) - cz * K, 0, K - 1), q = j * K + i; return a.B[q] + a.M[q] * a.S[q]; }
  sentuh(q, n = 45) { const s = this.slot(q); this.ubah[s] = 1; this.gpu[s] = 1; if (this.bangun[s] < n) this.bangun[s] = n; }

  // ---------------------------------------------------------------- lapisan menurut kedalaman; berlanjut terus dengan ragam alami
  koordinat(d, x, z) { return this.lapisDi(d, 1 + .7 * (derau2(x * .043, z * .043) - .5)); }
  lapisSel(q) { return this.lapisDi(this.dalamnya(q), this.V[q]); }
  lapisDi(d, n) {                      // 0 kerikil kering, 1 lembap, 2 berlempung, 3 berbatu; pecahan = peralihan. n = ragam tebal lapisan setempat
    const t0 = this.lapis[0].to * n, t1 = this.lapis[1].to * n, t2 = this.lapis[2].to * n; if (d < t0 - .25) return 0; if (d < t0 + .25) return (d - t0 + .25) * 2; if (d < t1 - .6) return 1; if (d < t1 + .6) return 1 + (d - t1 + .6) / 1.2; if (d < t2 - 1.2) return 2; if (d < t2 + 1.2) return 2 + (d - t2 + 1.2) / 2.4; return 3;
  }
  nilai(k, l) { const i = Math.min(l | 0, 2), f = l - i, a = this.lapis; return a[i][k] + (a[i + 1][k] - a[i][k]) * f; }
  dalamnya(q) { return this.O[q] - this.B[q] + this.E[q] * .2; }
  keras(q, x, z) { const d = this.dalamnya(q), l = this.lapisDi(d, this.V[q]); return this.nilai('cut', l) * (.78 + .44 * derau2(d * .31 + x * .05, z * .05 + 7)); }

  // ---------------------------------------------------------------- ambil dan taruh; volume setara padat (m)
  ambil(q, dh, x, z) {                 // turunkan muka sebesar dh: gembur dulu, lalu tanah asli. Hasil di this.o
    const { B, M, S, H, L } = this, t = M[q] * S[q], o = this.o; let bank = 0, gaya = 0, asal = 0;
    if (t > 0) { const e = dh < t ? dh / S[q] : M[q]; M[q] -= e; if (M[q] < 1e-6) M[q] = 0; bank = e; gaya = e * this.g.looseCut; asal = e * L[q]; dh -= e * S[q]; }
    if (dh > 1e-7) { const k = this.keras(q, x, z), l = this.lapisSel(q), b0 = B[q]; B[q] = b0 - dh; dh = b0 - B[q]; bank += dh; gaya += dh * k; asal += dh * l * 64; this.F[q] = 255; }
    H[q] = B[q] + M[q] * S[q]; this.R[q] = 0; o.bank = bank; o.gaya = gaya; o.asal = asal; this.keluar += bank; return bank;
  }
  taruh(q, bank, asal, segar = 200) {  // tambah kerikil gembur
    const { B, M, S, H, F, L } = this, m = M[q], t = m + bank; if (bank <= 0) return; S[q] = (m * S[q] + bank * this.kembang) / t; L[q] = (m * L[q] + bank * asal) / t; const w = Math.min(1, bank / .02); F[q] += (segar - F[q]) * w; M[q] = t; H[q] = B[q] + t * S[q]; this.R[q] *= 1 - w; this.masuk += bank;
  }
  tabur(x, z, vol, asal, r = .3, segar = 200) {                             // taruh volume (m3 padat) di sekitar titik; di luar jendela langsung ke simpanan
    if (!this.dalam(x, z, 1)) return this.taburJauh(x, z, vol, asal); const C = this.C, n = Math.max(1, Math.round(r / C)), i0 = Math.round(x / C), j0 = Math.round(z / C); let s = 0; for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) { const w = 1.05 - Math.hypot(a, b) / (n + .5); if (w > 0) s += w; }
    const k = vol / this.A / s; let sisa = 0; for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) { const w = 1.05 - Math.hypot(a, b) / (n + .5); if (w <= 0) continue; const q = ((j0 + b) & MASK) << SH | ((i0 + a) & MASK); if (this.H[q] + k * w * this.kembang > this.atap[q]) { sisa += k * w; continue; } this.taruh(q, k * w, asal, segar); }
    if (sisa > 0) { const q = (j0 & MASK) << SH | (i0 & MASK); this.taruh(q, sisa, asal, segar); } this.sentuhKotak(i0 - n, j0 - n, i0 + n, j0 + n);
  }
  sentuhKotak(i0, j0, i1, j1) { for (let j = j0 >> KS; j <= j1 >> KS; j++) for (let i = i0 >> KS; i <= i1 >> KS; i++) { const s = (j & (NK - 1)) * NK + (i & (NK - 1)); this.ubah[s] = 1; this.gpu[s] = 1; if (this.bangun[s] < 45) this.bangun[s] = 45; } }
  taburJauh(x, z, vol, asal) {
    const C = this.C, cx = Math.floor(x / (K * C)), cz = Math.floor(z / (K * C)), k = this.kunci(cx, cz); let a = this.simpan.get(k); if (!a) { const O = new Float32Array(1024), M = new Float32Array(1024), S = new Float32Array(1024), L = new Uint8Array(1024); this.dasar.isi(cx, cz, O, 0, 0, M, S, L, K); const B = O.map((o, i) => o - M[i] * S[i]); let a0 = 0; for (let i = 0; i < 1024; i++) a0 += B[i] + M[i]; a = { x: cx, z: cz, a0, B, M, S, F: new Uint8Array(1024), L, R: new Int8Array(1024) }; this.simpan.set(k, a); }
    const i = clamp(Math.floor(x / C) - cx * K, 1, K - 2), j = clamp(Math.floor(z / C) - cz * K, 1, K - 2), e = vol / this.A / 9; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const q = (j + v) * K + i + u; a.S[q] = (a.M[q] * a.S[q] + e * this.kembang) / (a.M[q] + e); a.M[q] += e; a.L[q] = asal; a.F[q] = 150; } a.jml = undefined; this.masuk += vol / this.A;
  }

  // ---------------------------------------------------------------- longsor
  pindah(hi, lo, dist, x, z) {         // satu pasang sel; kembalikan 1 bila ada yang bergerak
    const { H, B, M, S, atap } = this, g = this.g, d = H[hi] - H[lo], lim = this.tanL * dist; if (d <= lim) return 0; const t = M[hi] * S[hi], ruang = atap[lo] - H[lo]; if (ruang <= 1e-4) return 0;
    let gerak = 0; if (t > 1e-5) { let f = (d - lim) * g.settleRate; if (f > t) f = t; if (f > ruang) f = ruang; if (f > 2e-5) { this.geser = 1; const b = f / S[hi], m = M[lo], n = m + b; S[lo] = (m * S[lo] + b * this.kembang) / n; this.L[lo] = (m * this.L[lo] + b * this.L[hi]) / n; if (b > .003 || m < .01) this.F[lo] = this.F[hi] > this.F[lo] ? this.F[hi] : this.F[lo]; M[hi] = t - f < 1e-6 ? 0 : M[hi] - b; M[lo] = t - f < 1e-6 ? m + (t / S[hi]) : n; H[hi] = B[hi] + M[hi] * S[hi]; H[lo] = B[lo] + M[lo] * S[lo]; if (this.R[lo]) this.R[lo] = 0; if (this.R[hi]) this.R[hi] = 0; gerak = f > 1.2e-3 ? 1 : 0; } if (t > f + .02) return gerak; }
    // muka tanah asli: runtuh seketika di atas sudut `stand`; di atas `long` hanya dicatat, runtuh kemudian (lapuk)
    const c = B[hi] - H[lo]; if (c <= .8 * dist) return gerak; const l = this.lapisSel(hi), i = l < 3 ? l | 0 : 2, w = l - i, ts = (this.tS[i] + (this.tS[i + 1] - this.tS[i]) * w) * dist, tp = (this.tP[i] + (this.tP[i + 1] - this.tP[i]) * w) * dist;
    if (c > ts) { const e = Math.min((c - ts) * .5, .3); this.lepaskan(hi, e, l); this.geser = 1; return 1; } if (c > tp) this.adaCuram = 1; return gerak;
  }
  lepaskan(q, e, l) { const { B, M, S, H } = this, m = M[q], b0 = B[q]; B[q] = b0 - e; e = b0 - B[q]; if (e <= 0) return; S[q] = (m * S[q] + e * this.kembang) / (m + e); this.L[q] = (m * this.L[q] + e * l * 64) / (m + e); M[q] = m + e; H[q] = B[q] + M[q] * S[q]; this.F[q] = 230; this.R[q] = 0; }
  longsor(dt) {
    this.waktu += dt; this.hidup = 0; const { H, bangun, gpu, ubah } = this, C = this.C, D = C * Math.SQRT2, lx = this.tanL * C, ld = this.tanL * D, h = NK / 2;
    let kerja = 0; const mulai = this.awalS || 0; for (let k = 0; k < NS; k++) {          // longsoran besar dikerjakan bergiliran supaya permainan tak pernah macet
      const s = (mulai + k) % NS; if (bangun[s] <= 0) continue; if (++kerja > this.g.maxChunks) { this.awalS = s; this.hidup = kerja; break; } const x0 = this.tx[s], z0 = this.tz[s]; if (Math.abs(x0 - this.cx + .5) > h - 2 || Math.abs(z0 - this.cz + .5) > h - 2) { bangun[s] = 0; continue; } bangun[s]--; this.hidup++; const i0 = (s % NK) * K, j0 = ((s / NK) | 0) * K; let gerak = 0; this.adaCuram = 0; this.geser = 0;
      const lewat = this.gerakL[s] ? this.g.settlePasses : 1; for (let p = 0; p < lewat; p++) { const balik = (this.putar + p) & 1; for (let jj = 0; jj < K; jj++) { const j = balik ? K - 1 - jj : jj, r = (j0 + j) << SH, r1 = ((j0 + j + 1) & MASK) << SH, wz = (z0 * K + j) * C; for (let ii = 0; ii < K; ii++) { const i = balik ? K - 1 - ii : ii, q = r | (i0 + i), h0 = H[q], e = (i0 + i + 1) & MASK, w = (i0 + i - 1) & MASK, qe = r | e, qs = r1 | (i0 + i), a = r1 | e, b = r1 | w;
        let d = h0 - H[qe]; if (d > lx) gerak += this.pindah(q, qe, C, (x0 * K + i) * C, wz); else if (-d > lx) gerak += this.pindah(qe, q, C, (x0 * K + i) * C, wz);
        d = H[q] - H[qs]; if (d > lx) gerak += this.pindah(q, qs, C, (x0 * K + i) * C, wz); else if (-d > lx) gerak += this.pindah(qs, q, C, (x0 * K + i) * C, wz);
        d = H[q] - H[a]; if (d > ld) gerak += this.pindah(q, a, D, (x0 * K + i) * C, wz); else if (-d > ld) gerak += this.pindah(a, q, D, (x0 * K + i) * C, wz);
        d = H[q] - H[b]; if (d > ld) gerak += this.pindah(q, b, D, (x0 * K + i) * C, wz); else if (-d > ld) gerak += this.pindah(b, q, D, (x0 * K + i) * C, wz); } } }
      this.curam[s] = this.adaCuram; this.gerakL[s] = gerak ? 1 : 0; if (this.geser) { const sx = s % NK, sz = (s / NK) | 0; ubah[s] = 1; if (!bangun[s]) gpu[s] = 1; for (const [a, b] of TETANGGA) { const t = ((sz + b) & (NK - 1)) * NK + ((sx + a) & (NK - 1)); ubah[t] = 1; } }          // sekecil apa pun, tanah yang menyeberang tetap dihitung dan disimpan
      if (gerak) { const sx = s % NK, sz = (s / NK) | 0; bangun[s] = Math.max(bangun[s], 20); gpu[s] = 1; ubah[s] = 1; for (const [a, b] of TETANGGA) { const t = ((sz + b) & (NK - 1)) * NK + ((sx + a) & (NK - 1)); gpu[t] = 1; ubah[t] = 1; if (bangun[t] < 8) bangun[t] = 8; } }
    }
    this.putar++; this.lapuk(); this.kering();
  }
  lapuk() {                            // satu potongan curam per langkah: peluang runtuh sebanding lamanya berdiri
    const n = NS; for (let t = 0; t < 40; t++) { const s = this.pl = ((this.pl || 0) + 1) % n; if (!this.curam[s] || this.tx[s] === 1e9) continue; const dt = Math.min(this.waktu - this.kali[s], 30); if (dt < .4) continue; this.kali[s] = this.waktu; const i0 = (s % NK) * K, j0 = ((s / NK) | 0) * K, C = this.C, { H, B } = this; let masih = 0;
      for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) { const q = (j0 + j) << SH | (i0 + i); let lo = q; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = ((j0 + j + b) & MASK) << SH | ((i0 + i + a) & MASK); if (H[k] < H[lo]) lo = k; } if (lo === q) continue; const c = B[q] - H[lo]; if (c < .8 * C) continue; const x = (this.tx[s] * K + i) * C, z = (this.tz[s] * K + j) * C, l = this.lapisSel(q), tp = Math.tan(rad(this.nilai('long', l))) * C; if (c <= tp) continue; masih = 1;
        if (this.acak() < dt / this.nilai('hold', l) * .12) { const e0 = this.g.slab[0] + (this.g.slab[1] - this.g.slab[0]) * this.acak(), n = 1 + (this.acak() * 5 | 0); for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) { if (a * a + b * b > n * n + 1) continue; const k = ((j0 + j + b) & MASK) << SH | ((i0 + i + a) & MASK), e = Math.min(e0, B[k] - H[lo]); if (e > .02) { this.lepaskan(k, e, l); this.sentuh(k, 60); } } } }
      this.curam[s] = masih; return; }
  }
  kering() { const s = this.pd = ((this.pd || 0) + 1) % NS; if (!this.ubah[s]) return; const n = Math.max(1, Math.round(255 * NS / 60 / this.g.dryTime)), i0 = (s % NK) * K, j0 = ((s / NK) | 0) * K, F = this.F; let ada = 0; for (let j = 0; j < K; j++) for (let i = 0, q = (j0 + j) << SH | i0; i < K; i++, q++) if (F[q]) { F[q] = F[q] > n ? F[q] - n : 0; ada = 1; } if (ada) this.gpu[s] = 1; }

  // ---------------------------------------------------------------- bucket sebagai tutup sementara: tanah tak bisa longsor menembus baja
  bukaTutup() { for (const q of this.tutup) this.atap[q] = 1e9; this.tutup.length = 0; }

  // ---------------------------------------------------------------- pemeriksaan: jumlahkan ulang seluruh tanah yang berubah terhadap keadaan awal (m3 padat)
  audit() {
    let v = 0; const { B, M } = this;
    for (let s = 0; s < NS; s++) if (this.ubah[s]) { const i0 = (s % NK) * K, j0 = ((s / NK) | 0) * K; let a = 0; for (let j = 0; j < K; j++) for (let i = 0, q = (j0 + j) << SH | i0; i < K; i++, q++) a += B[q] + M[q]; v += a - this.a0[s]; }
    for (const c of this.simpan.values()) { if (c.jml === undefined) { let a = 0; for (let i = 0; i < 1024; i++) a += c.B[i] + c.M[i]; c.jml = a; } v += c.jml - c.a0; } return v * this.A;
  }
  pulihkan() { this.simpan.clear(); for (let s = 0; s < NS; s++) { this.ubah[s] = 0; this.tx[s] = 1e9; } this.bukaTutup(); this.keluar = this.masuk = 0; this.alir(NS); }
}

// Medan datar untuk uji
export class DasarRata { constructor(h = 0) { this.h = h; } tinggi() { return this.h; } asli() { return this.h; } isi(cx, cz, O, i0, j0, M, S, L, lebar = W) { for (let j = 0; j < K; j++) { const q = (j0 + j) * lebar + i0; O.fill(this.h, q, q + K); M.fill(0, q, q + K); S.fill(1, q, q + K); L.fill(0, q, q + K); } } }
