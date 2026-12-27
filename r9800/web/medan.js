// Lantai pit sebagai peta tinggi 128 x 128 m (12,5 cm): digali bucket, ditimbuni, longsor menurut sudut lereng, dan dicetak pad track.
import * as T from 'three';
import { bagi, tanah, bayangLantai } from './bahan.js';

const N = 1024, SISI = 128, C = SISI / N, LUAS = C * C, LO = -9, HI = 13, half = T.DataUtils.toHalfFloat;
export class Medan {
  constructor() { this.H = new Float32Array(N * N); this.L = new Float32Array(N * N); this.data = new Uint16Array(N * N * 2); this.batu = []; this.kotor = null; this.aktif = null; this.sisa = 0; }
  async muat() {
    const b = await createImageBitmap(await (await fetch('./model/medan.png')).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = document.createElement('canvas'); c.width = N; c.height = N * 3;
    const x = c.getContext('2d'); x.drawImage(b, 0, 0); const d = x.getImageData(0, 0, N, N * 3).data, K = N * N * 4;
    for (let i = 0; i < N * N; i++) { this.H[i] = LO + (d[i * 4] * 256 + d[K + i * 4]) / 65535 * (HI - LO); this.L[i] = d[2 * K + i * 4] / 255; }
    this.H0 = this.H.slice(); this.L0 = this.L.slice();
    this.tex = new T.DataTexture(this.data, N, N, T.RGFormat, T.HalfFloatType); Object.assign(this.tex, { minFilter: T.LinearFilter, magFilter: T.LinearFilter, wrapS: T.ClampToEdgeWrapping, wrapT: T.ClampToEdgeWrapping, generateMipmaps: false });
    bagi.uTinggi.value = this.tex; this.segarkan(0, 0, N - 1, N - 1); this.kirim();
  }
  bangun(scene, kecil) {               // kisi rapat di sekitar mesin, melonggar ke tepi; ikut bergeser bersama mesin
    const s = kecil ? .32 : .2, g = [0]; let d = s; while (g.at(-1) < 63.5) { if (g.at(-1) > 23) d *= 1.045; g.push(g.at(-1) + d); }
    const a = [...g.slice(1).reverse().map(v => -v), ...g], n = a.length, P = new Float32Array(n * n * 3), Q = new Float32Array(n * n * 3), I = new Uint32Array((n - 1) * (n - 1) * 6); let k = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { P[k * 3] = a[i]; P[k * 3 + 2] = a[j]; Q[k * 3 + 1] = 1; k++; }
    k = 0; for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const q = j * n + i; I[k++] = q; I[k++] = q + n; I[k++] = q + 1; I[k++] = q + 1; I[k++] = q + n; I[k++] = q + n + 1; }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(P, 3)); geo.setAttribute('normal', new T.BufferAttribute(Q, 3)); geo.setIndex(new T.BufferAttribute(I, 1));
    const m = this.mesh = new T.Mesh(geo, tanah(new T.MeshStandardMaterial({ roughness: 1 }), 'lantai')); m.name = 'lantai'; m.frustumCulled = false; m.receiveShadow = m.castShadow = true; m.customDepthMaterial = bayangLantai(); m.material.shadowSide = T.DoubleSide; scene.add(m);
    // jepit kisi agar tak keluar dari peta
    this.geser(0, 0);
  }
  geser(x, z) { bagi.uGeser.value.set(Math.round(x / 2) * 2, Math.round(z / 2) * 2); }
  tinggi(x, z) { const u = Math.min(N - 1.001, Math.max(0, (x + SISI / 2) / C - .5)), v = Math.min(N - 1.001, Math.max(0, (z + SISI / 2) / C - .5)), i = u | 0, j = v | 0, a = u - i, b = v - j, q = j * N + i, H = this.H; return (H[q] * (1 - a) + H[q + 1] * a) * (1 - b) + (H[q + N] * (1 - a) + H[q + N + 1] * a) * b; }
  sel(x, z) { const i = Math.floor((x + SISI / 2) / C), j = Math.floor((z + SISI / 2) / C); return i < 2 || j < 2 || i > N - 3 || j > N - 3 ? -1 : j * N + i; }
  tandai(q, r = 1) { const i = q % N, j = q / N | 0, k = this.kotor ||= [N, N, 0, 0]; k[0] = Math.min(k[0], i - r); k[1] = Math.min(k[1], j - r); k[2] = Math.max(k[2], i + r); k[3] = Math.max(k[3], j + r); }
  // potong semua tanah di atas titik (x, y, z); kembalikan volume padat m3
  potong(x, y, z) { const q = this.sel(x, z); if (q < 0) return 0; let v = 0; const H = this.H; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const k = q + b * N + a, d = H[k] - y; if (d > 0) { const e = Math.min(d, 3); H[k] -= e; v += e; this.L[k] = Math.min(1, this.L[k] + .5 + e); } } if (v) this.tandai(q, 2); return v * LUAS; }
  // timbun volume berbentuk kerucut kecil
  timbun(x, z, vol, r = .7) { const R = Math.ceil(r / C), q = this.sel(x, z); if (q < 0) return; let s = 0; const w = []; for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const d = 1 - Math.hypot(a, b) / (R + .5); if (d > 0) { const i = q % N + a, j = (q / N | 0) + b; if (i > 1 && j > 1 && i < N - 2 && j < N - 2) { w.push([j * N + i, d]); s += d; } } } for (const [k, d] of w) { this.H[k] += vol / LUAS * d / s; this.L[k] = Math.min(1, this.L[k] + .7 * d + .2); } this.tandai(q, R + 1); }
  longsor(iter = 2) {                  // tanah gembur meluncur sampai sudut diamnya; dinding galian padat lebih tegak
    if (this.kotor) { const k = this.kotor, a = this.aktif; this.aktif = a && this.sisa > 0 ? [Math.min(a[0], k[0]), Math.min(a[1], k[1]), Math.max(a[2], k[2]), Math.max(a[3], k[3])] : [...k]; this.sisa = 70; }
    if (this.sisa <= 0) return false; this.sisa--; const { H, L } = this, A = this.aktif, x0 = Math.max(2, A[0] - 3), y0 = Math.max(2, A[1] - 3), x1 = Math.min(N - 3, A[2] + 3), y1 = Math.min(N - 3, A[3] + 3); let ada = false, m = [N, N, 0, 0];
    for (let t = 0; t < iter; t++) for (let jj = y0; jj <= y1; jj++) { const j = (t + this.sisa) & 1 ? y0 + y1 - jj : jj; for (let i = x0; i <= x1; i++) { const q = j * N + i; for (const e of [1, N, -1, -N]) { const k = q + e, d = H[q] - H[k], lim = C * (L[q] > .3 ? .82 : 2.6); if (d > lim) { const f = (d - lim) * .24; H[q] -= f; H[k] += f; L[k] = Math.max(L[k], .55); if (f > .002) { ada = true; if (i < m[0]) m[0] = i; if (j < m[1]) m[1] = j; if (i > m[2]) m[2] = i; if (j > m[3]) m[3] = j; } } } } }
    if (ada) { this.aktif = [m[0] - 1, m[1] - 1, m[2] + 1, m[3] + 1]; const k = this.kotor ||= [N, N, 0, 0]; k[0] = Math.min(k[0], m[0] - 1); k[1] = Math.min(k[1], m[1] - 1); k[2] = Math.max(k[2], m[2] + 1); k[3] = Math.max(k[3], m[3] + 1); const s = this.sisa; this._simpan = s; } else this.sisa = Math.min(this.sisa, 2);
    return true;
  }
  segarkan(x0, y0, x1, y1) { const { H, L, data } = this; for (let j = Math.max(0, y0); j <= Math.min(N - 1, y1); j++) for (let i = Math.max(0, x0), q = j * N + i; i <= Math.min(N - 1, x1); i++, q++) { data[q * 2] = half(H[q]); data[q * 2 + 1] = half(L[q]); } }
  kirim() { this.tex.needsUpdate = true; }
  perbarui() { const k = this.kotor; if (!k) return false; this.kotor = null; this.segarkan(...k); this.kirim(); this.dudukkan((k[0] / N - .5) * SISI - 1, (k[1] / N - .5) * SISI - 1, (k[2] / N - .5) * SISI + 1, (k[3] / N - .5) * SISI + 1); return true; }
  pulihkan() { this.H.set(this.H0); this.L.set(this.L0); this.segarkan(0, 0, N - 1, N - 1); this.kirim(); this.sisa = 0; this.kotor = null; this.batu.forEach(b => { b.tekan = 0; b.x = b.x0; b.z = b.z0; b.s = b.s0; }); this.dudukkan(-99, -99, 99, 99); }

  // ---------------------------------------------------------------- bongkah batu lepas, didudukkan di atas medan
  sebar(lib, mat, scene, kecil) {
    const rnd = (() => { let s = 9800; return () => (s = (s * 16807) % 2147483647) / 2147483647; })(), per = kecil ? 90 : 230, e = new T.Euler();
    this.lib = lib.map(g => { const m = new T.InstancedMesh(g, mat, per); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); return m; });
    for (let i = 0; i < per * lib.length; i++) {
      let x, z, s; const r = rnd(); const cad = i % 6 === 5;                                                // seperenam cadangan untuk tumpahan
      if (r < .40) { const a = rnd() * 6.283, d = Math.sqrt(rnd()); x = 26 + Math.cos(a) * d * 15; z = 15 + Math.sin(a) * d * 11; s = .10 + .75 * rnd() ** 3; }
      else if (r < .70) { const k = rnd() * 4 | 0, t = (rnd() - .5) * 118, o = 57 + (rnd() - .5) * 5; [x, z] = [[t, o], [t, -o], [o, t], [-o, t]][k]; s = .10 + .70 * rnd() ** 3; }
      else { const a = rnd() * 6.283, d = 13 + 42 * Math.sqrt(rnd()); x = Math.cos(a) * d; z = Math.sin(a) * d; s = .04 + .26 * rnd() ** 4; }
      if (cad) { x = 0; z = 0; s = 0; }
      this.batu.push({ x, z, s, x0: x, z0: z, s0: s, m: i % lib.length, i: i / lib.length | 0, q: new T.Quaternion().setFromEuler(e.set(rnd() * 6.3, rnd() * 6.3, rnd() * 6.3)), f: [.8 + .5 * rnd(), .6 + .4 * rnd(), .8 + .5 * rnd()], tekan: 0, cad });
    }
    this.putar = 0; this.dudukkan(-99, -99, 99, 99);
  }
  dudukkan(x0, z0, x1, z1) { const m = new T.Matrix4(), p = new T.Vector3(), s = new T.Vector3(), kena = new Set(); for (const b of this.batu) { if (b.x < x0 || b.x > x1 || b.z < z0 || b.z > z1) continue; const k = Math.max(b.s, 1e-4); p.set(b.x, b.s ? this.tinggi(b.x, b.z) + b.s * (.22 - b.tekan) : -50, b.z); s.set(k * b.f[0], k * b.f[1], k * b.f[2]); this.lib[b.m].setMatrixAt(b.i, m.compose(p, b.q, s)); kena.add(b.m); } kena.forEach(k => { this.lib[k].instanceMatrix.needsUpdate = true; }); }
  batuBaru(x, z, s) { const c = this.cadang ||= this.batu.filter(b => b.cad); const b = c[this.putar++ % c.length]; if (!b) return; b.x = x; b.z = z; b.s = s; b.tekan = 0; const q = this.sel(x, z); if (q >= 0) this.tandai(q, 1); }
}
