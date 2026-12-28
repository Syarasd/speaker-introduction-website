// Muka tanah awal: peta tambang 1 m dari Python (../scene.py) dihaluskan dengan B-spline, ditambah rincian 12,5 cm.
// Di luar peta 1 km muncul perbukitan. Fungsi murni: tempat yang sama selalu menghasilkan tanah yang sama.
import { K, W, derau, derau2 } from './tanah.js';
export const N = 1024, LO = -20, HI = 130;
export class DasarTambang {
  // px = byte abu-abu 1024 x 4096: tinggi atas, tinggi bawah, gembur, keras|kasar
  constructor(px, C = .125) { const n = N * N; this.C = C; this.h = new Float32Array(n); this.l = new Float32Array(n); this.k = new Float32Array(n); this.r = new Float32Array(n); for (let i = 0; i < n; i++) { this.h[i] = LO + (px[i] * 256 + px[n + i]) / 65535 * (HI - LO); this.l[i] = (px[2 * n + i] / 255) ** 2 * 16; this.k[i] = (px[3 * n + i] >> 4) * 2; this.r[i] = (px[3 * n + i] & 15) / 15; } this.w = new Float32Array(4); this.lubang = null; }
  // lubang uji: kerucut berjenjang sedalam `d` meter untuk membuktikan tak ada lantai di bawah
  turun(x, z) { const l = this.lubang; if (!l) return 0; const r = Math.hypot(x - l.x, z - l.z) + (derau2(x * .021, z * .021) - .5) * 14 - l.r; if (r <= 0) return l.d; const a = Math.max(0, l.d - 19) / 1.75, b = a + Math.min(12, Math.max(0, l.d - 7)) / .95; if (r < a) { const p = 1.75 * r, j = p / 24, k = Math.floor(j), f = Math.min(1, (j - k) / .84); return Math.max(19, l.d - (k + f) * 24); } if (r < b) return Math.min(19, l.d) - (r - a) * .95; return Math.max(0, Math.min(7, l.d) - (r - b) * .6); }          // makin ke atas makin landai, mengikuti sudut yang sanggup ditahan tiap lapisan
  bukit(x, z) { const d = Math.max(0, Math.hypot(x, z) - 430); if (!d) return 0; const f = Math.min(1, d / 900), g = f * f * (3 - 2 * f); return g * (derau2(x * .0011, z * .0011) - .32) * 210 + g * (derau2(x * .0043, z * .0043) - .5) * 46; }
  contoh(x, z, o) {                    // o = [tinggi padat+gembur?, gembur, keras, kasar]; B-spline kuadrat 3 x 3
    const u = Math.min(N - 2.51, Math.max(1.5, x + N / 2)), v = Math.min(N - 2.51, Math.max(1.5, z + N / 2)), i = Math.round(u), j = Math.round(v), a = u - i, b = v - j, x0 = .5 * (.5 - a) ** 2, x1 = .75 - a * a, x2 = .5 * (.5 + a) ** 2, z0 = .5 * (.5 - b) ** 2, z1 = .75 - b * b, z2 = .5 * (.5 + b) ** 2, q = j * N + i, { h, l } = this, f = A => z0 * (x0 * A[q - N - 1] + x1 * A[q - N] + x2 * A[q - N + 1]) + z1 * (x0 * A[q - 1] + x1 * A[q] + x2 * A[q + 1]) + z2 * (x0 * A[q + N - 1] + x1 * A[q + N] + x2 * A[q + N + 1]);
    o[0] = f(h) + this.bukit(x, z); o[1] = f(l); o[2] = f(this.k); o[3] = f(this.r); return o;
  }
  rinci(x, z, r) { const d = Math.hypot(x, z), p = d < 26 ? Math.max(0, (d - 11) / 15) : 1; return ((derau(x * .83, z * .83) - .5) * .20 + (derau(x * 2.3 + 9, z * 2.3) - .5) * .10 + (derau(x * 5.9, z * 5.9 + 3) - .5) * .045) * r * (.12 + .88 * p); }
  asli(x, z) { const o = this.contoh(x, z, this.w); let g = o[1]; g = g < .05 ? 0 : g; return o[0] + g + this.rinci(x, z, this.r[this.sel(x, z)]); }
  tinggi(x, z) { return this.asli(x, z) - this.turun(x, z); }
  sel(x, z) { return Math.min(N - 1, Math.max(0, Math.round(z + N / 2))) * N + Math.min(N - 1, Math.max(0, Math.round(x + N / 2))); }
  isi(cx, cz, O, i0, j0, M, S, L, lebar = W, E) { const o = this.w, C = this.C; for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) { const x = (cx * K + i) * C, z = (cz * K + j) * C, q = (j0 + j) * lebar + i0 + i; this.contoh(x, z, o); let g = o[1] < .05 ? 0 : o[1]; O[q] = o[0] + g + this.rinci(x, z, o[3]); M[q] = g / 1.12; S[q] = 1.12; L[q] = 0; if (E) E[q] = Math.min(255, o[2] * 5); if (this.lubang) { const d = this.turun(x, z); if (d > 0) { O[q] -= M[q] * S[q] + d; M[q] = 0; if (E) E[q] = Math.min(255, (o[2] + d) * 5); } } } }
}
