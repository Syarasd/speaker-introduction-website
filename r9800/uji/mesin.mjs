// Badan mesin di atas track: diam di datar, menanjak, meluncur di tanah terlalu curam, dan terguling bila digerowoti
import { buat, run, cek, f, DasarRata } from './alat.mjs'; import { K, W } from '../web/tanah.js';
class Bentuk extends DasarRata { constructor(g) { super(0); this.g = g; } tinggi(x, z) { return this.g(x, z); } asli(x, z) { return this.g(x, z); } isi(cx, cz, O, i0, j0, M, S, L, l = W, E) { super.isi(cx, cz, O, i0, j0, M, S, L, l); for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) { const q = (j0 + j) * l + i0 + i; O[q] = this.g((cx * K + i) * .125, (cz * K + j) * .125); if (E) E[q] = 100; } } }
const uji = (g, m, t) => { const D = buat({ dasar: new Bentuk(g), n: 50 }), p0 = [...D.mesin.p]; run(D, m, t); return { D, M: D.mesin, d: D.mesin.p.map((v, i) => v - p0[i]) }; };
{ const { M, d } = uji(() => 0, {}, 8); cek('diam di tanah datar', Math.hypot(d[0], d[2]) < .01 && M.miring < 1, `ambles ${f(-M.p[1] * 100, 1)} cm, miring ${f(M.miring)}`); }
{ const { D, d } = uji(() => 0, { kiri: 1, kanan: 1 }, 10); cek('laju jalan resmi 2,6 km/jam', Math.abs(D.laju * 3.6 - 2.6) < .1, `${f(D.laju * 3.6)} km/jam, ${f(d[0])} m dalam 10 s`); }
{ const { D, d, M } = uji(x => x * .4, { kiri: 1, kanan: 1 }, 14); cek('menanjak 40 %', d[0] > 6, `maju ${f(d[0], 1)} m, laju ${f(D.laju * 3.6)} km/jam, miring ${f(M.miring, 1)}`); }
{ const { d, M } = uji(x => x * .3, {}, 10); cek('diam di lereng 17 derajat', Math.hypot(...d) < .3, `geser ${f(Math.hypot(...d))} m, miring ${f(M.miring, 1)}`); }
{ const { d } = uji((x, z) => z * .75, {}, 8); cek('meluncur di lereng samping 37 derajat', Math.hypot(...d) > 2, `geser ${f(Math.hypot(...d), 1)} m`); }
{ const { M } = uji((x, z) => z > 1.6 ? -7 : 0, {}, 9); cek('terguling bila satu sisi digerowoti', M.miring > 45, `miring ${f(M.miring, 0)} derajat`); }
