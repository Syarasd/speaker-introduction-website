// Operator otomatis: menggerakkan tuas seperti orang (tak pernah mengatur pose langsung). Dipakai tombol "Siklus gali" dan semua uji panjang.
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, S = (e, g) => clamp(e * g, -1, 1), beda = (a, b) => (a - b + 540) % 360 - 180;
const NOL = () => ({ swing: 0, boom: 0, stick: 0, bucket: 0, kiri: 0, kanan: 0 });

// kejar pose sasaran dengan tuas; selesai bila semua sendi dalam `tol` derajat atau `lama` detik lewat
export function* ke(D, T, lama = 12, tol = 1.5) {
  for (let t = 0; t < lama; t += 1 / 60) { const o = NOL(); let ok = true; for (const k in T) { const e = k === 'swing' ? beda(T[k], D.pose[k]) : T[k] - D.pose[k]; if (Math.abs(e) > tol) ok = false; o[k] = S(e, k === 'swing' ? .06 : k === 'bucket' ? .09 : .22); } if (ok) return; yield o; }
}
export function* tunggu(t) { for (let i = 0; i < t * 60; i++) yield NOL(); }

// satu gigitan pada arah `ayun` (derajat). muka = tinggi tanah yang dipijak; dasar = tinggi yang tak boleh dilewati gigi (mis. garis ramp)
export function* gigit(D, { ayun = 0, dalam = 1.6, dasar = null, stick = 60 } = {}) {
  yield* ke(D, { swing: ayun, boom: 24, stick, bucket: 94 }, 14, 3); const g0 = [...D.gigi], arah = D.pose.swing * Math.PI / 180 + D.mesin.yaw, h = D.bumi.tinggi(g0[0] - 1.2 * Math.cos(arah), g0[2] + 1.2 * Math.sin(arah));
  const tuju = r => { let y = h - dalam; if (dasar) y = Math.max(y, dasar(D.gigi[0], D.gigi[2])); return y; };
  for (let t = 0; t < 6 && D.gigi[1] > tuju() + dalam * .4; t += 1 / 60) { const o = NOL(); o.boom = -1; if (D.tahan.boom > .9) break; yield o; }
  // tarik stick sambil menggulung; bila tertahan, angkat boom sedikit seperti operator sungguhan
  for (let t = 0; t < 16; t += 1 / 60) {
    const p = D.pose, d = tuju() - D.gigi[1], macet = Math.max(D.tahan.stick, D.tahan.bucket) > .8, jumlah = p.boom + p.stick + p.bucket, u = clamp((stick - 12 - p.stick) / 24, 0, 1), penuh = D.muatan() > .97; if (p.stick < 15 || jumlah < 70) break;
    const o = NOL(); o.stick = -1; o.boom = macet ? 1 : S(d, .9); o.bucket = S((penuh ? 60 : 163 - 100 * u) - jumlah, .07); yield o;
  }
  yield* ke(D, { bucket: 60 - D.pose.boom - D.pose.stick }, 5, 3);
  for (let t = 0; t < 4 && D.pose.boom < 30; t += 1 / 60) { const o = NOL(); o.boom = 1; o.bucket = S(63 - D.pose.boom - D.pose.stick - D.pose.bucket, .12); yield o; }
}
export function* tuang(D, ayun, { stick = 46 } = {}) {
  yield* ke(D, { swing: ayun, boom: 31 }, 14, 4); yield* ke(D, { stick, bucket: 62 - 31 - stick }, 3, 4); yield* ke(D, { bucket: 126 }, 6, 2); for (let t = 0; t < 2 && D.muatan() > .01; t += 1 / 60) { const o = NOL(); o.bucket = Math.sin(t * 14) * .6; yield o; }
}
// siklus tanpa akhir untuk tombol di halaman dan uji 10 menit: menggali melebar, makin dalam, menuang ke samping
export function* siklus(D, { arah = [0, -12, 12, -24, 24], buang = 95 } = {}) { for (let i = 0; ; i++) { const a = arah[i % arah.length]; yield* gigit(D, { ayun: a, dalam: 2.3 }); yield* tuang(D, a >= 0 || i % 2 ? buang : -buang - 10); D.siklusKe = i + 1; } }
