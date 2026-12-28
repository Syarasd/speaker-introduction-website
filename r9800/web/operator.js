// Operator otomatis: menggerakkan tuas seperti orang (tak pernah mengatur pose langsung). Dipakai tombol "Siklus gali" dan semua uji panjang.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, S = (e, g) => clamp(e * g, -1, 1), beda = (a, b) => (a - b + 540) % 360 - 180;
const NOL = () => ({ swing: 0, boom: 0, stick: 0, bucket: 0, kiri: 0, kanan: 0 });

// kejar pose sasaran dengan tuas; selesai bila semua sendi dalam `tol` derajat atau `lama` detik lewat
export function* ke(D, T, lama = 12, tol = 1.5) {
  for (let t = 0; t < lama; t += 1 / 60) { const o = NOL(); let ok = true; for (const k in T) { const e = k === 'swing' ? beda(T[k], D.pose[k]) : T[k] - D.pose[k]; if (Math.abs(e) > tol) ok = false; o[k] = S(e, k === 'swing' ? .06 : k === 'bucket' ? .09 : .22); } if (ok) return; yield o; }
}
export function* tunggu(t) { for (let i = 0; i < t * 60; i++) yield NOL(); }

// satu gigitan pada arah `ayun` (derajat). muka = tinggi tanah yang dipijak; dasar = tinggi yang tak boleh dilewati gigi (mis. garis ramp)
export function* gigit(D, { ayun = 0, dalam = 1.6, dasar = null, stick = 60, akhir = 26 } = {}) {
  yield* ke(D, { swing: ayun, boom: 24, stick, bucket: 94 }, 14, 3); const g0 = [...D.gigi], arah = D.pose.swing * Math.PI / 180 + D.mesin.yaw, h = D.bumi.tinggi(g0[0] - 1.2 * Math.cos(arah), g0[2] + 1.2 * Math.sin(arah));
  const tuju = r => { let y = h - dalam; if (dasar) y = Math.max(y, dasar(D.gigi[0], D.gigi[2])); return y; };
  for (let t = 0; t < 6 && D.gigi[1] > tuju() + dalam * .4; t += 1 / 60) { const o = NOL(); o.boom = -1; if (D.tahan.boom > .9) break; yield o; }
  // tarik stick sambil menggulung; bila tertahan, angkat boom sedikit seperti operator sungguhan
  for (let t = 0; t < 16; t += 1 / 60) {
    const p = D.pose, d = tuju() - D.gigi[1], macet = Math.max(D.tahan.stick, D.tahan.bucket) > .8, jumlah = p.boom + p.stick + p.bucket, u = clamp((stick - 12 - p.stick) / (36 - akhir * .8), 0, 1), penuh = D.muatan() > .97; if (p.stick < akhir || jumlah < 70) break;
    const o = NOL(); o.stick = -1; o.boom = macet ? 1 : S(d, .9); o.bucket = S((penuh ? 60 : 163 - 100 * u) - jumlah, .07); yield o;
  }
  // gulung sambil mengangkat supaya bucket keluar tegak, bukan menyeret tanah ke depan track
  for (let t = 0; t < 5 && D.pose.boom + D.pose.stick + D.pose.bucket > 63; t += 1 / 60) { const o = NOL(); o.bucket = S(60 - D.pose.boom - D.pose.stick - D.pose.bucket, .1); if (akhir > 15) o.boom = .7; yield o; }
  for (let t = 0; t < 4 && D.pose.boom < 30; t += 1 / 60) { const o = NOL(); o.boom = 1; o.bucket = S(63 - D.pose.boom - D.pose.stick - D.pose.bucket, .12); yield o; }
}
// ratakan tanggul di depan track: punggung bucket mendorongnya keluar ke arah galian
export function* dorong(D, { ayun = 0, dasar }) {
  const M = D.mesin, r = () => Math.hypot(D.gigi[0] - M.p[0], D.gigi[2] - M.p[2]), y = () => dasar(D.gigi[0], D.gigi[2]) + .12; yield* ke(D, { swing: ayun, boom: 14, stick: 6, bucket: 104 }, 14, 3);
  for (let t = 0; t < 5 && D.gigi[1] > y() + .25; t += 1 / 60) { const o = NOL(); o.boom = -.8; if (D.tahan.boom > .95) break; yield o; }
  for (let t = 0; t < 9 && r() < 11.5; t += 1 / 60) { const o = NOL(), p = D.pose; o.stick = .9; o.boom = S(y() - D.gigi[1], 1.2); o.bucket = S(126 + (r() - 7) * 6 - p.boom - p.stick - p.bucket, .08); yield o; }
  for (let t = 0; t < 1.6; t += 1 / 60) { const o = NOL(); o.boom = 1; yield o; }
}
export function* tuang(D, ayun, { stick = 46 } = {}) {
  yield* ke(D, { swing: ayun, boom: 31 }, 14, 4); yield* ke(D, { stick, bucket: 62 - 31 - stick }, 3, 4); yield* ke(D, { bucket: 126 }, 6, 2); for (let t = 0; t < 2 && D.muatan() > .01; t += 1 / 60) { const o = NOL(); o.bucket = Math.sin(t * 14) * .6; yield o; }
}
// siklus tanpa akhir untuk tombol di halaman dan uji 10 menit: menggali melebar dan makin dalam, menuang ke samping,
// menyisakan lereng aman di depan track, lalu mundur bila yang terjangkau sudah habis
export function* siklus(D, { arah = [0, -13, 13, -26, 26], buang = 95 } = {}) {
  const M = D.mesin, aman = (x, z) => { const r = Math.hypot(x - M.p[0], z - M.p[2]); return M.p[1] - clamp((r - 8.2) * .85, 0, 6); };
  // rata-rata tebal tanah yang masih boleh diambil di arah `a`
  const sisa = a => { let s = 0, n = 0; const t = a * Math.PI / 180 + M.yaw; for (let r = 10; r <= 16; r += .5) for (const w of [-1.6, 0, 1.6]) { const x = M.p[0] + Math.cos(t) * r + Math.sin(t) * w, z = M.p[2] - Math.sin(t) * r + Math.cos(t) * w; s += Math.max(0, D.bumi.tinggi(x, z) - aman(x, z)); n++; } return s / n; };
  if (D.muatan() > .15) yield* tuang(D, buang);
  for (let i = 0; ;) {
    let a = 0, v = 0; arah.forEach((t, k) => { const s = sisa(t) * (1 - ((k - i) % arah.length + arah.length) % arah.length * .06); if (s > v) { v = s; a = t; } });
    if (v < 2.1) { yield* ke(D, { swing: 0, boom: 28, stick: 25, bucket: 10 }, 12, 4); const p = [...M.p]; for (let t = 0; t < 12 && Math.hypot(M.p[0] - p[0], M.p[2] - p[2]) < 5; t += 1 / 60) { const o = NOL(); o.kiri = o.kanan = -1; yield o; } yield* tunggu(1); D.mundur = (D.mundur || 0) + 1; if (D.mundur % 40 === 0) return; continue; }
    yield* gigit(D, { ayun: a, dalam: 2.3, dasar: aman }); yield* tuang(D, i % 2 ? buang : -buang - 8); D.siklusKe = ++i;
  }
}
