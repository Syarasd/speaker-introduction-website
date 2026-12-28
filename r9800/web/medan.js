// Gambar tanah: jendela dekat 12,5 cm, peta 1 m, dan peta 8 m sebagai tekstur tinggi; jaring bertingkat mengikuti titik kerja. Tanpa lantai, tanpa batas kedalaman.
import * as T from 'three';
import { W, SH, K, KS, NK, NS, MASK, Bumi } from './tanah.js';
import { DasarTambang } from './dasar.js';
import { bagi, tanah, bayang } from './bahan.js';
import { DIAM, GERAK, BEBAS } from './kerikil.js';
import { NU, NW, HWD } from './bak.js';

const jalan = k => k < .6 || k > 4 ? 0 : k < 1.6 ? k - .6 : k < 2.6 ? 1 : (4 - k) / 1.4;    // jalan angkut yang padat: kekerasan awal sekitar 2 m
const J = 512, half = T.DataUtils.toHalfFloat, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const teks = (d, n, f, t, lin, ulang) => { const x = new T.DataTexture(d, n, n, f, t); Object.assign(x, { minFilter: lin ? T.LinearFilter : T.NearestFilter, magFilter: lin ? T.LinearFilter : T.NearestFilter, wrapS: ulang ? T.RepeatWrapping : T.ClampToEdgeWrapping, wrapT: ulang ? T.RepeatWrapping : T.ClampToEdgeWrapping, generateMipmaps: false, unpackAlignment: 4 }); return x; };

// jaring persegi bersarang: tingkat i berjarak c0 * 2^i, n sel per sisi; titik ganjil di tepi luar dirata-rata agar menyambung ke tingkat berikutnya
function cincin(n, c0, tingkat, lubang0, rok) {
  const P = [], E = [], I = [], id = new Map(), h = n / 2;
  for (let l = 0; l < tingkat; l++) {
    const c = c0 * 2 ** l, peta = new Map(), v = (i, j) => { const k = i * 4096 + j; let q = peta.get(k); if (q === undefined) { q = P.length / 3; const tx = Math.abs(i) === h, tz = Math.abs(j) === h, akhir = l === tingkat - 1; P.push(i * c, 0, j * c); E.push(!akhir && tz && (i & 1) ? c : 0, !akhir && tx && (j & 1) ? c : 0); peta.set(k, q); } return q; }, lb = l ? h / 2 : lubang0 / c;
    for (let j = -h; j < h; j++) for (let i = -h; i < h; i++) { if (i >= -lb && i < lb && j >= -lb && j < lb) continue; const a = v(i, j), b = v(i + 1, j), d = v(i, j + 1), e = v(i + 1, j + 1); if ((i + j) & 1) I.push(a, d, b, b, d, e); else I.push(a, d, e, a, e, b); }
    if (rok && l === tingkat - 1) { const t = []; for (let i = -h; i < h; i++) t.push([i, -h, i + 1, -h], [i + 1, h, i, h], [-h, i + 1, -h, i], [h, i, h, i + 1]); for (const [a, b, d, e] of t) { const p = v(a, b), q = v(d, e), r = P.length / 3; P.push(a * c, rok, b * c, d * c, rok, e * c); E.push(0, 0, 0, 0); I.push(p, q, r, q, r + 1, r); } }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(P.length).fill(1), 3)); g.setAttribute('tepi', new T.BufferAttribute(new Float32Array(E), 2)); g.setIndex(new T.BufferAttribute(new Uint32Array(I), 1)); return g;
}

