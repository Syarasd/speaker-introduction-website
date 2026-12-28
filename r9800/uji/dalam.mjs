// Kedalaman: menggali ramp di depan mesin, menuruninya, menggali lagi, sampai `target` meter. Semua lewat tuas; muatan diangkut truk (tercatat di neraca).
// Pemakaian: node dalam.mjs [turun m=50] [kemiringan=0.33] [lubang awal m=0] [hidrolik x kali lebih cepat=1]
import { buat, satu, O, CFG, cek, f, waktu, NOL } from './alat.mjs'; const [, , target = 50, miring = .33, awal = 0, cepat = 1] = process.argv.map(Number);
// hidrolik dipercepat hanya untuk memperpendek uji: tanah, batu, dan badan mesin tetap memakai fisika yang sama
if (cepat > 1) { const H = CFG.hydraulics; for (const k in H.speed) { H.speed[k] *= cepat; H.accel[k] *= cepat; } H.bucketCylinderSpeed *= cepat; for (const k of ['digForce', 'breakoutForce', 'boomForce', 'swingForce']) H[k] *= Math.sqrt(cepat); CFG.machine.speed *= Math.sqrt(cepat); } const Z0 = -2, D = buat({ n: 1400, x: awal ? 0 : -112, z: awal ? 0 : Z0 }); if (awal) D.lubangUji(awal);
const M = D.mesin, B = D.bumi, x0 = M.p[0] + 5.5, y0 = M.p[1] + .05, zT = M.p[2], garis = x => { const u = Math.max(0, x - x0); return y0 - miring * (u < 8 ? u * u / 16 : u - 4); }, c = (v, a, b) => Math.min(b, Math.max(a, v)), t0 = Date.now(); let gigitan = 0, maju = 0, jatuh = 0, mxMiring = 0, macet = 0;
const jalan = m => { satu(D, m); mxMiring = Math.max(mxMiring, M.miring); if (M.p[1] < B.tinggi(M.p[0], M.p[2]) - 2.5) jatuh++; };
// tanah di atas garis ramp pada busur ayun `a` (derajat): volume kasar di jangkauan
const sisa = a => { let s = 0, n = 0; for (let r = 9; r <= 15; r += .5) for (const w of [-1.5, 0, 1.5]) { const t = a * Math.PI / 180 + M.yaw, x = M.p[0] + Math.cos(t) * r + Math.sin(t) * w, z = M.p[2] - Math.sin(t) * r + Math.cos(t) * w; if (Math.abs(z - zT) > 7.2) continue; s += Math.max(0, B.tinggi(x, z) - garis(x)); n++; } return n ? s / n : 0; };
function* kerja() {
  while (M.p[1] > y0 - target) {
    for (let k = 0; k < 40; k++) { let a = 0, v = 0; for (const t of [0, -13, 13, -26, 26]) { const s = sisa(t) * (1 - Math.abs(t) * .004); if (s > v) { v = s; a = t; } } if (v < .75) break; const tinggi = v > 3; yield* O.gigit(D, { ayun: a, dalam: tinggi ? 3 : 2.4, stick: k % 3 === 1 ? 50 : 60, dasar: garis }); D.angkut(); gigitan++; }
    for (const a of [-24, -8, 8, 24]) yield* O.dorong(D, { ayun: a, dasar: garis }); yield* O.ke(D, { swing: 0, boom: 30, stick: 30, bucket: 5 }, 12, 3); const xt = M.p[0] + 2.6; let t = 0; while (M.p[0] < xt && t < 16) { const o = NOL(), e = c(M.yaw * 2.2 - (M.p[2] - zT) * .12, -.5, .5); o.kiri = c(.9 + e, -1, 1); o.kanan = c(.9 - e, -1, 1); t += 1 / 60; yield o; } if (t >= 16) macet++; maju++; for (let i = 0; i < 40; i++) yield NOL();
    if (maju % 4 === 0) { const q = D.neraca(); console.log(`  x ${f(M.p[0], 1)} kedalaman ${f(y0 - M.p[1], 1)} m, ${gigitan} gigitan, digali ${f(q.digali, 0)} m3, miring ${f(M.miring, 1)}, selisih ${q.selisih.toExponential(1)}, ${f(D.t / 60, 0)} menit simulasi, ${f((Date.now() - t0) / 1000, 0)} s`); }
    if (macet > 8) break;
  }
}
for (const m of kerja()) jalan(m);
let nan = 0; for (const v of B.H) if (!Number.isFinite(v)) nan++; const q = D.neraca(), d = y0 - M.p[1]; cek(`mencapai ${target} m`, d >= target - .5, `mesin ${f(d, 1)} m di bawah titik awal (${f(d + awal, 1)} m di bawah muka asli), ${gigitan} gigitan, ${maju} kali maju, ${f(D.t / 3600, 1)} jam simulasi`); cek('tak pernah jatuh menembus tanah', !jatuh && !nan, `kemiringan terbesar ${f(mxMiring, 1)}`); cek('neraca', Math.abs(q.selisih) / Math.max(q.digali, 1) < .01, `${q.selisih.toExponential(2)} m3 dari ${f(q.digali, 0)} m3, ${B.simpan.size} petak tersimpan di luar jendela`); console.log('  ' + waktu(D.H.slice(-200000)));
