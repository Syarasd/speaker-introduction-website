// Ayun dengan muatan sama: pelan lalu berhenti halus, penuh lalu tuas dilepas, penuh lalu dibanting ke arah balik.
import { buat, run, main, O, DasarRata, cek, f } from './alat.mjs'; const H = {};
for (const [n, t, ht] of [['pelan', .3, 'halus'], ['penuh, tuas dilepas', 1, 'lepas'], ['penuh, rem mendadak', 1, 'balik']]) {
  const D = buat({ dasar: new DasarRata(0) }); main(D, O.ke(D, { boom: 28, stick: 35, bucket: 2 })); D.isiPenuh(1); run(D, {}, 3); const a = D.bak.ton(); let mx = 0, w = 0; const g = () => { mx = Math.max(mx, Math.hypot(D.bak.acc[0], D.bak.acc[2])); };
  run(D, () => ({ swing: t * (ht === 'halus' ? (w = Math.min(1, w + 1 / 180)) : 1) }), 4, g); const b = D.bak.ton(), s0 = D.batu.diam; run(D, D => ({ swing: ht === 'halus' ? t * (w = Math.max(0, w - 1 / 180)) : ht === 'balik' && D.v.swing > .4 ? -1 : 0 }), 5, g); H[n] = a - D.bak.ton(); console.log(' ', n.padEnd(22), `muatan ${f(a, 1)} t, tumpah saat mulai ${f(a - b, 2)} t, saat berhenti ${f(b - D.bak.ton(), 2)} t, percepatan mendatar maks ${f(mx, 1)} m/s2, neraca ${D.neraca().selisih.toExponential(1)} m3`);
}
const v = Object.values(H); cek('ayun pelan nyaris tak menumpahkan', v[0] < .6, `${f(v[0], 2)} t`); cek('rem mendadak menumpahkan jauh lebih banyak', v[2] > 1 && v[2] > 4 * v[0], `${f(v[2], 2)} t lawan ${f(v[0], 2)} t`);