export class Medan {
  constructor(R, cfg) { this.R = R; this.cfg = cfg; this.f1 = { x: 0, z: 0 }; this.lap = 0; this.isiUlang = null; this.kotor1 = null; this.vis = 1; this.visM = 1; this.arahM = [.4, .7, .4]; }
  async muat() {
    const b = await createImageBitmap(await (await fetch('./model/tambang.png')).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = document.createElement('canvas'); c.width = 1024; c.height = 4096; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0); const d = x.getImageData(0, 0, 1024, 4096).data, g = new Uint8Array(1024 * 4096); for (let i = 0; i < g.length; i++) g[i] = d[i * 4];
    this.dasar = new DasarTambang(g); this.bumi = new Bumi(this.cfg, this.dasar); this.bumi.pusat(0, 0, true);
    this.A = new Float32Array(W * W * 2); this.B = new Uint16Array(W * W * 4); for (let s = 0; s < NS; s++) this.kemas(s); this.bumi.gpu.fill(0);
    this.tA = teks(this.A, W, T.RGFormat, T.FloatType, false, true); this.tB = teks(this.B, W, T.RGBAFormat, T.HalfFloatType, true, true);
    for (const k of ['1', '2']) { this['A' + k] = new Float32Array(J * J * 2); this['B' + k] = new Uint16Array(J * J * 4); this['tA' + k] = teks(this['A' + k], J, T.RGFormat, T.FloatType); this['tB' + k] = teks(this['B' + k], J, T.RGBAFormat, T.HalfFloatType, true); }
    this.jauh(this.A1, this.B1, 0, 0, 1, 0, J); this.jauh(this.A2, this.B2, 0, 0, 8, 0, J); for (const k of ['tA', 'tB', 'tA1', 'tB1', 'tA2', 'tB2']) { this[k].needsUpdate = true; bagi[k].value = this[k]; }
    // penglihatan langit dan matahari, sel 4 m
    this.Lg = new Uint8Array(64 * 64 * 4).fill(255); this.tL = teks(this.Lg, 64, T.RGBAFormat, T.UnsignedByteType, true); this.tL.needsUpdate = true; bagi.uLangit.value = this.tL; this.pl = 0; bagi.uLap.value = this.cfg.look.layers.map(h => new T.Color(h)).map(c => new T.Vector3(c.r, c.g, c.b));
  }
  tinggi(x, z) { return this.bumi.tinggi(x, z); }

