// Kinematika murni (tanpa three.js): boom, stick, bucket, rocker, link, silinder. Rumusnya sama dengan ../rig.py.
// Dipakai penampil, fisika, dan uji Node, jadi hanya ada satu versi di sisi peramban.
const D2R = Math.PI / 180;
export const putar = (p, o, q, a) => { const c = Math.cos(a), s = Math.sin(a), x = p[0] - o[0], y = p[1] - o[1]; return [q[0] + c * x - s * y, q[1] + s * x + c * y]; };
const sudut = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]), jarak = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export class Rantai {
  constructor(PV) {
    this.P = PV; this.rl = jarak(PV.rocker, PV.link); this.ll = jarak(PV.link, PV.bucket_link);
    this.s0 = Math.sign((PV.bucket_link[0] - PV.rocker[0]) * (PV.link[1] - PV.rocker[1]) - (PV.bucket_link[1] - PV.rocker[1]) * (PV.link[0] - PV.rocker[0]));
    this.rk0 = sudut(PV.rocker, PV.link); this.lk0 = sudut(PV.link, PV.bucket_link);
  }
  hitung(pose) {                       // semua sudut (rad) dan pin (x, tinggi) dalam kerangka struktur atas
    const P = this.P, tb = pose.boom * D2R, ts = tb + pose.stick * D2R, tk = ts + pose.bucket * D2R, { rl, ll } = this;
    const B = putar(P.stick, P.boom, P.boom, tb), onB = p => putar(p, P.boom, P.boom, tb), onS = p => putar(p, P.stick, B, ts);
    const J = onS(P.bucket), H = onS(P.rocker), K = putar(P.bucket_link, P.bucket, J, tk), D = jarak(H, K);
    const a = (rl * rl - ll * ll + D * D) / (2 * D), h = Math.sqrt(Math.max(rl * rl - a * a, 0)), ux = (K[0] - H[0]) / D, uy = (K[1] - H[1]) / D;
    const L = [H[0] + ux * a - this.s0 * uy * h, H[1] + uy * a + this.s0 * ux * h], rk = sudut(H, L) - this.rk0, lk = sudut(L, K) - this.lk0;
    const G = putar(P.bucketcyl_b, P.rocker, H, rk), F = onS(P.bucketcyl_a);
    return { tb, ts, tk, rk, lk, B, J, H, K, L, G, F, onB, onS, onR: p => putar(p, P.rocker, H, rk), silinder: jarak(F, G), nyambung: D < rl + ll && D > Math.abs(rl - ll) };
  }
  laju(pose) {                         // d(panjang silinder bucket) / d(sudut bucket), m per derajat
    const e = .5, a = this.hitung({ ...pose, bucket: pose.bucket - e }).silinder, b = this.hitung({ ...pose, bucket: pose.bucket + e }).silinder; return Math.abs(b - a) / (2 * e);
  }
}
