// Alat bersama untuk uji fisika tanpa peramban: node r9800/uji/<nama>.mjs
import fs from 'fs'; import zlib from 'zlib';
import { CFG } from '../web/config.js'; import { Bumi, DasarRata } from '../web/tanah.js'; import { Dunia } from '../web/dunia.js'; import { DasarTambang } from '../web/dasar.js';
export * as O from '../web/operator.js'; export { CFG, DasarRata };
const web = new URL('../web/', import.meta.url);
export const PV = (() => { const b = fs.readFileSync(new URL('model/liebherr-r9800.glb', web)), g = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))); return g.nodes.find(n => n.extras?.engsel_xz).extras.engsel_xz; })();
// PNG 8 bit -> saluran pertama tiap piksel
export function abu(p) { const b = fs.readFileSync(p); let o = 8, w, h, ct; const D = []; while (o < b.length) { const l = b.readUInt32BE(o), t = b.toString('latin1', o + 4, o + 8), d = b.subarray(o + 8, o + 8 + l); if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9]; } if (t === 'IDAT') D.push(d); o += 12 + l; } const n = { 0: 1, 2: 3, 6: 4 }[ct], r = zlib.inflateSync(Buffer.concat(D)), s = w * n, out = new Uint8Array(w * h); let prev = new Uint8Array(s), cur = new Uint8Array(s); for (let y = 0; y < h; y++) { const f = r[y * (s + 1)], q = y * (s + 1) + 1; for (let i = 0; i < s; i++) { const a = i >= n ? cur[i - n] : 0, u = prev[i], c = i >= n ? prev[i - n] : 0; let v = r[q + i]; if (f === 1) v += a; else if (f === 2) v += u; else if (f === 3) v += (a + u) >> 1; else if (f === 4) { const p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? u : c; } cur[i] = v & 255; } for (let x = 0; x < w; x++) out[y * w + x] = cur[x * n]; [prev, cur] = [cur, prev]; } return out; }
export const f = (v, d = 2) => +(+v).toFixed(d);
export const tambang = () => new DasarTambang(abu(new URL('model/tambang.png', web)));
export function buat({ dasar = tambang(), n = CFG.stones.pool.medium, x = 0, z = 0, yaw = 0 } = {}) { const B = new Bumi(CFG, dasar); B.pusat(x, z, true); const D = new Dunia(CFG, PV, B, n); D.ulang(true, x, z, yaw); D.H = []; return D; }
export const satu = (D, m) => { const a = performance.now(); D.langkah(CFG.clock.step, m); D.H.push(performance.now() - a); };
export const NOL = () => ({ swing: 0, boom: 0, stick: 0, bucket: 0, kiri: 0, kanan: 0 });
export const main = (D, g, hook) => { let n = 0; for (const m of g) { satu(D, m); hook?.(++n); } return n * CFG.clock.step; };
export const run = (D, m, t, hook) => { for (let i = 0; i < t * 60; i++) { satu(D, { ...NOL(), ...(typeof m === 'function' ? m(D, i / 60) : m) }); hook?.(i); } };
export const waktu = H => { const h = Float64Array.from(H).sort(), p = q => h[Math.min(h.length - 1, h.length * q | 0)].toFixed(2); return `ms per langkah: rata ${(h.reduce((a, b) => a + b, 0) / h.length).toFixed(2)}, median ${p(.5)}, p95 ${p(.95)}, p99 ${p(.99)}, maks ${h.at(-1).toFixed(1)}`; };
let gagal = 0; export const cek = (n, ok, ket = '') => { console.log(ok ? 'LOLOS' : 'GAGAL', n, ket); if (!ok) { gagal++; process.exitCode = 1; } };