  // ---------------------------------------------------------------- pengemasan ke tekstur
  kemas(s) {
    const { H, B, M, S, F, L, R, E } = this.bumi, i0 = (s % NK) * K, j0 = ((s / NK) | 0) * K, g = this.bumi, A = this.A, Bf = this.B, r = .005, inv = 4 / 1;   // 1 / (2 * 0,125)
    for (let j = 0; j < K; j++) { const q0 = (j0 + j) << SH, qa = ((j0 + j - 1) & MASK) << SH, qb = ((j0 + j + 1) & MASK) << SH; for (let i = 0; i < K; i++) {
      const ii = i0 + i, q = q0 | ii, a = q0 | ((ii - 1) & MASK), b = q0 | ((ii + 1) & MASK), c = qa | ii, d = qb | ii, t = M[q] * S[q]; A[q * 2] = H[q] + R[q] * r; let l = 3; const asli = t < .08 ? g.lapisSel(q) : 0; l = t < .08 ? asli + (L[q] / 64 - asli) * t * 12.5 : L[q] / 64; A[q * 2 + 1] = l;
      const p = q * 4; Bf[p] = half((H[b] + R[b] * r - H[a] - R[a] * r) * inv); Bf[p + 1] = half((H[d] + R[d] * r - H[c] - R[c] * r) * inv); Bf[p + 2] = half(R[q] ? (R[q] > 5 ? -.45 : -.85) : t > .02 ? Math.min(1, t * 3) : -.6 * jalan(E[q] / 5)); Bf[p + 3] = half(F[q] / 255); } }
  }
  jauh(A, B, cx, cz, c, j0, j1) {      // peta kasar: potongan yang sudah digali ikut terbaca lewat bumi.tinggi
    const o = [0, 0, 0, 0], b = this.bumi, h = J / 2, g = c === 1 ? (x, z) => b.tinggi(x, z) : (x, z) => this.dasar.tinggi(x, z); for (let j = j0; j < j1; j++) for (let i = 0; i < J; i++) { const x = cx + (i - h) * c, z = cz + (j - h) * c, q = j * J + i; A[q * 2] = g(x, z); this.dasar.contoh(x, z, o); A[q * 2 + 1] = o[2] > 5 ? 3 : o[2] > 1 ? 1 : 0; }
    for (let j = Math.max(j0 - 1, 0); j < j1; j++) for (let i = 0; i < J; i++) this.lereng(A, B, i, j, c, cx, cz, h);
  }
  lereng(A, B, i, j, c, cx, cz, h = J / 2) { const q = j * J + i, l = j * J + Math.max(i - 1, 0), r = j * J + Math.min(i + 1, J - 1), u = Math.max(j - 1, 0) * J + i, d = Math.min(j + 1, J - 1) * J + i, p = q * 4; B[p] = half((A[r * 2] - A[l * 2]) / (2 * c)); B[p + 1] = half((A[d * 2] - A[u * 2]) / (2 * c)); const x = cx + (i - h) * c, z = cz + (j - h) * c, s = this.dasar.sel(x, z); B[p + 2] = half(this.dasar.l[s] > .1 ? 1 : -.6 * jalan(this.dasar.k[s])); B[p + 3] = 0; }
  jauhUlang() { this.f1 = { x: Math.round(this.bumi.cx * 4 / 64) * 64, z: Math.round(this.bumi.cz * 4 / 64) * 64 }; this.isiUlang = this.kotor1 = null; this.jauh(this.A1, this.B1, this.f1.x, this.f1.z, 1, 0, J); this.jauh(this.A2, this.B2, 0, 0, 8, 0, J); bagi.uJ1.value.set(this.f1.x, this.f1.z, 1, 0); for (const k of ['tA1', 'tB1', 'tA2', 'tB2']) this[k].needsUpdate = true; }
  sub(t, x, y, w, h, data, n, f, tipe) { const { R } = this, gl = R.getContext(), g = R.properties.get(t).__webglTexture; if (!g) return; R.state.bindTexture(gl.TEXTURE_2D, g); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, n); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y); gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl[f], gl[tipe], data); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); }
  // kirim potongan yang berubah; dipanggil sekali per bingkai. Kembalikan true bila gambar perlu diperbarui
  perbarui(maks = 48) {
    const b = this.bumi, g = b.gpu; let n = 0; for (let k = 0; k < NS && n < maks; k++) { const s = this.pk = ((this.pk || 0) + 1) % NS; if (!g[s]) continue; g[s] = 0; this.kemas(s); const x = (s % NK) * K, y = ((s / NK) | 0) * K; this.sub(this.tA, x, y, K, K, this.A, W, 'RG', 'FLOAT'); this.sub(this.tB, x, y, K, K, this.B, W, 'RGBA', 'HALF_FLOAT'); this.keKasar(s); n++; } this.nKirim = n;
    bagi.uWin.value.set(b.cx * 4, b.cz * 4); this.sorot(); return n > 0;
  }
  keKasar(s) { const b = this.bumi, i0 = (s % NK) * K, j0 = ((s / NK) | 0) * K, { x, z } = this.f1, h = J / 2, k = this.kotor1 ||= [J, J, 0, 0]; for (let v = 0; v < K; v += 8) for (let u = 0; u < K; u += 8) { const i = b.tx[s] * 4 + u / 8 - x + h, j = b.tz[s] * 4 + v / 8 - z + h; if (i < 1 || j < 1 || i > J - 2 || j > J - 2) continue; const q = (j0 + v) << SH | (i0 + u), p = j * J + i; this.A1[p * 2] = b.H[q]; this.A1[p * 2 + 1] = this.A[q * 2 + 1]; k[0] = Math.min(k[0], i - 1); k[1] = Math.min(k[1], j - 1); k[2] = Math.max(k[2], i + 1); k[3] = Math.max(k[3], j + 1); } }
  sorot() {                            // peta 1 m: kirim perubahan tiap 15 bingkai; pindah pusat bila mesin sudah jauh, dihitung sedikit demi sedikit
    const { x, z } = this.f1; if (this.kotor1 && (this.lap = (this.lap + 1) % 15) === 0) { const k = this.kotor1; this.kotor1 = null; for (let j = k[1]; j <= k[3]; j++) for (let i = k[0]; i <= k[2]; i++) { const f = this.B1[(j * J + i) * 4 + 3]; this.lereng(this.A1, this.B1, i, j, 1, x, z); this.B1[(j * J + i) * 4 + 3] = f; } const w = k[2] - k[0] + 1, h = k[3] - k[1] + 1; this.sub(this.tA1, k[0], k[1], w, h, this.A1, J, 'RG', 'FLOAT'); this.sub(this.tB1, k[0], k[1], w, h, this.B1, J, 'RGBA', 'HALF_FLOAT'); }
    const px = Math.round(this.bumi.cx * 4 / 64) * 64, pz = Math.round(this.bumi.cz * 4 / 64) * 64; if (!this.isiUlang && (Math.abs(px - x) > 64 || Math.abs(pz - z) > 64)) this.isiUlang = { x: px, z: pz, j: 0, A: new Float32Array(J * J * 2), B: new Uint16Array(J * J * 4) };
    const u = this.isiUlang; if (u) { this.jauh(u.A, u.B, u.x, u.z, 1, u.j, Math.min(J, u.j + 6)); u.j += 6; if (u.j >= J) { this.A1.set(u.A); this.B1.set(u.B); this.f1 = { x: u.x, z: u.z }; this.tA1.needsUpdate = this.tB1.needsUpdate = true; bagi.uJ1.value.set(u.x, u.z, 1, 0); this.isiUlang = null; this.kotor1 = null; } }
  }

  // ---------------------------------------------------------------- jaring
  bangun(scene, mutu) {
    const q = this.cfg.quality[mutu]; for (const m of [this.mesh, this.meshJ]) if (m) { scene.remove(m); m.geometry.dispose(); } const lev = 1 + Math.round(Math.log2(2 / q.gridCell)); this.tepiDekat = q.gridCells / 2 * 2;
    // tiap jaring punya bahan sendiri: three.js tidak mengirim ulang uniform bila dua benda berurutan memakai bahan yang sama
    const buat = (sisa, geo, nama) => { const o = { uPusat: { value: new T.Vector2() }, uSisa: { value: sisa } }, k = sisa ? 'kj' : 'kd', a = this[k] ||= { o, m: tanah(new T.MeshStandardMaterial({ roughness: 1 }), 'medan', o), d: bayang('medan', o) }; a.m.shadowSide = T.DoubleSide; const x = new T.Mesh(geo, a.m); x.customDepthMaterial = a.d; x.name = nama; x.frustumCulled = false; x.receiveShadow = true; x.castShadow = !sisa; scene.add(x); return x; };
    this.mesh = buat(0, cincin(q.gridCells, q.gridCell, lev, 0, 4), 'lantai'); this.meshJ = buat(1, cincin(q.gridCells, 4, 6, this.lubang = Math.floor((this.tepiDekat - 20) / 8) * 8, 0), 'jauh');
    this.pd = this.kd.o.uPusat.value; this.pj = this.kj.o.uPusat.value; this.fokus(0, 0);
  }
  fokus(x, z) { this.pd.set(Math.round(x / 2) * 2, Math.round(z / 2) * 2); this.pj.set(Math.round(x / 32) * 32, Math.round(z / 32) * 32); bagi.uDekat.value.set(this.pd.x, this.pd.y, this.tepiDekat); }

  // ---------------------------------------------------------------- terang langit: dasar pit yang dalam melihat sedikit langit, jadi lebih gelap
  langit(n, sun, x, z) {
    const lg = bagi.uLg.value, cx = Math.round(x / 32) * 32, cz = Math.round(z / 32) * 32, A = this.A1, { x: fx, z: fz } = this.f1, h = (a, b) => { const i = clamp(Math.round(a - fx) + 256, 0, J - 1), j = clamp(Math.round(b - fz) + 256, 0, J - 1); return A[(j * J + i) * 2]; };
    if (cx !== lg.x || cz !== lg.y) { lg.x = cx; lg.y = cz; n = 4096; } const jarak = [2, 5, 10, 18, 30, 48, 75, 115], sh = Math.hypot(sun.x, sun.z) || 1e-3, sx = sun.x / sh, sz = sun.z / sh, st = sun.y / sh;
    for (let k = 0; k < n; k++) { const p = this.pl = (this.pl + 1) % 4096, X = cx + ((p & 63) - 31.5) * 4, Z = cz + ((p >> 6) - 31.5) * 4, y = h(X, Z) + .4; let v = 0; for (let a = 0; a < 10; a++) { const c = DX[a], s = DZ[a]; let t = 0; for (const r of jarak) { const m = (h(X + c * r, Z + s * r) - y) / r; if (m > t) t = m; } v += 1 / (1 + t * t); } let m = 9; for (const r of [3, 6, 10, 16, 24, 36, 52, 75, 110, 160]) m = Math.min(m, st - (h(X + sx * r, Z + sz * r) - y) / r); this.Lg[p * 4] = clamp(v * 25.5, this.cfg.look.minSky * 255, 255); this.Lg[p * 4 + 1] = clamp((m / .08 + .5) * 255, 0, 255); }
    this.tL.needsUpdate = true;
  }
  terang(x, z) { const l = bagi.uLg.value, i = clamp(Math.floor((x - l.x) / 4 + 32), 0, 63), j = clamp(Math.floor((z - l.y) / 4 + 32), 0, 63), q = (j * 64 + i) * 4; return [this.Lg[q] / 255, this.Lg[q + 1] / 255]; }
}
const DX = Array.from({ length: 10 }, (_, i) => Math.cos((i + .5) * .62832)), DZ = Array.from({ length: 10 }, (_, i) => Math.sin((i + .5) * .62832));

