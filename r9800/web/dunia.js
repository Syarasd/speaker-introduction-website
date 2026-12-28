// Inti simulasi: hidrolik -> pose -> track -> bucket memotong tanah -> muatan -> batu -> longsor. Langkah tetap 1/60 s, tanpa three.js.
import { Bak, HW, PROFIL, NU, NW, kali } from './bak.js';
import { Kerikil } from './kerikil.js';
import { Mesin } from './mesin.js';
import { Rantai } from './gerak.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, SENDI = ['swing', 'boom', 'stick', 'bucket'], DS = { swing: .25, boom: .35, stick: .35, bucket: .8 };          // DS = geser coba tiap sendi, derajat

export class Dunia {
  constructor(cfg, PV, bumi, nBatu) {
    this.cfg = cfg; this.bumi = bumi; this.rantai = new Rantai(PV); this.bak = new Bak(cfg); this.batu = new Kerikil(cfg, nBatu, bumi); this.mesin = new Mesin(cfg, bumi, this.rantai); this.pose = { swing: 0, boom: 23, stick: 21, bucket: 12, ladder: 0 }; this.v = { swing: 0, boom: 0, stick: 0, bucket: 0, kiri: 0, kanan: 0 }; this.M = new Float64Array(12); this.Mp = null; this.Ms = new Float64Array(12); this.Mt = new Float64Array(12);
    this.tahan = { swing: 0, boom: 0, stick: 0, bucket: 0 }; this.tuasB = 0; this.gali = 0; this.tumpah = 0; this.goyang = 0; this.dituang = 0; this.t = 0; this.jejak = [0, 0]; this.fase = [0, 0]; this.debu = []; this.galiTotal = 0; this.awal = 0; this.pesan = null; this.dasarGali = 0; this.vp = [0, 0, 0]; this.pakaiHidrolik = true; this.gigi = [0, 0, 0]; this.kunci = false; this.diangkut = 0; this.dipindah = 0; this.lamaGali = 9;
  }
  // matriks dunia bucket (3x4) untuk satu pose dan letak mesin sekarang
  matriks(pose, out) {
    const h = this.rantai.hitung(pose), a = pose.swing * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), ck = Math.cos(h.tk), sk = Math.sin(h.tk), R = this.mesin.R, p = this.mesin.p, [x, y] = h.J; const m = [ca * ck, -ca * sk, sa, sk, ck, 0, -sa * ck, sa * sk, ca], t = [ca * x, y, -sa * x];
    for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) out[i * 4 + j] = R[i * 3] * m[j] + R[i * 3 + 1] * m[3 + j] + R[i * 3 + 2] * m[6 + j]; out[i * 4 + 3] = R[i * 3] * t[0] + R[i * 3 + 1] * t[1] + R[i * 3 + 2] * t[2] + p[i]; } this.h = h; return out;
  }
  titik(M, x, y, z, o = [0, 0, 0]) { return kali(M, [x, y, z], o); }
  muatan() { return this.bak.pecahan(); }
  // bucket muncul langsung di pose ini: tanah di tempatnya didesak keluar, bukan dihapus
  tanam() { const M = this.matriks(this.pose, this.M); this.Mp = Float64Array.from(M); const b = this.bak; b.sapu(this.bumi, M, M, this.cfg.clock.step); if (b.dorong.length) b.sebarDorong(this.bumi, 0, 0, M[3], M[11], null, 0); }
  // letak dan pose awal; tanah pulih bila `tanah`
  ulang(tanah, x = 0, z = 0, yaw = 0) { if (tanah) { this.batu.bersih(); this.bak.kosongkan(); this.bumi.pulihkan(); this.awal = this.diangkut = this.dituang = this.dipindah = this.galiTotal = 0; } for (const k in this.v) this.v[k] = 0; for (const k in this.tahan) this.tahan[k] = 0; this.tuasB = 0; this.bumi.pusat(x, z, true); this.mesin.letakDiTanah(x, z, yaw); this.Mp = null; this.bak.vp = null; this.mesin.luar.fill(0); }
  // muatan dibawa pergi (truk): keluar dari tambang, tetapi tetap tercatat di neraca
  angkut() { const v = this.bak.muatan(); this.diangkut += v; this.bak.kosongkan(); return v; }
  // alat uji: lubang sedalam d meter di bawah mesin
  lubangUji(d, r = 30) { const p = this.mesin.p, x = p[0], z = p[2]; this.batu.bersih(); this.bak.kosongkan(); this.bumi.dasar.lubang = d ? { x, z, r, d } : null; this.ulang(true, x, z, this.mesin.yaw); }
  get sibuk() { return this.batu.aktif > 0 || this.bumi.hidup > 0 || this.bak.gerak || this.bak.debit > 1e-3 || (!this.kunci && this.mesin.diam <= 30); }
  isiPenuh(f = 1) {                    // muatan untuk pose pajangan; dicatat sebagai material yang ditambahkan, bukan hasil galian
    const b = this.bak, dulu = b.muatan(); b.kosongkan(); if (f > 0) { const V = f * this.cfg.load.capacity / b.dA, P = b.puncak(.98); let lo = -3, hi = 3; const isi = s => { let v = 0; for (let q = 0; q < P.length; q++) { const t = Math.max(0, Math.min(P[q], b.D[q / NW | 0] + s)); b.T[q] = t; v += t; } return v; }; for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; isi(m) < V ? lo = m : hi = m; } b.asal.fill(40); } this.awal += b.muatan() - dulu;
  }
  // gaya tahan (kN) bila bucket bergeser dari M ke M1, dibagi jarak gigi; hanya mengintip, tak memotong
  intip(M, M1, jarak) {
    const { bak, bumi } = this, C = bumi.C, [x0, x1, z0, z1] = bak.kotak(M1), ex = M1[4], ey = M1[5], ez = M1[6], { H, B } = bumi, g = this.cfg.ground; let F = 0; if (!bumi.dalam((x0 + x1) / 2, (z0 + z1) / 2, 8)) return 0; const n = 2, A = C * C * n * n;
    for (let j = Math.ceil(z0 / C); j <= z1 / C; j += n) for (let i = Math.ceil(x0 / C); i <= x1 / C; i += n) { const x = i * C, z = j * C, q = (j & 1023) << 10 | (i & 1023), px = x - M1[3], py = -M1[7], pz = z - M1[11]; if (!bak.kolom(bak.hG, M1[0] * px + M1[4] * py + M1[8] * pz, M1[1] * px + M1[5] * py + M1[9] * pz, M1[2] * px + M1[6] * py + M1[10] * pz, ex, ey, ez)) continue; const y0 = bak.r0, h = H[q]; if (h <= y0 + .002) continue; const dh = Math.min(h, bak.r1) - y0, ym = y0 + dh / 2, ax = x - M[3], ay = ym - M[7], az = z - M[11], p0 = M[0] * ax + M[4] * ay + M[8] * az, p1 = M[1] * ax + M[5] * ay + M[9] * az, p2 = M[2] * ax + M[6] * ay + M[10] * az, s = (p0 - bak.a[0]) * bak.n[0] + (p1 - bak.a[1]) * bak.n[1], mulut = s > -.12 && Math.abs(p2) < HW + .02;
      if (!mulut && dh < g.rub) continue; const gem = Math.max(0, h - Math.max(B[q], y0)), asli = Math.max(0, dh - gem); let k = gem * g.looseCut; if (asli > 0) k += asli * bumi.keras(q, x, z) * (1 + g.depthHarder * Math.max(0, h - y0)); F += k * A * (mulut ? 1 : g.pushFactor); }
    return F / jarak;
  }
  hidrolik(m, dt) {
    const c = this.cfg, H = c.hydraulics, B = c.limits, { pose, v, tahan } = this, isi = Math.min(1.1, this.muatan()), minta = Math.abs(m.boom) + Math.abs(m.stick) + Math.abs(m.bucket), alir = Math.min(1, 1.9 / Math.max(minta, 1e-3)), berat = Math.min(isi, 1) * .28; let gerak = false;
    const gigi = this.titik(this.M, -.7, 4.47, 0), dekat = gigi[1] - 3 < this.bumi.tinggi(gigi[0], gigi[2]) || this.bak.kotak(this.M)[4] < this.bumi.tinggi(this.M[3], this.M[11]) + 1.5, maks = { swing: H.swingForce, boom: m.boom < 0 ? H.boomDownForce : H.boomForce, stick: H.digForce, bucket: H.breakoutForce };
    // gerak gabungan: menarik stick sambil mengangkat boom sedikit membuat gigi meluncur, bukan menekan lantai bucket ke tanah
    let Fg = Infinity; const ikut = SENDI.filter(k => Math.abs(m[k]) > .06); if (dekat && ikut.length > 1) { const w = Math.max(...ikut.map(k => Math.abs(m[k]) * H.speed[k] / DS[k])), q = { ...pose }; for (const k of ikut) q[k] += m[k] * H.speed[k] / w; this.matriks(q, this.Mt); const a = this.titik(this.M, -1, 3.2, 0), b = this.titik(this.Mt, -1, 3.2, 0), s = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (s > 1e-4) Fg = this.intip(this.M, this.Mt, s); }
    for (const k of SENDI) {
      // tahanan tanah untuk arah gerak sendi ini saja: mengangkat keluar dari tanah tidak tertahan
      let r = 0; if (dekat && Math.abs(m[k]) > .02) { const d = Math.sign(m[k]) * DS[k], q = { ...pose, [k]: pose[k] + d }; this.matriks(q, this.Mt); const a = this.titik(this.M, -1, 3.2, 0), b = this.titik(this.Mt, -1, 3.2, 0), s = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (s > 1e-4) r = Math.min(this.intip(this.M, this.Mt, s), Fg) / maks[k]; } tahan[k] += (r - tahan[k]) * (1 - Math.exp(-dt / (r > tahan[k] ? .05 : .10))); const g = clamp(1 - tahan[k] ** 1.4, 0, 1);
      let t = m[k] * H.speed[k] * (k === 'swing' ? 1 - .3 * Math.min(isi, 1) : alir) * g; if (k === 'boom') t *= t > 0 ? 1 - berat : 1.15;
      if (k === 'bucket') t = this.lajuBucket(m.bucket, Math.min(isi, 1), alir * g, dt); else if (B[k]) { const [a, b] = B[k], s = t > 0 ? b - pose[k] : pose[k] - a; t *= clamp(s / 3.5, 0, 1); }
      const rem = Math.sign(t - v[k]) !== Math.sign(v[k]), A = H.accel[k] * (rem ? 1.5 : 1) * dt * (tahan[k] > .3 && rem ? 4 : 1), s0 = v[k]; v[k] += clamp(t - v[k], -A, A); if (Math.abs(v[k]) < 1e-3 && !t) v[k] = 0; if (k !== 'swing' && Math.abs(s0) > H.speed[k] * .5 && !t && m[k] === 0) this.goyang = Math.max(this.goyang, .25);
      if (v[k]) { pose[k] += v[k] * dt; if (B[k]) { const p = clamp(pose[k], ...B[k]); if (p !== pose[k]) { v[k] = 0; pose[k] = p; } } else pose[k] = (pose[k] + 540) % 360 - 180; gerak = true; }
    }
    this.macet = Math.max(tahan.boom * +(Math.abs(m.boom) > .3), tahan.stick * +(Math.abs(m.stick) > .3), tahan.bucket * +(Math.abs(m.bucket) > .3), tahan.swing * +(Math.abs(m.swing) > .3)); this.alir = clamp((Math.abs(v.boom) / H.speed.boom + Math.abs(v.stick) / H.speed.stick + Math.abs(v.bucket) / H.speed.bucket) / 1.9, 0, 1); return gerak;
  }
  lajuBucket(tuas, isi, alir, dt) {    // tuas dilunakkan, laju piston tetap lewat linkage, lebih lambat saat mengangkat muatan, bantalan di kedua ujung
    const H = this.cfg.hydraulics, [a, b] = this.cfg.limits.bucket, p = this.pose; this.tuasB += (tuas - this.tuasB) * (1 - Math.exp(-H.bucketJerk * dt)); if (!tuas && Math.abs(this.tuasB) < .01) this.tuasB = 0; const s = this.tuasB > 0 ? b - p.bucket : p.bucket - a, u = clamp(s / H.bucketSoftStop, 0, 1), henti = s <= 1e-3 ? 0 : H.bucketCreep + (1 - H.bucketCreep) * u * u * (3 - 2 * u);
    return this.tuasB * Math.min(H.speed.bucket, H.bucketCylinderSpeed / Math.max(this.rantai.laju(p), 1e-4)) * alir * henti * (this.tuasB < 0 ? 1 - H.bucketLoadSlow * isi : 1);
  }
  jalan(m, dt) { const c = this.cfg.machine, maks = c.speed * (this.turbo ? c.fast : 1), { v, pose } = this; for (const k of ['kiri', 'kanan']) { const t = m[k] * maks * (pose.ladder > 3 ? 0 : 1); v[k] += clamp(t - v[k], -dt * maks * 1.4, dt * maks * 1.4); if (Math.abs(v[k]) < 1e-4) v[k] = 0; } return Math.abs(v.kiri) + Math.abs(v.kanan); }
  tabrak(M) {                          // bucket tak boleh masuk ke badan sendiri; kembalikan dalamnya
    const R = this.mesin.R, p = this.mesin.p, a = this.pose.swing * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), o = [0, 0, 0]; let d = 0; for (const k of [0, 1, 3, 5, 7]) for (const z of [-2.3, 0, 2.3]) { kali(M, [PROFIL[k][0], PROFIL[k][1], z], o); const x = o[0] - p[0], y = o[1] - p[1], w = o[2] - p[2], X = R[0] * x + R[3] * y + R[6] * w, Y = R[1] * x + R[4] * y + R[7] * w, Z = R[2] * x + R[5] * y + R[8] * w; if (Y < 3.35 && Y > -.2) d = Math.max(d, Math.min(5.6 - Math.abs(X), 4.4 - Math.abs(Z), 3.35 - Y)); const xu = ca * X - sa * Z; if (Y > 3.6 && Y < 9.9) d = Math.max(d, 3.3 - xu); } return d;
  }

  // satu langkah tetap. m = perintah {swing, boom, stick, bucket, kiri, kanan} -1..1; tanpa hidrolik, pose diatur dari luar
  langkah(dt, m) {
    const { bumi, bak, batu, mesin, pose } = this; this.t += dt; this.debu.length = 0; const lama = { ...pose, ...(this.poseL || {}) }; let gerak = true; if (!this.Mp) { this.matriks(pose, this.M); this.Mp = Float64Array.from(this.M); }
    const p0 = { swing: pose.swing, boom: pose.boom, stick: pose.stick, bucket: pose.bucket }; if (m && this.pakaiHidrolik) gerak = this.hidrolik(m, dt); const jl = m ? this.jalan(m, dt) : 0;
    // ---- badan mesin
    mesin.swing = pose.swing * Math.PI / 180; mesin.titikBerat(pose, this.h || this.rantai.hitung(pose), bak.ton()); if (!this.kunci) mesin.langkah(dt, this.v.kiri, this.v.kanan); const maju = (mesin.v[0] * mesin.R[0] + mesin.v[1] * mesin.R[3] + mesin.v[2] * mesin.R[6]); this.laju = maju; this.fase[0] += this.v.kiri * dt; this.fase[1] += this.v.kanan * dt; if (mesin.diam < 30) { this.remuk(); this.jejak[0] += Math.hypot(...mesin.v) * dt + Math.abs(mesin.w[1]) * 3 * dt; if (this.jejak[0] > .18 && mesin.sentuh > 12) { this.jejak[0] = 0; this.cetak(0); this.cetak(1); } } bumi.pusat(mesin.p[0], mesin.p[2]); bak.tenang = !this.pakaiHidrolik;
    // ---- bucket
    const M = this.matriks(pose, this.Ms); if (m && gerak && this.pakaiHidrolik) { const d1 = this.tabrak(M); if (d1 > .02 && d1 > (this.dT || 0) + 1e-4) { Object.assign(pose, p0); for (const k of SENDI) this.v[k] = 0; this.matriks(pose, this.Ms); this.goyang = 1; this.pesan = 'badan'; } else this.dT = d1; } const Mp = this.Mp; Mp.set(this.M); this.M.set(this.Ms);
    let jauh = 0; const a = [0, 0, 0], b = [0, 0, 0]; for (const p of bak.tepi) for (const s of [-HW, HW]) { kali(Mp, [p[0], p[1], s], a); kali(this.M, [p[0], p[1], s], b); jauh = Math.max(jauh, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); }
    kali(this.M, [-.7, 4.47, 0], this.gigi); const pusat = kali(this.M, [-1.9, 1.7, 0], [0, 0, 0]), pusat0 = kali(Mp, [-1.9, 1.7, 0], [0, 0, 0]), vb = [0, 1, 2].map(k => (pusat[k] - pusat0[k]) / dt); if (jauh > 4) { this.Mp.set(this.M); bak.vp = null; jauh = .01; vb.fill(0); } else if (!this.pakaiHidrolik) { const s = Math.hypot(...vb); if (s > 5) for (let k = 0; k < 3; k++) vb[k] *= 5 / s; } const v = bak.vol; v.gali = v.dorong = v.gaya = v.gayaD = 0; this.vb = vb;
    if (jauh > 1e-5) {
      const n = Math.min(24, Math.ceil(jauh / (bumi.C * .7))); let A = Mp; const X = this.sub ||= [new Float64Array(12), new Float64Array(12)]; for (let k = 1; k <= n; k++) { const T = X[k & 1], f = k / n; if (k === n) T.set(this.M); else for (let i = 0; i < 12; i++) T[i] = Mp[i] + (this.M[i] - Mp[i]) * f; bak.sapu(bumi, A, T, dt / n); if (bak.dorong.length) bak.sebarDorong(bumi, vb[0], vb[2], pusat[0], pusat[2], (x, y, z, vol, as) => { if (vol < 4e-5) return false; const s = .75 + .5 * bumi.acak(); batu.asalD = as; this.lemparD = (this.lemparD || 0) + vol; this.titikD = [x, Math.max(y, bumi.tinggi(x, z)) + .1, z, s]; return true; }, this.cfg.stones.throwShare); A = T; }
      if (this.lemparD > 0) { const P = this.titikD, s = P[3]; batu.curah(this.lemparD, dt, batu.asalD, .7, o => { const w = (bumi.acak() - .5) * 2.2; o[0] = P[0] + w * (vb[2] ? .8 : 0); o[1] = P[1] + bumi.acak() * .3; o[2] = P[2] + w * .8; o[3] = vb[0] * s + (bumi.acak() - .5) * .8; o[4] = Math.max(0, vb[1]) * .7 + .6 + bumi.acak() * 1.2 + Math.hypot(vb[0], vb[2]) * .22; o[5] = vb[2] * s + (bumi.acak() - .5) * .8; }); this.lemparD = 0; }
      if (v.gali + v.dorong > 1e-5) batu.sentuh(bumi.atap, (x, z) => bumi.sel(x, z), vb, (x, y, z) => { const u = this.M, ax = x - u[3], ay = y - u[7], az = z - u[11], q = u[0] * ax + u[4] * ay + u[8] * az, w = u[1] * ax + u[5] * ay + u[9] * az; return (q - bak.a[0]) * bak.n[0] + (w - bak.a[1]) * bak.n[1] < .5; });
    } this.galiTotal += v.gali; this.laluGali = v.gali / dt; this.lamaGali = v.gali + v.dorong > 1e-4 ? 0 : this.lamaGali + dt;
    // ---- reaksi: tanah yang dipotong menahan bucket, dan lewat lengan mendorong balik badan mesin
    { const L = mesin.luar, d = Math.hypot(...vb) * dt, E = v.gaya + v.gayaD * this.cfg.ground.pushFactor, F = m && d > 1e-5 ? Math.min(E / Math.max(d, 2e-4), this.cfg.machine.reaction) * 1000 : 0, k = 1 - Math.exp(-dt / .06), n = Math.max(Math.hypot(...vb), 1e-6); for (let i = 0; i < 3; i++) { L[i] += (-vb[i] / n * F - L[i]) * k; mesin.titikL[i] = pusat[i]; } }
    // ---- muatan dan tumpahan
    bak.dalamTanah = this.lamaGali < .15; const t = bak.langkah(dt, this.M, bumi); if (t > 0) { const w = t * bak.k * this.cfg.load.density; this.dituang += w; if (this.lamaGali > .6 && bak.un < .6) this.dipindah += w; this.keluar(dt); } const tp = clamp(bak.debit / 9, 0, 1); this.tumpah += (tp - this.tumpah) * Math.min(1, dt * 8);
    // ---- batu dan longsor
    batu.langkah(dt); bumi.longsor(dt); const laju = (v.gali + v.dorong) / dt; this.gali += (clamp(laju / 7, 0, 1) - this.gali) * Math.min(1, dt * 10); if (this.gali > .3) this.goyang = Math.max(this.goyang, this.gali * .45); this.goyang = Math.max(0, this.goyang - dt * 1.8); this.dasarGali = bumi.dasar.asli(this.gigi[0], this.gigi[2]) - this.gigi[1]; return gerak;
  }
  // tumpahan keluar dari sel tepi muatan sebagai batu yang mewarisi kecepatan bucket
  keluar(dt) {
    const { bak, batu, bumi, M, Mp } = this, K = bak.keluarB, o = [0, 0, 0], o2 = [0, 0, 0]; let tot = 0, asal = 0; const L = this.antre ||= new Float64Array(K.length); for (let q = 0; q < K.length; q++) { tot += K[q]; asal += K[q] * bak.asal[q]; L[q] = K[q]; } if (tot <= 0) return; asal /= tot; let kum = 0; const cum = this.cum ||= new Float64Array(K.length); for (let q = 0; q < K.length; q++) { kum += L[q]; cum[q] = kum; }
    batu.curah(tot, dt, asal, .85, r => { const x = bumi.acak() * kum; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; cum[m] < x ? lo = m + 1 : hi = m; } const i = lo / NW | 0, j = lo % NW, u = (i + bumi.acak()) * bak.du, w = -2.27 + (j + bumi.acak()) * bak.dw, s = Math.min(bak.T[lo] - bak.D[i], .3) + .08; let U = u, W = w; if (bak.un > .3) { if (i === NU - 1 && bak.ut < .02) U = bak.U + .25; else if (i === 0 && bak.ut > -.02) U = -.25; if (j === 0) W = -HW - .22; else if (j === NW - 1) W = HW + .22; } const p = bak.uv(U, s); kali(M, [p[0], p[1], W], o); kali(Mp, [p[0], p[1], W], o2); r[0] = o[0]; r[1] = o[1]; r[2] = o[2]; const k = 1 / dt; r[3] = (o[0] - o2[0]) * k + (bumi.acak() - .5) * .7; r[4] = (o[1] - o2[1]) * k - bumi.acak() * .5; r[5] = (o[2] - o2[2]) * k + (bumi.acak() - .5) * .7; }, tot);
    this.titikTumpah = o.slice();
  }
  // gundukan gembur di bawah titik track yang menanggung beban berlebih remuk dan terdesak ke samping
  remuk() {
    const { bumi, mesin: m } = this, R = m.R, g = this.cfg.machine, nom = m.m * 9.81 / m.nB; for (let i = 0; i < m.nB; i++) { const k = m.fn[i] / nom - g.crushAbove; if (k <= 0) continue; const p = m.T[i], X = m.p[0] + R[0] * p[0] + R[1] * p[1] + R[2] * p[2], Z = m.p[2] + R[6] * p[0] + R[7] * p[1] + R[8] * p[2], q0 = bumi.sel(X, Z), t = bumi.M[q0] * bumi.S[q0]; if (t < .1) continue; const e = Math.min(t - .06, k * g.crushRate / 60), i0 = Math.round(X / bumi.C), j0 = Math.round(Z / bumi.C); let v = 0, a = 0;
      for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) { const q = ((j0 + b) & 1023) << 10 | ((i0 + c) & 1023), h = Math.min(e, bumi.M[q] * bumi.S[q]); if (h <= 0) continue; v += bumi.ambil(q, h, X, Z) * bumi.A; a += bumi.o.asal * bumi.A; } if (v <= 0) continue; const s = (p[2] > 0 ? 1 : -1) * (bumi.acak() < .5 ? -1 : 1), w = 1.25 + bumi.acak() * .9; bumi.tabur(X + R[2] * s * w, Z + R[8] * s * w, v, a / v, .4, 90); }
  }
  // track: kerikil gembur memadat, yang lebih tinggi dari pad terdorong ke pinggir, rusuk pad tercetak
  cetak(sisi) {
    const { bumi, mesin } = this, C = bumi.C, R = mesin.R, p = mesin.p, g = this.cfg.ground, z0 = sisi ? 3.35 : -3.35, rit = this.rit || .57, f = ((-this.fase[sisi] % rit) + rit) % rit, x = [0, 0, 0]; let q0 = -1, sx = 0, sz = 0; if (R[4] < .8) return;
    for (let u = -4.35; u <= 4.35; u += C * .8) for (let w = -.80; w <= .80; w += C * .8) { const X = p[0] + R[0] * u + R[2] * (z0 + w), Z = p[2] + R[6] * u + R[8] * (z0 + w), Y = p[1] + R[3] * u + R[5] * (z0 + w), q = bumi.sel(X, Z); let h = bumi.H[q]; if (h < Y - .03) continue; const t = bumi.M[q]; if (t > 0) { const s1 = Math.max(1 + g.packed, bumi.S[q] - .05); bumi.S[q] = s1; h = bumi.H[q] = bumi.B[q] + t * s1; } if (h > Y + .10) { const e = bumi.ambil(q, h - Y - .06, X, Z), o = bumi.o.asal / Math.max(e, 1e-9), k = (w >= 0 ? 1 : -1) * (.95 - Math.abs(w)) + (w >= 0 ? .1 : -.1); if (e > 0) bumi.tabur(X + R[2] * k * 1.3, Z + R[8] * k * 1.3, e * bumi.A, o, .15, 120); }
      const k = ((u - f) % rit + rit) % rit / rit; bumi.R[q] = k < .20 ? 9 : k < .28 || k > .92 ? 2 : -5; bumi.F[q] = Math.min(255, bumi.F[q] + 6); bumi.sentuh(q, 4); sx = X; sz = Z; q0 = q; } }
  // neraca material (m3 padat): perubahan tanah + muatan + batu yang masih bergerak - yang ditambahkan untuk pajangan; seharusnya nol
  neraca() { const tanah = this.bumi.audit(), muat = this.bak.muatan() , udara = this.batu.diUdara(); let sela = 0; for (const v of this.bak.isiB) sela += v; return { tanah, muat: muat + sela, udara, awal: this.awal, diangkut: this.diangkut, selisih: tanah + muat + sela + udara + this.diangkut - this.awal, digali: this.galiTotal }; }
}
