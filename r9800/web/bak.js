// Bucket: badan cembung yang disapu di antara dua langkah untuk memotong tanah, dan muatan sebagai permukaan butiran di dalamnya.
// Koordinat lokal bucket: x maju, y atas (pose gambar), z kanan; asal di pin bucket. Volume dalam m3 setara padat kecuali disebut lain.
import { MASK, SH } from './tanah.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, rad = d => d * Math.PI / 180;

// kontur luar dari gigi ke tumit, lalu kotak engsel dan bibir belakang
export const PROFIL = [[-.70, 4.47], [-1.30, 3.86], [-2.24, 3.12], [-2.89, 2.48], [-3.37, 1.67], [-3.42, .80], [-3.25, -.02], [-2.62, -.71], [-1.61, -.94], [-.32, -.49], [-.07, -.12], [-.15, .82]];
const BIBIR = [-1.16, 3.98];                                  // ujung pelat bibir di antara gigi
const SISI = [[-.15, .82], [-.68, 1.46], [-1.17, 2.40], [-1.23, 3.12], [-1.30, 3.86]];                  // tepi atas pelat samping
export const HW = 2.36, HWD = 2.27, GIGI = .772, NU = 14, NW = 20;

function cembung(P) { const p = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1]), x = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), h = []; for (const L of [p, [...p].reverse()]) { const s = h.length; for (const q of L) { while (h.length >= s + 2 && x(h.at(-2), h.at(-1), q) <= 0) h.pop(); h.push(q); } h.pop(); } return h; }
function sisi(P) { const h = cembung(P), o = []; h.forEach((a, i) => { const b = h[(i + 1) % h.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; o.push(n[0], n[1], n[0] * a[0] + n[1] * a[1]); }); return new Float64Array(o); }

// matriks 3x4 baris: [r00 r01 r02 tx r10 r11 r12 ty r20 r21 r22 tz]
export const kali = (M, p, o) => { const [x, y, z] = p; o[0] = M[0] * x + M[1] * y + M[2] * z + M[3]; o[1] = M[4] * x + M[5] * y + M[6] * z + M[7]; o[2] = M[8] * x + M[9] * y + M[10] * z + M[11]; return o; };

export class Bak {
  constructor(cfg) {
    this.cfg = cfg; this.hG = sisi(PROFIL); this.hB = sisi([BIBIR, ...PROFIL.slice(1)]); this.tepi = [PROFIL[0], PROFIL[3], PROFIL[5], PROFIL[8], PROFIL[10]];
    // sumbu mulut: dari bibir belakang ke bibir depan (t) dan keluar (n)
    const a = SISI[0], b = SISI.at(-1), U = Math.hypot(b[0] - a[0], b[1] - a[1]); this.U = U; this.a = a; this.t = [(b[0] - a[0]) / U, (b[1] - a[1]) / U]; this.n = [this.t[1], -this.t[0]]; this.du = U / NU; this.dw = 2 * HWD / NW; this.dA = this.du * this.dw;
    // kedalaman lantai di bawah garis mulut (kulit dalam 9 cm dari kontur luar) dan tinggi tepi pelat samping
    const inti = sisi(PROFIL.slice(0, 11)); this.D = new Float64Array(NU); this.tepiS = new Float64Array(NU);
    for (let i = 0; i < NU; i++) { const p = this.uv((i + .5) * this.du, 0); let d = 9; for (let k = 0; k < inti.length; k += 3) { const e = -(inti[k] * this.n[0] + inti[k + 1] * this.n[1]), c = inti[k + 2] - .09 - inti[k] * p[0] - inti[k + 1] * p[1]; if (e > 1e-6) d = Math.min(d, c / e); } this.D[i] = Math.max(d, .05); let s = -9; for (let k = 0; k < SISI.length - 1; k++) { const f = q => [(q[0] - a[0]) * this.t[0] + (q[1] - a[1]) * this.t[1], (q[0] - a[0]) * this.n[0] + (q[1] - a[1]) * this.n[1]], p0 = f(SISI[k]), p1 = f(SISI[k + 1]), u = (i + .5) * this.du; if (u >= p0[0] - 1e-6 && u <= p1[0] + 1e-6) s = p0[1] + (p1[1] - p0[1]) * (u - p0[0]) / Math.max(p1[0] - p0[0], 1e-6); } this.tepiS[i] = s > -9 ? s : 0; }
    // volume resmi (47,5 m3 menggunung) dicapai dengan menskala luas sel; bentuk muatannya tetap menurut bucket
    let v = 0; const P = this.puncak(1); for (const t of P) v += t; this.pas = cfg.load.capacity / (v * this.dA); this.dA *= this.pas; this.T = new Float64Array(NU * NW); this.asal = new Float64Array(NU * NW).fill(0); this.isiB = new Float64Array(NU * NW); this.isiA = new Float64Array(NU * NW); this.keluarB = new Float64Array(NU * NW); this.k = 1 + cfg.ground.swell;
    this.pd = new Float64Array(3); this.up = [0, 1, 0]; this.acc = [0, 0, 0]; this.vp = null; this.vB = [0, 0, 0]; this.vol = { gali: 0, dorong: 0, gaya: 0, gayaD: 0 }; this.debit = 0; this.dorong = [];
  }
  // tebal muatan penuh dengan lereng `f` x sudut diam di semua tepi
  puncak(f) { const tb = Math.tan(rad(this.cfg.load.repose * f)), P = new Float64Array(NU * NW); for (let i = 0; i < NU; i++) for (let j = 0; j < NW; j++) { const e = Math.min((j + .5) * this.dw, (NW - j - .5) * this.dw, (i + .5) * this.du + .16, (NU - i - .5) * this.du); P[i * NW + j] = Math.max(0, this.D[i] + this.tepiS[i] + e * tb); } return P; }
  uv(u, s) { return [this.a[0] + this.t[0] * u + this.n[0] * s, this.a[1] + this.t[1] * u + this.n[1] * s]; }
  muatan() { let s = 0; for (const v of this.T) s += v; return s * this.dA / this.k; }          // m3 padat
  gembur() { return this.muatan() * this.k; }                                                   // m3 gembur
  ton() { return this.gembur() * this.cfg.load.density; }
  pecahan() { return this.gembur() / this.cfg.load.capacity; }
  kosongkan() { this.T.fill(0); this.isiB.fill(0); this.keluarB.fill(0); this.vp = null; }

  // rentang tegak (y0, y1) badan bucket di kolom x, z; hasil di this.r0, this.r1
  kolom(h, q0, q1, q2, ex, ey, ez) { let a = -1e9, b = 1e9; for (let k = 0; k < h.length; k += 3) { const e = h[k] * ex + h[k + 1] * ey, c = h[k + 2] - h[k] * q0 - h[k + 1] * q1; if (e > 1e-7) { const y = c / e; if (y < b) b = y; } else if (e < -1e-7) { const y = c / e; if (y > a) a = y; } else if (c < 0) return false; } if (ez > 1e-5) { b = Math.min(b, (HW - q2) / ez); a = Math.max(a, (-HW - q2) / ez); } else if (ez < -1e-5) { b = Math.min(b, (-HW - q2) / ez); a = Math.max(a, (HW - q2) / ez); } else if (q2 > HW || q2 < -HW) return false; this.r0 = a; this.r1 = b; return b - a > .02; }
  kotak(M) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y0 = 1e9; const o = [0, 0, 0]; for (const p of PROFIL) for (const s of [-HW, HW]) { kali(M, [p[0], p[1], s], o); if (o[0] < x0) x0 = o[0]; if (o[0] > x1) x1 = o[0]; if (o[2] < z0) z0 = o[2]; if (o[2] > z1) z1 = o[2]; if (o[1] < y0) y0 = o[1]; } return [x0, x1, z0, z1, y0]; }

  // Potong tanah yang dilewati badan bucket dari Mp ke M. Yang masuk lewat mulut menjadi muatan, yang tersenggol kulit didorong ke luar.
  sapu(bumi, Mp, M, dtSub) {
    const C = bumi.C, [x0, x1, z0, z1] = this.kotak(M), i0 = Math.ceil(x0 / C), i1 = Math.floor(x1 / C), j0 = Math.ceil(z0 / C), j1 = Math.floor(z1 / C), ex = M[4], ey = M[5], ez = M[6], { H, atap, tutup } = bumi, v = this.vol, A = bumi.A; bumi.bukaTutup(); if (!bumi.dalam((x0 + x1) / 2, (z0 + z1) / 2, 8)) return;
    let ada = false; const dor = this.dorong; dor.length = 0;
    for (let j = j0; j <= j1; j++) { const z = j * C, r = (j & MASK) << SH; for (let i = i0; i <= i1; i++) {
      const x = i * C, q = r | (i & MASK), px = x - M[3], py = -M[7], pz = z - M[11], q0 = M[0] * px + M[4] * py + M[8] * pz, q1 = M[1] * px + M[5] * py + M[9] * pz, q2 = M[2] * px + M[6] * py + M[10] * pz;
      const w = q2 + H[q] * ez, f = w / GIGI + .5, gigi = Math.abs(f - Math.floor(f) - .5) < .27; if (!this.kolom(gigi ? this.hG : this.hB, q0, q1, q2, ex, ey, ez)) continue; const y0 = this.r0, h = H[q]; if (y0 > h + 1.5) continue; atap[q] = Math.max(y0, h); tutup.push(q);
      if (h <= y0 + 1e-4) continue; const atas = Math.min(h, this.r1), dh = atas - y0; if (dh <= 1e-4) continue;
      // di mana titik tengah potongan ini satu langkah lalu, dilihat dari bucket?
      const ym = (atas + y0) / 2, ax = x - Mp[3], ay = ym - Mp[7], az = z - Mp[11], p0 = Mp[0] * ax + Mp[4] * ay + Mp[8] * az, p1 = Mp[1] * ax + Mp[5] * ay + Mp[9] * az, p2 = Mp[2] * ax + Mp[6] * ay + Mp[10] * az, s = (p0 - this.a[0]) * this.n[0] + (p1 - this.a[1]) * this.n[1];
      const b = bumi.ambil(q, dh, x, z), o = bumi.o; atap[q] = y0; ada = true;
      if (s > -.12 && p2 < HW + .02 && p2 > -HW - .02) { const c0 = q0 + ym * ex, c1 = q1 + ym * ey, c2 = q2 + ym * ez, u = (c0 - this.a[0]) * this.t[0] + (c1 - this.a[1]) * this.t[1], iu = clamp(u / this.du | 0, 0, NU - 1), iw = clamp((c2 + HWD) / this.dw | 0, 0, NW - 1), k = iu * NW + iw; this.isiB[k] += b * A; this.isiA[k] += o.asal * A; v.gali += b * A; v.gaya += o.gaya * A; }
      else { dor.push(x, z, b * A, o.asal / Math.max(b, 1e-9), ym); v.dorong += b * A; v.gayaD += o.gaya * A; }
    } }
    if (ada) bumi.sentuhKotak(i0 - 1, j0 - 1, i1 + 1, j1 + 1);
  }
  // pindahkan tanah yang tersenggol ke luar jejak bucket, searah gerak; sebagian dilempar sebagai batu lewat lempar(x, y, z, vol, asal)
  sebarDorong(bumi, vx, vz, cx, cz, lempar, bagian) {
    const d = this.dorong, C = bumi.C, v = Math.hypot(vx, vz); for (let k = 0; k < d.length; k += 5) { let dx = vx, dz = vz; if (v < .15) { dx = d[k] - cx; dz = d[k + 1] - cz; } const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; let x = d[k], z = d[k + 1], vol = d[k + 2], n = 0; const a = bumi.acak() - .5; [dx, dz] = [dx - dz * a, dz + dx * a];
      while (n++ < 60 && bumi.atap[bumi.sel(x, z)] < 1e8) { x += dx * C; z += dz * C; } x += dx * C * (1 + 3 * bumi.acak()); z += dz * C * (1 + 3 * bumi.acak()); if (lempar && v > .5 && bumi.acak() < bagian * 2) { const s = vol * .5; if (lempar(x, d[k + 4] + .15, z, s, d[k + 3])) vol -= s; } bumi.tabur(x, z, vol, d[k + 3], .2, 180); } d.length = 0;
  }

  // ---------------------------------------------------------------- muatan: tinggi butiran T di atas lantai, longsor terhadap gravitasi efektif
  gravitasi(M, dt) {                   // g - percepatan bucket, dalam kerangka bucket
    const c = kali(M, [-1.9, 1.7, 0], [0, 0, 0]); if (!this.vp) { this.vp = c; this.vB = [0, 0, 0]; this.acc = [0, 0, 0]; } const v = [0, 1, 2].map(k => (c[k] - this.vp[k]) / dt), a = v.map((x, k) => (x - this.vB[k]) / dt), f = 1 - Math.exp(-dt / this.cfg.load.gravityBlend); this.vp = c; this.vB = v; if (this.tenang) a.fill(0); else if (this.dalamTanah) { const r = .15; for (let k = 0; k < 3; k++) a[k] *= r; }          // terjepit tanah: sentakan tak mengguncang muatan
    let g2 = 0; for (let k = 0; k < 3; k++) { this.acc[k] += (clamp(a[k], -25, 25) - this.acc[k]) * f; } const g = [-this.acc[0], -9.81 - this.acc[1], -this.acc[2]]; for (const x of g) g2 += x * x; const l = Math.sqrt(g2); this.gEf = l;
    const X = M[0] * g[0] + M[4] * g[1] + M[8] * g[2], Y = M[1] * g[0] + M[5] * g[1] + M[9] * g[2], Z = M[2] * g[0] + M[6] * g[1] + M[10] * g[2]; this.ut = -(X * this.t[0] + Y * this.t[1]) / l; this.un = -(X * this.n[0] + Y * this.n[1]) / l; this.uw = -Z / l;
  }
  langkah(dt, M, bumi) {
    if (this.beku) { this.vp = null; this.gerak = false; this.debit = 0; this.un ??= 1; return 0; }
    this.gravitasi(M, dt); const { T, D, du, dw, dA, k, isiB, isiA, asal, keluarB, tepiS, ut, un, uw } = this, L = this.cfg.load, tan = Math.tan(rad(L.repose)), tanS = Math.tan(rad(L.repose + L.slip)), o = [0, 0, 0]; keluarB.fill(0);
    // tanah yang masuk mendesak yang sudah ada: mengisi dari bibir ke dalam, sisanya menggunung di mulut
    let masuk = 0; const taruh = (q, e, a) => { asal[q] = (asal[q] * T[q] + a * e) / (T[q] + e); T[q] += e; }; for (let j = 0; j < NW; j++) { let v = 0, a = 0; for (let i = 0; i < NU; i++) { const q = i * NW + j; v += isiB[q]; a += isiA[q]; isiB[q] = isiA[q] = 0; } if (v <= 0) continue; masuk += v; a /= v; v *= k / dA; for (let i = NU - 1; i >= 0 && v > 0; i--) { const q = i * NW + j, e = Math.min(v, Math.max(0, D[i] - T[q])); if (e > 0) { taruh(q, e, a); v -= e; } } if (v > 0) for (let i = NU - 1; i >= 0; i--) taruh(i * NW + j, v / NU, a); }
    this.masuk = masuk; this.naik ??= L.wallRise; this.naik += ((this.dalamTanah ? L.pileAhead : L.wallRise) - this.naik) * Math.min(1, dt * (this.dalamTanah ? 9 : .9)); const naik = this.naik; let bergerak = 0; const N = Math.max(un, .28), laju = .24;
    const alir = (a, b, s, d, up) => {   // up = komponen "atas" sepanjang arah a -> b, d = jarak
      const dS = (T[b] - D[b / NW | 0]) - (T[a] - D[a / NW | 0]), dh = -(up * d + un * dS); let hi = a, lo = b, h = dh; if (h < 0) { hi = b; lo = a; h = -h; } const hz = Math.sqrt(Math.max(d * d + dS * dS - h * h, d * d * .04)), lim = (this.gerak ? tan : tanS) * hz; if (h <= lim || T[hi] <= 0) return; const batas = naik + .55 + D[lo / NW | 0] - T[lo]; if (batas <= 0) return; let f = Math.min((h - tan * hz) * laju / N, T[hi], batas); if (f < 1e-5) return; asal[lo] = (asal[lo] * T[lo] + asal[hi] * f) / (T[lo] + f); T[hi] -= f; T[lo] += f; if (f > 1e-3) bergerak++; };
    for (let p = 0; p < 4; p++) for (let i = 0; i < NU; i++) for (let j = 0; j < NW; j++) { const q = i * NW + j; if (i < NU - 1) alir(q, q + NW, 0, du, ut); if (j < NW - 1) alir(q, q + 1, 1, dw, uw); }
    // tumpah lewat tepi: bibir, engsel, dan dua sisi. Terhalang bila tanah di luar lebih tinggi dari tepi itu
    let total = 0; const buka = (u, s, w) => { const p = this.uv(u, s); kali(M, [p[0], p[1], w], o); let y = bumi.tinggi(o[0], o[2]); const r = o[1]; if (u > this.U) { const e = this.uv(this.U + .35, s + 1); kali(M, [e[0], e[1], w], o); y = Math.max(y, bumi.tinggi(o[0], o[2])); } return clamp((r - y - .05) / .45, 0, 1); };          // di bibir, tanah yang masih utuh di depan mulut ikut menahan
    const lewat = (q, tinggiTepi, d, up, bu, bs, bw) => { if (T[q] <= 0) return; const s = T[q] - D[q / NW | 0], h = -(up * d / 2 + un * (tinggiTepi - s)), hz = Math.sqrt(Math.max(d * d / 4 + (s - tinggiTepi) ** 2 - h * h, d * d * .01)); if (h <= (this.gerak ? tan : tanS) * hz) return; let f = Math.min((h - tan * hz) * .30 / N, T[q]); if (f < 1e-5) return; f *= buka(bu, bs, bw); T[q] -= f; keluarB[q] += f; total += f; bergerak++; };
    for (let j = 0; j < NW; j++) { const w = -HWD + (j + .5) * dw; lewat((NU - 1) * NW + j, 0, du, ut, this.U + .05, 0, w); lewat(j, .12, du, -ut, -.05, .12, w); } for (let i = 0; i < NU; i++) { const u = (i + .5) * du; lewat(i * NW, tepiS[i], dw, -uw, u, tepiS[i], -HW - .08); lewat(i * NW + NW - 1, tepiS[i], dw, uw, u, tepiS[i], HW + .08); }
    // mulut menghadap ke samping atau ke bawah: mulai menetes, lalu mengalir
    if (un < -.03) { const lj = clamp((-.03 - un) / .45, 0, 1) ** 1.3 * dt / L.dumpTime * 1.5; for (let i = 0; i < NU; i++) for (let j = 0; j < NW; j++) { const q = i * NW + j; if (T[q] <= 0) continue; let f = Math.min(T[q], T[q] * lj + .018 * Math.sqrt(lj)); f *= buka((i + .5) * du, 0, -HWD + (j + .5) * dw); if (f <= 0) continue; T[q] -= f; if (T[q] < .002) { f += T[q]; T[q] = 0; } keluarB[q] += f; total += f; bergerak++; } }
    // sela yang masih terdorong di dalam tanah tak bisa menampung lebih dari `wallRise` di atas garis mulut
    for (let q = 0; q < T.length; q++) { const s = T[q] - D[q / NW | 0] - naik - (un > .3 ? .9 : 0); if (s > 0) { T[q] -= s; keluarB[q] += s; total += s; } }
    // butir lepas di tepi yang menggelinding turun walau ayunan pelan
    const laj = Math.hypot(...this.vB); if (laj > .4 && un > .5 && !this.dalamTanah && bumi.acak() < dt * this.cfg.stones.dribble) { const q = bumi.acak() < .5 ? (bumi.acak() * NU | 0) * NW + (bumi.acak() < .5 ? 0 : NW - 1) : (NU - 1) * NW + (bumi.acak() * NW | 0), e = .0035 * (.4 + 1.2 * bumi.acak()) / dA; if (T[q] - D[q / NW | 0] - (q % NW === 0 || q % NW === NW - 1 ? tepiS[q / NW | 0] : 0) > .05) { T[q] -= e; keluarB[q] += e; total += e; } }
    this.gerak = bergerak > 3; for (let q = 0; q < T.length; q++) keluarB[q] *= dA / k; this.debit += (total * dA / k / dt - this.debit) * Math.min(1, dt * 12); return total * dA / k;
  }
}