// ---------------------------------------------------------------- batu: pool fisika, bongkah hiasan, dan kerikil serak di GPU; satu bahan
export class GambarBatu {
  constructor(scene, geo, kasar, halus, medan, cfg) { Object.assign(this, { scene, geo, kasar, halus, medan, cfg }); this.mat = tanah(new T.MeshStandardMaterial(), 'batu'); this.matS = tanah(new T.MeshStandardMaterial(), 'serak'); this.md = bayang('batu'); this.m = []; }
  larik(g, n) { const q = new T.InstancedBufferGeometry(); q.index = g.index; q.attributes.position = g.attributes.position; q.attributes.normal = g.attributes.normal; for (const k of ['iP', 'iQ', 'iT']) q.setAttribute(k, new T.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage)); q.instanceCount = 0; const m = new T.Mesh(q, this.mat); m.customDepthMaterial = this.md; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.scene.add(m); return m; }
  pasang(batu, mutu) {
    this.batu = batu; const q = this.cfg.quality[mutu], n = Math.ceil(batu.n / 8); for (const m of this.m) { this.scene.remove(m); m.geometry.dispose(); } this.m = this.geo.map(g => this.larik(g, n)); if (this.s) { this.scene.remove(this.s); this.s.geometry.dispose(); }
    const g = new T.InstancedBufferGeometry(), a = this.halus[0]; g.index = a.index; g.attributes.position = a.attributes.position; g.attributes.normal = a.attributes.normal; g.setAttribute('kosong', new T.InstancedBufferAttribute(new Uint8Array(q.pebbles ** 2), 1)); g.instanceCount = q.pebbles ** 2; const s = this.s = new T.Mesh(g, this.matS); s.frustumCulled = false; s.receiveShadow = true; s.visible = q.pebbles > 0; this.scene.add(s); bagi.uSerak.value.set(0, 0, q.pebbleGap, q.pebbles);
    if (!this.b) this.sebar();
  }
  sebar() {                            // bongkah besar: di kaki tebing, sekitar tumpukan, di pinggir jalan
    const d = this.medan.dasar, R = (() => { let s = 77; return () => (s = (s * 16807) % 2147483647) / 2147483647; })(), L = this.L = []; for (let t = 0; t < 9000 && L.length < 420; t++) { const a = R() * 6.283, r = 12 + 170 * Math.sqrt(R()), x = Math.cos(a) * r, z = Math.sin(a) * r, q = d.sel(x, z), g = d.l[q], jalan = d.k[q] >= 4 && d.k[q] <= 6; if (jalan) continue; if (R() > (g > .15 && g < 3 ? .9 : .06)) continue; L.push({ x, z, r: .16 + .85 * R() ** 3.2, q: new T.Quaternion(R() - .5, R() - .5, R() - .5, R() - .5).normalize(), s: R(), m: L.length % this.kasar.length }); }
    this.b = this.kasar.map((g, i) => { const l = L.filter(o => o.m === i), m = this.larik(g, l.length); l.forEach((o, k) => { o.i = k; }); m.geometry.instanceCount = l.length; return m; }); this.dudukkan(true);
  }
  dudukkan(semua) { let g = 0; const n = this.L.length, m = semua ? n : Math.ceil(n / 12); for (let k = 0; k < m; k++) { const o = this.L[this.pd = ((this.pd || 0) + 1) % n]; const y = o.hilang ? -1e5 : this.medan.tinggi(o.x, o.z) + o.r * .12; if (!semua && Math.abs(y - (o.y ?? 1e9)) < .01) continue; o.y = o.y === undefined || semua || y < o.y - 1 ? y : o.y + (y - o.y) * .5; const a = this.b[o.m].geometry.attributes, y0 = o.i * 4; a.iP.array.set([o.x, o.y, o.z, o.r], y0); a.iQ.array.set(o.q.toArray(), y0); a.iT.array.set([.1, 0, o.s, 0], y0); a.iP.needsUpdate = a.iQ.needsUpdate = a.iT.needsUpdate = true; g = 1; } return g; }
  // bongkah yang tersentuh bucket berubah menjadi batu bergerak dengan ukuran sama
  sentuh(d) { const at = d.bumi.atap; if (!d.bumi.tutup.length) return; for (const o of this.L) { if (o.hilang) continue; if (Math.abs(o.x - d.M[3]) > 9 || Math.abs(o.z - d.M[11]) > 9) continue; if (at[d.bumi.sel(o.x, o.z)] < o.y + o.r * .5) { o.hilang = 1; const v = d.vb; d.batu.lempar(o.x, o.y + .2, o.z, v[0], Math.max(0, v[1]) + .5, v[2], 0, 40, .1, o.r); d.batu.r[d.batu.p] = o.r; } } }
  gambar(sisa, mata, arah) {           // sisa = waktu fisika yang belum dijalankan, untuk menghaluskan gerak
    const b = this.batu; if (b && b.ganti) { b.ganti = 0; const n = [0, 0, 0, 0, 0, 0, 0, 0]; const { X, V, Q, r, st, asal, segar } = b; for (let i = 0; i < b.n; i++) { if (st[i] === BEBAS) continue; const l = i & 7, a = this.m[l].geometry.attributes, k = n[l]++ * 4, x = i * 3, s = st[i] === GERAK ? sisa : 0, P = a.iP.array, q = a.iQ.array, t = a.iT.array, y = i * 4; P[k] = X[x] - V[x] * s; P[k + 1] = X[x + 1] - V[x + 1] * s; P[k + 2] = X[x + 2] - V[x + 2] * s; P[k + 3] = r[i]; q[k] = Q[y]; q[k + 1] = Q[y + 1]; q[k + 2] = Q[y + 2]; q[k + 3] = Q[y + 3]; t[k] = asal[i] / 64; t[k + 1] = segar[i]; t[k + 2] = (i % 97) / 97; }
      for (let l = 0; l < 8; l++) { const g = this.m[l].geometry; g.instanceCount = n[l]; for (const k of ['iP', 'iQ', 'iT']) { const a = g.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, n[l] * 4); a.needsUpdate = true; } } }
    const s = bagi.uSerak.value, j = Math.min(14, s.z * s.w * .34); s.x = mata.x + arah.x * j; s.y = mata.z + arah.z * j;
  }
}

// ---------------------------------------------------------------- muatan: permukaan butiran di dalam bucket dan batu lepas di atasnya
export class GambarMuatan {
  constructor(induk, bak, geo, GB) {
    this.bak = bak; const a = this.a = NU * 3 + 1, b = this.b = NW * 2 + 1, g = this.g = new T.BufferGeometry(), I = []; g.setAttribute('position', new T.BufferAttribute(new Float32Array(a * b * 3), 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(a * b * 3), 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('sifat', new T.BufferAttribute(new Float32Array(a * b * 2), 2).setUsage(T.DynamicDrawUsage)); for (let i = 0; i < a - 1; i++) for (let j = 0; j < b - 1; j++) { const q = i * b + j; I.push(q, q + b, q + 1, q + 1, q + b, q + b + 1); } g.setIndex(I);
    this.m = new T.Mesh(g, tanah(new T.MeshStandardMaterial({ side: T.DoubleSide }), 'muatan')); this.m.castShadow = this.m.receiveShadow = true; this.m.frustumCulled = false; induk.add(this.m); this.n = 260; this.st = GB.larik(geo, this.n); GB.scene.remove(this.st); induk.add(this.st); this.st.geometry.instanceCount = this.n; let s = 5; const R = () => (s = (s * 16807) % 2147483647) / 2147483647; this.R = Array.from({ length: this.n }, () => ({ u: .02 + .96 * R(), w: .02 + .96 * R(), r: .035 + .15 * R() ** 3, s: R(), q: [R() - .5, R() - .5, R() - .5, R() - .5] })); this.R.forEach(o => { const l = Math.hypot(...o.q); o.q = o.q.map(v => v / l); }); this.kunci = -1;
  }
  S(u, w) { const { T: t, D } = this.bak, x = clamp(u * NU - .5, 0, NU - 1), y = clamp(w * NW - .5, 0, NW - 1), i = Math.min(x | 0, NU - 2), j = Math.min(y | 0, NW - 2), a = x - i, b = y - j, q = i * NW + j; const f = (k, d) => t[k] - d; const A = f(q, D[i]) * (1 - b) + f(q + 1, D[i]) * b, B = f(q + NW, D[i + 1]) * (1 - b) + f(q + NW + 1, D[i + 1]) * b; this.tebal = (t[q] * (1 - b) + t[q + 1] * b) * (1 - a) + (t[q + NW] * (1 - b) + t[q + NW + 1] * b) * a; return A * (1 - a) + B * a; }
  perbarui(segar, warna) {
    const k = this.bak, v = k.muatan(), kunci = v * 1e4 + (k.gerak ? Math.random() : 0); const ada = v > .05; this.m.visible = this.st.visible = ada; if (!ada || Math.abs(kunci - this.kunci) < .5) return ada; this.kunci = kunci; const P = this.g.attributes.position.array, N = this.g.attributes.normal.array, F = this.g.attributes.sifat.array, { a, b } = this; let n = 0, asal = 0, tt = 0; for (let q = 0; q < k.T.length; q++) { asal += k.asal[q] * k.T[q]; tt += k.T[q]; } asal = asal / Math.max(tt, 1e-6) / 64;
    for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) { const u = i / (a - 1), w = j / (b - 1); let s = this.S(u, w); const tepi = Math.min(u, 1 - u, w * 1.4, (1 - w) * 1.4) * 3.25; s = Math.min(s, .12 + tepi * .95); s += this.tebal > .04 ? (Math.sin(i * 2.3 + j * 5.1) * Math.sin(j * 1.7 - i * 3.3)) * .035 : -.06; const p = k.uv(u * k.U, s); P[n] = p[0]; P[n + 1] = p[1]; P[n + 2] = (w - .5) * 2 * (HWD - .05); F[n / 3 * 2] = asal; F[n / 3 * 2 + 1] = segar; n += 3; }
    for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) { const q = (i, j) => (clamp(i, 0, a - 1) * b + clamp(j, 0, b - 1)) * 3, l = q(i - 1, j), r = q(i + 1, j), d = q(i, j - 1), e = q(i, j + 1), ax = P[r] - P[l], ay = P[r + 1] - P[l + 1], az = P[r + 2] - P[l + 2], bx = P[e] - P[d], by = P[e + 1] - P[d + 1], bz = P[e + 2] - P[d + 2]; let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const o = (i * b + j) * 3, h = (x * k.n[0] + y * k.n[1] < 0 ? -1 : 1) / Math.max(Math.hypot(x, y, z), 1e-9); N[o] = x * h; N[o + 1] = y * h; N[o + 2] = z * h; }
    for (const q of ['position', 'normal', 'sifat']) this.g.attributes[q].needsUpdate = true; const A = this.st.geometry.attributes; this.R.forEach((o, i) => { const s = this.S(o.u, o.w), t = this.tebal > .12 ? 1 : 0, p = k.uv(o.u * k.U, s + o.r * .25), y = i * 4; A.iP.array.set([p[0], p[1], (o.w - .5) * 2 * (HWD - .16), o.r * t], y); A.iQ.array.set(o.q, y); A.iT.array.set([asal, segar * .8, o.s, 0], y); }); A.iP.needsUpdate = A.iQ.needsUpdate = A.iT.needsUpdate = true; return true;
  }
}
